import { useMutation, useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MathContent } from '../../../components/MathContent';
import { VideoPlayer } from '../../../components/VideoPlayer';
import {
  ACCENT,
  Card,
  Chip,
  EmptyState,
  Field,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../../components/ui';
import {
  deleteBankQuestion,
  queryVideoCatalogMobile,
  toSolutionVideoFromCatalogItem,
  resolveMediaUrl,
  saveBankQuestion,
  saveSolutionVideo,
  uploadTeacherVideoFromUri,
  type BankQuestion,
  type ExamQuestionType,
  type QuestionBankResponse,
  type SolutionVideo,
  type TeacherCreds,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

export const QUESTION_TYPE_OPTIONS: { value: ExamQuestionType; label: string }[] = [
  { value: 'multiple_choice', label: 'Trắc nghiệm' },
  { value: 'true_false', label: 'Đúng/Sai' },
  { value: 'short_answer', label: 'Trả lời ngắn' },
  { value: 'essay', label: 'Tự luận' },
];

export type QuestionVideoDraft =
  | { mode: 'keep' }
  | { mode: 'detach'; existingVideoId: number }
  | { mode: 'pick_existing'; video: SolutionVideo }
  | { mode: 'url'; videoUrl: string; title: string }
  | { mode: 'upload'; videoUploadId: string; title: string; fileName: string };

export type BankQuestionFormValues = {
  grade: string;
  lesson: string;
  questionType: ExamQuestionType;
  level: number;
  promptTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  tags: string;
  status: 'approved' | 'draft';
  visibility: 'public' | 'private';
  sharedStemTex: string;
  videoDraft?: QuestionVideoDraft;
};

/** Đồng bộ trạng thái gắn/gỡ video bài giải ngay sau khi lưu câu hỏi Ngân hàng. */
export async function applyQuestionVideoDraft(
  creds: TeacherCreds,
  teacherToken: string | undefined,
  questionId: number,
  values: BankQuestionFormValues,
  existingVideoId?: number | null,
): Promise<void> {
  const draft = values.videoDraft;
  if (!draft || draft.mode === 'keep') return;

  const trackLabel = values.grade.trim()
    ? values.grade.trim().startsWith('Lớp')
      ? values.grade.trim()
      : `Lớp ${values.grade.trim()}`
    : 'Toán THPT';
  const defaultTitle = `Chữa câu ${values.lesson.trim() || `#${questionId}`}`.slice(0, 150);

  if (draft.mode === 'detach') {
    const cat = await queryVideoCatalogMobile({
      videoId: draft.existingVideoId,
      limit: 12,
      teacherToken,
    });
    const hit = cat.items.find((it) => it.cardKind === 'solution_video' && it.id === draft.existingVideoId);
    const target = hit ? toSolutionVideoFromCatalogItem(hit) : null;
    if (!target) return;
    await saveSolutionVideo(creds, {
      id: target.id,
      title: target.title,
      kind: target.kind,
      track: target.track || trackLabel,
      summary: target.summary || 'Video bài giải',
      questionTex: target.questionTex,
      visibility: target.visibility,
      bankLessonId: target.lessonId ?? undefined,
      bankQuestionId: null,
    });
    return;
  }

  if (draft.mode === 'pick_existing') {
    const v = draft.video;
    await saveSolutionVideo(creds, {
      id: v.id,
      title: v.title,
      kind: v.kind,
      track: v.track || trackLabel,
      summary: v.summary,
      questionTex: v.questionTex,
      visibility: v.visibility,
      bankLessonId: v.lessonId ?? undefined,
      bankQuestionId: questionId,
    });
    return;
  }

  if (draft.mode === 'url') {
    await saveSolutionVideo(creds, {
      id: existingVideoId ?? undefined,
      title: draft.title.trim().length >= 3 ? draft.title.trim() : defaultTitle,
      kind: 'solution',
      track: trackLabel,
      summary: `Video bài giải cho câu hỏi ${values.lesson.trim() || `#${questionId}`}`,
      visibility: values.visibility,
      bankQuestionId: questionId,
      videoUrl: draft.videoUrl.trim(),
    });
    return;
  }

  if (draft.mode === 'upload') {
    await saveSolutionVideo(creds, {
      id: existingVideoId ?? undefined,
      title: draft.title.trim().length >= 3 ? draft.title.trim() : defaultTitle,
      kind: 'solution',
      track: trackLabel,
      summary: `Video bài giải cho câu hỏi ${values.lesson.trim() || `#${questionId}`}`,
      visibility: values.visibility,
      bankQuestionId: questionId,
      videoUploadId: draft.videoUploadId,
    });
  }
}

// Chi tiết một câu ngân hàng: xem trước, xem video bài giải, sửa, gắn/gỡ video, xóa.
export default function TeacherBankQuestionScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const questionId = Number(idParam);
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';
  const [showPreviewVideo, setShowPreviewVideo] = useState(false);

  const question = useMemo<BankQuestion | null>(() => {
    const cached = queryClient.getQueriesData<InfiniteData<QuestionBankResponse>>({
      queryKey: ['teacherBankList', scope],
    });
    for (const [, data] of cached) {
      for (const page of data?.pages ?? []) {
        const found = page.questions.find((q) => q.id === questionId);
        if (found) return found;
      }
    }
    return null;
  }, [queryClient, scope, questionId]);

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['teacherBankList', scope] }),
      queryClient.invalidateQueries({ queryKey: ['teacherBankExams', scope] }),
      queryClient.invalidateQueries({ queryKey: ['teacherVideos', scope] }),
    ]);
  };

  const save = useMutation({
    mutationFn: async (values: BankQuestionFormValues) => {
      const { videoDraft: _ignored, ...questionPayload } = values;
      await saveBankQuestion(creds, { id: questionId, ...questionPayload });
      await applyQuestionVideoDraft(
        creds,
        teacherToken,
        questionId,
        values,
        question?.solutionVideoId ?? null,
      );
    },
    onSuccess: async () => {
      await invalidate();
      Alert.alert('Đã lưu', 'Câu hỏi và video bài giải đã được cập nhật.');
    },
    onError: (err) => Alert.alert('Chưa lưu được câu hỏi', errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: () => deleteBankQuestion(creds, questionId),
    onSuccess: async () => {
      await invalidate();
      router.back();
    },
    onError: (err) => Alert.alert('Chưa xóa được câu hỏi', errorMessage(err)),
  });

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }
  if (!question) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa tải được câu này. Hãy mở câu từ danh sách Ngân hàng câu hỏi." />
        <PrimaryButton title="Về Ngân hàng câu hỏi" onPress={() => router.replace('/(teacher)/bank')} />
      </Screen>
    );
  }

  const resolvedPreviewVideoUrl = question?.solutionVideoUrl
    ? resolveMediaUrl(question.solutionVideoUrl)
    : '';

  return (
    <Screen header keyboard>
      <Card>
        <Text style={styles.muted}>
          Khối {question.grade} · {question.lesson} · Mức {question.level} ·{' '}
          {question.status === 'approved' ? 'Đã duyệt' : 'Nháp'} ·{' '}
          {question.visibility === 'public' ? 'Công khai' : 'Riêng tư'}
        </Text>
        <Text style={styles.muted}>
          Đã làm {question.attempts} lượt
          {question.correctRate !== null ? ` · Đúng ${Math.round(question.correctRate * 100)}%` : ''}
        </Text>
        {question?.hasSolutionVideo ? (
          <View style={styles.videoPreviewBanner}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.videoBadgeText}>🎬 Có video bài giải</Text>
              {question?.solutionVideoTitle ? (
                <Text style={styles.muted} numberOfLines={2}>
                  {question.solutionVideoTitle}
                </Text>
              ) : null}
            </View>
            {resolvedPreviewVideoUrl ? (
              <Pressable
                onPress={() => setShowPreviewVideo((v) => !v)}
                style={styles.videoToggleBtn}
                accessibilityRole="button"
              >
                <Text style={styles.videoToggleBtnText}>
                  {showPreviewVideo ? 'Ẩn video' : '▶ Xem thử'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {showPreviewVideo && resolvedPreviewVideoUrl ? (
          <VideoPlayer url={resolvedPreviewVideoUrl} />
        ) : null}
        <MathContent
          tex={question.sharedStemTex ? `${question.sharedStemTex}\n\n${question.promptTex}` : question.promptTex}
          autoHeight
        />
        {question.options.length > 0 ? (
          <MathContent
            sections={[
              {
                id: 'options',
                tex: '',
                options: question.options,
                explanationTex: question.explanationTex || undefined,
              },
            ]}
            autoHeight
          />
        ) : null}
        {question.answerTex ? <Text style={styles.line}>Đáp án: {question.answerTex}</Text> : null}
      </Card>

      <SectionTitle>Sửa câu hỏi</SectionTitle>
      <BankQuestionForm
        initial={question}
        submitLabel="Lưu câu hỏi"
        pending={save.isPending}
        onSubmit={(values) => save.mutate(values)}
      />

      <Pressable
        disabled={remove.isPending}
        onPress={() =>
          Alert.alert('Xóa câu hỏi?', 'Xóa hẳn câu này khỏi ngân hàng?', [
            { text: 'Hủy', style: 'cancel' },
            { text: 'Xóa', style: 'destructive', onPress: () => remove.mutate() },
          ])
        }
        style={({ pressed }) => [styles.dangerBtn, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Text style={styles.dangerText}>{remove.isPending ? 'Đang xóa…' : 'Xóa câu hỏi'}</Text>
      </Pressable>
    </Screen>
  );
}

// Form câu ngân hàng dùng chung cho tạo mới (màn Ngân hàng) và sửa (màn này).
export function BankQuestionForm({
  initial,
  submitLabel,
  pending,
  onSubmit,
}: {
  initial?: BankQuestion | null;
  submitLabel: string;
  pending: boolean;
  onSubmit: (values: BankQuestionFormValues) => void;
}) {
  const { teacherAuth } = useAuth();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const [grade, setGrade] = useState(initial?.grade ?? '12');
  const [lesson, setLesson] = useState(initial?.lesson ?? '');
  const [questionType, setQuestionType] = useState<ExamQuestionType>(
    initial?.questionType ?? 'multiple_choice',
  );
  const [level, setLevel] = useState(initial?.level ?? 1);
  const [promptTex, setPromptTex] = useState(initial?.promptTex ?? '');
  const [options, setOptions] = useState<string[]>(() => {
    const base = initial?.options ?? [];
    return [base[0] ?? '', base[1] ?? '', base[2] ?? '', base[3] ?? ''];
  });
  const [answerTex, setAnswerTex] = useState(initial?.answerTex ?? '');
  const [explanationTex, setExplanationTex] = useState(initial?.explanationTex ?? '');
  const [tags, setTags] = useState(initial?.tags ?? '');
  const [status, setStatus] = useState<'approved' | 'draft'>(initial?.status ?? 'approved');
  const [visibility, setVisibility] = useState<'public' | 'private'>(initial?.visibility ?? 'public');
  const [sharedStemTex, setSharedStemTex] = useState(initial?.sharedStemTex ?? '');

  // Khối "🎬 Video bài giải cho câu hỏi này"
  const [videoDraft, setVideoDraft] = useState<QuestionVideoDraft>({ mode: 'keep' });
  const [videoInputTab, setVideoInputTab] = useState<'none' | 'url'>('none');
  const [videoUrlInput, setVideoUrlInput] = useState('');
  const [videoTitleInput, setVideoTitleInput] = useState(initial?.solutionVideoTitle ?? '');
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [uploadPercent, setUploadPercent] = useState(0);
  const [pickerModalOpen, setPickerModalOpen] = useState(false);
  const [pickerSearch, setPickerSearch] = useState('');
  const [previewExistingOpen, setPreviewExistingOpen] = useState(false);

  const trimmedPickerSearch = pickerSearch.trim();
  const videoCatalog = useQuery({
    queryKey: ['teacherVideosK7Picker', scope, trimmedPickerSearch],
    queryFn: async ({ signal }) => {
      const res = await queryVideoCatalogMobile(
        {
          q: trimmedPickerSearch || undefined,
          limit: 36,
          teacherToken,
        },
        signal,
      );
      return res.items
        .filter((it) => it.cardKind === 'solution_video')
        .map(toSolutionVideoFromCatalogItem);
    },
    enabled: Boolean(teacherAuth) && pickerModalOpen,
    staleTime: 30_000,
  });

  const filteredCatalogVideos = videoCatalog.data ?? [];

  const handlePickMp4 = async () => {
    if (uploadingVideo) return;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Cần quyền thư viện', 'Hãy cấp quyền truy cập thư viện để chọn tệp video .mp4.');
        return;
      }
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['videos'],
        allowsEditing: false,
        quality: 1,
      });
      if (picked.canceled || !picked.assets?.[0]) return;
      const asset = picked.assets[0];
      setUploadingVideo(true);
      setUploadPercent(5);
      const uploadId = await uploadTeacherVideoFromUri(
        creds,
        {
          uri: asset.uri,
          fileName: asset.fileName ?? 'video-bai-giai.mp4',
          mimeType: asset.mimeType ?? 'video/mp4',
        },
        (pct) => setUploadPercent(pct),
      );
      const fileName = asset.fileName ?? 'video-bai-giai.mp4';
      const nextTitle =
        videoTitleInput.trim() ||
        `Chữa câu ${lesson.trim() || 'Ngân hàng'}`;
      setVideoTitleInput(nextTitle);
      setVideoDraft({ mode: 'upload', videoUploadId: uploadId, title: nextTitle, fileName });
      setVideoInputTab('none');
      Alert.alert('Đã tải video lên', 'Bấm nút lưu câu hỏi bên dưới để hoàn tất gắn video.');
    } catch (err) {
      Alert.alert('Chưa tải được video', errorMessage(err));
    } finally {
      setUploadingVideo(false);
    }
  };

  const hasInitialVideo = Boolean(initial?.hasSolutionVideo && initial?.solutionVideoId);
  const existingVideoUrl = initial?.solutionVideoUrl ? resolveMediaUrl(initial.solutionVideoUrl) : '';

  const isEssay = questionType === 'essay';
  const valid =
    grade.trim().length > 0 &&
    lesson.trim().length >= 2 &&
    promptTex.trim().length >= 3 &&
    (!isEssay || explanationTex.trim().length >= 2) &&
    !uploadingVideo;

  const effectiveDraft: QuestionVideoDraft =
    videoInputTab === 'url' && videoUrlInput.trim()
      ? { mode: 'url', videoUrl: videoUrlInput.trim(), title: videoTitleInput.trim() }
      : videoDraft;

  return (
    <Card>
      <Text style={styles.fieldLabel}>Khối</Text>
      <View style={styles.chipRow}>
        {['10', '11', '12'].map((g) => (
          <Chip key={g} label={`Khối ${g}`} active={grade === g} onPress={() => setGrade(g)} />
        ))}
      </View>
      <Field label="Bài học" value={lesson} onChangeText={setLesson} placeholder="Vd: 12.5 · Hàm số mũ" />
      <Text style={styles.fieldLabel}>Loại câu</Text>
      <View style={styles.chipRow}>
        {QUESTION_TYPE_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            active={questionType === option.value}
            onPress={() => {
              setQuestionType(option.value);
              if (option.value === 'essay') {
                setOptions(['', '', '', '']);
                setAnswerTex('');
              }
            }}
          />
        ))}
      </View>
      <Text style={styles.fieldLabel}>Mức độ</Text>
      <View style={styles.chipRow}>
        {[1, 2, 3, 4].map((value) => (
          <Chip key={value} label={`Mức ${value}`} active={level === value} onPress={() => setLevel(value)} />
        ))}
      </View>
      <Field label="Đề chung (không bắt buộc, TeX)" value={sharedStemTex} onChangeText={setSharedStemTex} multiline />
      <Field label="Đề bài (TeX) *" value={promptTex} onChangeText={setPromptTex} multiline />
      {questionType === 'multiple_choice' || questionType === 'true_false'
        ? options.map((option, index) => (
            <Field
              key={index}
              label={
                questionType === 'multiple_choice'
                  ? `Phương án ${'ABCD'[index]} (TeX)`
                  : `Ý ${'abcd'[index]} (TeX)`
              }
              value={option}
              onChangeText={(value) => setOptions((prev) => prev.map((o, i) => (i === index ? value : o)))}
            />
          ))
        : null}
      {!isEssay ? <Field label="Đáp án (TeX) *" value={answerTex} onChangeText={setAnswerTex} /> : null}
      <Field
        label={isEssay ? 'Đáp án & Thang điểm chấm *' : 'Lời giải (TeX)'}
        value={explanationTex}
        onChangeText={setExplanationTex}
        placeholder={isEssay ? 'Vd: Tìm đúng q = 3: 0,5đ · Kết luận đúng: 0,5đ' : undefined}
        multiline
      />
      {isEssay ? (
        <Text style={styles.muted}>
          Ghi vắn tắt các ý và thang điểm (vd: Tìm đúng q = 3: 0,5đ) để in lời giải và hỗ trợ AI chấm bài.
        </Text>
      ) : null}

      {/* Khối Video bài giải cho câu hỏi này */}
      <View style={styles.videoBox}>
        <Text style={styles.videoBoxTitle}>🎬 Video bài giải cho câu hỏi này</Text>

        {videoDraft.mode === 'upload' ? (
          <View style={styles.videoStatusRow}>
            <Text style={styles.videoStatusOk} numberOfLines={2}>
              ✓ Đã tải lên: {videoDraft.fileName} (sẽ gắn khi bấm Lưu)
            </Text>
            <Pressable onPress={() => setVideoDraft({ mode: 'keep' })}>
              <Text style={styles.videoClearText}>Hủy</Text>
            </Pressable>
          </View>
        ) : videoDraft.mode === 'pick_existing' ? (
          <View style={styles.videoStatusRow}>
            <Text style={styles.videoStatusOk} numberOfLines={2}>
              ✓ Đã chọn từ kho: {videoDraft.video.title}
            </Text>
            <Pressable onPress={() => setVideoDraft({ mode: 'keep' })}>
              <Text style={styles.videoClearText}>Hủy</Text>
            </Pressable>
          </View>
        ) : videoDraft.mode === 'detach' ? (
          <View style={styles.videoStatusRow}>
            <Text style={styles.videoStatusWarn}>
              Sẽ gỡ liên kết video bài giải khi bấm Lưu.
            </Text>
            <Pressable onPress={() => setVideoDraft({ mode: 'keep' })}>
              <Text style={styles.videoClearText}>Hoàn tác</Text>
            </Pressable>
          </View>
        ) : hasInitialVideo ? (
          <View style={{ gap: 8 }}>
            <View style={styles.videoStatusRow}>
              <Text style={styles.videoStatusOk} numberOfLines={2}>
                🎬 Đang gắn: {initial?.solutionVideoTitle || `Video #${initial?.solutionVideoId}`}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                {existingVideoUrl ? (
                  <Pressable onPress={() => setPreviewExistingOpen((v) => !v)}>
                    <Text style={styles.videoActionLink}>
                      {previewExistingOpen ? 'Ẩn' : '▶ Xem'}
                    </Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => {
                    if (initial?.solutionVideoId) {
                      setVideoDraft({ mode: 'detach', existingVideoId: initial.solutionVideoId });
                      setPreviewExistingOpen(false);
                    }
                  }}
                >
                  <Text style={styles.videoClearText}>Gỡ</Text>
                </Pressable>
              </View>
            </View>
            {previewExistingOpen && existingVideoUrl ? <VideoPlayer url={existingVideoUrl} /> : null}
          </View>
        ) : (
          <Text style={styles.muted}>Chưa có video bài giải gắn với câu hỏi này.</Text>
        )}

        {uploadingVideo ? (
          <View style={styles.uploadingRow}>
            <ActivityIndicator size="small" color={ACCENT} />
            <Text style={styles.muted}>Đang tải video lên máy chủ… {uploadPercent}%</Text>
          </View>
        ) : (
          <View style={styles.chipRow}>
            <Chip
              label="📤 Chọn file .mp4"
              active={videoDraft.mode === 'upload'}
              onPress={() => void handlePickMp4()}
            />
            <Chip
              label="🔗 Dán link video"
              active={videoInputTab === 'url'}
              onPress={() => {
                setVideoInputTab((cur) => (cur === 'url' ? 'none' : 'url'));
                if (videoDraft.mode !== 'keep') setVideoDraft({ mode: 'keep' });
              }}
            />
            <Chip
              label="📚 Chọn từ kho video"
              active={videoDraft.mode === 'pick_existing'}
              onPress={() => setPickerModalOpen(true)}
            />
          </View>
        )}

        {videoInputTab === 'url' ? (
          <View style={{ gap: 8 }}>
            <Field
              label="Link video (HTTPS: YouTube / Vimeo / MP4)"
              value={videoUrlInput}
              onChangeText={setVideoUrlInput}
              placeholder="https://..."
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Field
              label="Tiêu đề video (tùy chọn)"
              value={videoTitleInput}
              onChangeText={setVideoTitleInput}
              placeholder="Vd: Chữa nhanh câu cực trị hàm bậc 3"
            />
          </View>
        ) : null}
      </View>

      <Field label="Thẻ gắn (tags)" value={tags} onChangeText={setTags} />
      <Text style={styles.fieldLabel}>Trạng thái</Text>
      <View style={styles.chipRow}>
        <Chip label="Đã duyệt" active={status === 'approved'} onPress={() => setStatus('approved')} />
        <Chip label="Nháp" active={status === 'draft'} onPress={() => setStatus('draft')} />
        <Chip label="Công khai" active={visibility === 'public'} onPress={() => setVisibility('public')} />
        <Chip label="Riêng tư" active={visibility === 'private'} onPress={() => setVisibility('private')} />
      </View>
      <PrimaryButton
        title={pending ? 'Đang lưu…' : submitLabel}
        disabled={!valid || pending}
        onPress={() =>
          onSubmit({
            grade: grade.trim(),
            lesson: lesson.trim(),
            questionType,
            level,
            promptTex: promptTex.trim(),
            options: isEssay ? [] : options.map((o) => o.trim()).filter(Boolean),
            answerTex: isEssay ? '' : answerTex.trim(),
            explanationTex: explanationTex.trim(),
            tags: tags.trim(),
            status,
            visibility,
            sharedStemTex: sharedStemTex.trim(),
            videoDraft: effectiveDraft,
          })
        }
      />

      {/* Modal chọn video sẵn có từ kho solution_videos */}
      <Modal
        visible={pickerModalOpen}
        animationType="slide"
        onRequestClose={() => setPickerModalOpen(false)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Chọn video từ kho bài giải</Text>
            <Pressable onPress={() => setPickerModalOpen(false)} style={styles.modalCloseBtn}>
              <Text style={styles.modalCloseText}>Đóng</Text>
            </Pressable>
          </View>
          <View style={{ paddingHorizontal: 14, paddingBottom: 8 }}>
            <Field
              label="Tìm video"
              value={pickerSearch}
              onChangeText={setPickerSearch}
              placeholder="Tên video, bài học hoặc khối…"
            />
          </View>
          {videoCatalog.isPending ? (
            <View style={{ padding: 24, alignItems: 'center' }}>
              <ActivityIndicator color={ACCENT} />
            </View>
          ) : (
            <ScrollView contentContainerStyle={styles.modalList}>
              {filteredCatalogVideos.length === 0 ? (
                <Text style={styles.muted}>Không thấy video nào khớp từ khóa.</Text>
              ) : (
                filteredCatalogVideos.map((v) => (
                  <Pressable
                    key={v.id}
                    onPress={() => {
                      setVideoDraft({ mode: 'pick_existing', video: v });
                      setVideoInputTab('none');
                      setPickerModalOpen(false);
                    }}
                    style={({ pressed }) => [styles.pickerRow, pressed && styles.pressed]}
                  >
                    <Text style={styles.pickerRowTitle} numberOfLines={2}>
                      🎬 {typeof v.title === 'string' ? formatInlineTexForNativeText(v.title) : v.title}
                    </Text>
                    <Text style={styles.muted}>
                      {[v.track, v.lessonTitle, v.bankQuestionId ? `Đang gắn câu #${v.bankQuestionId}` : 'Chưa gắn câu']
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                  </Pressable>
                ))
              )}
            </ScrollView>
          )}
        </SafeAreaView>
      </Modal>
    </Card>
  );
}

const styles = StyleSheet.create({
  muted: { fontSize: 14, color: '#5a665e' },
  line: { fontSize: 15, color: '#1c2420', fontWeight: '600' },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: '#33413a' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  videoPreviewBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#EAF5EF',
    borderWidth: 1,
    borderColor: '#BFE0CE',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  videoBadgeText: { fontSize: 13, fontWeight: '800', color: ACCENT },
  videoToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: ACCENT,
  },
  videoToggleBtnText: { fontSize: 12, fontWeight: '800', color: '#fff' },
  videoBox: {
    borderWidth: 1,
    borderColor: '#CFE1D6',
    backgroundColor: '#F5FAF7',
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
  videoBoxTitle: { fontSize: 14.5, fontWeight: '800', color: '#141917' },
  videoStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6E4DC',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  videoStatusOk: { flex: 1, fontSize: 13, fontWeight: '700', color: ACCENT },
  videoStatusWarn: { flex: 1, fontSize: 13, fontWeight: '700', color: '#B45309' },
  videoActionLink: { fontSize: 13, fontWeight: '800', color: ACCENT },
  videoClearText: { fontSize: 13, fontWeight: '800', color: '#C0392B' },
  uploadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  modalSafe: { flex: 1, backgroundColor: '#F4F5F3' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E1E6E3',
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: '#141917' },
  modalCloseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#EEF2EF',
  },
  modalCloseText: { fontSize: 13, fontWeight: '700', color: '#2B3A32' },
  modalList: { padding: 14, gap: 8 },
  pickerRow: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE5DF',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  pickerRowTitle: { fontSize: 14.5, fontWeight: '700', color: '#141917' },
  dangerBtn: {
    borderWidth: 1.5,
    borderColor: '#c0392b',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  dangerText: { color: '#c0392b', fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.85 },
});

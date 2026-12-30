import { MobileBankVideoFilterBar } from '../../components/MobileBankVideoFilterBar';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatMathPlainLabel } from '../../components/MathContent';
import { VideoPlayer } from '../../components/VideoPlayer';
import {
  ACCENT,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../components/ui';
import {
  listQuestionBank,
  resolveMediaUrl,
  saveBankQuestion,
  type BankQuestion,
  type ExamQuestionType,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';
import {
  applyQuestionVideoDraft,
  BankQuestionForm,
  QUESTION_TYPE_OPTIONS,
  type BankQuestionFormValues,
} from './bank/[id]';

const PAGE_SIZE = 30;
type VideoFilter = 'all' | 'with' | 'without';

// Ngân hàng câu hỏi: tìm kiếm, lọc loại/mức/video bài giải, xem thử video trực tiếp,
// tải thêm từng đợt 30 câu, tạo câu mới kèm video; chạm một câu để xem/sửa.
export default function TeacherBankScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [questionType, setQuestionType] = useState<ExamQuestionType | ''>('');
  const [level, setLevel] = useState(0);
  const [videoFilter, setVideoFilter] = useState<VideoFilter>('all');
  const [examTrack, setExamTrack] = useState<'all' | 'sgk' | 'tn_thpt' | 'vact' | 'hsca' | 'sat'>('all');
  const [showCreate, setShowCreate] = useState(false);
  const [previewVideo, setPreviewVideo] = useState<{ title: string; url: string } | null>(null);

  const bank = useInfiniteQuery({
    queryKey: ['teacherBankList', scope, search, questionType, level, videoFilter, examTrack],
    queryFn: ({ pageParam, signal }) =>
      listQuestionBank(
        creds,
        {
          search: search || undefined,
          questionType: questionType || undefined,
          level: level || undefined,
          hasSolutionVideo: videoFilter !== 'all' ? videoFilter : undefined,
          examTrack: examTrack !== 'all' ? examTrack : undefined,
          limit: PAGE_SIZE,
          offset: pageParam,
          pageOnly: pageParam > 0,
        },
        signal,
      ),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.reduce((sum, page) => sum + page.questions.length, 0);
      return loaded < lastPage.questionTotal ? loaded : undefined;
    },
    enabled: Boolean(teacherAuth),
    staleTime: 30_000,
  });

  const create = useMutation({
    mutationFn: async (values: BankQuestionFormValues) => {
      const { videoDraft: _ignored, ...questionPayload } = values;
      const saved = await saveBankQuestion(creds, questionPayload);
      await applyQuestionVideoDraft(creds, teacherToken, saved.id, values, null);
      return saved;
    },
    onSuccess: async () => {
      setShowCreate(false);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['teacherBankList', scope] }),
        queryClient.invalidateQueries({ queryKey: ['teacherVideos', scope] }),
      ]);
      Alert.alert('Đã thêm câu hỏi', 'Câu mới đã vào ngân hàng.');
    },
    onError: (err) => Alert.alert('Chưa thêm được câu hỏi', errorMessage(err)),
  });

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
      <MobileBankVideoFilterBar />
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  const rawQuestions = bank.data?.pages.flatMap((page) => page.questions) ?? [];
  const questions = rawQuestions.filter((q) => {
    if (videoFilter === 'with') return Boolean(q?.hasSolutionVideo);
    if (videoFilter === 'without') return !q?.hasSolutionVideo;
    return true;
  });
  const total = bank.data?.pages[0]?.questionTotal ?? 0;
  const summary = bank.data?.pages[0]?.summary;

  const openQuestionVideo = (question: BankQuestion) => {
    const rawUrl = question?.solutionVideoUrl ?? '';
    const resolved = rawUrl ? resolveMediaUrl(rawUrl) : '';
    if (!resolved) {
      Alert.alert(
        'Chưa có đường dẫn xem thử',
        'Mở chi tiết câu hỏi để kiểm tra hoặc cập nhật video bài giải.',
      );
      return;
    }
    setPreviewVideo({
      title: question?.solutionVideoTitle || `Video bài giải · ${question.lesson}`,
      url: resolved,
    });
  };

  return (
    <Screen header keyboard refreshing={bank.isRefetching} onRefresh={() => void bank.refetch()}>
      <Field
        label="Tìm câu hỏi"
        value={searchInput}
        onChangeText={setSearchInput}
        placeholder="Từ khóa trong đề bài hoặc bài học"
        returnKeyType="search"
        onSubmitEditing={() => setSearch(searchInput.trim())}
      />
      <PrimaryButton title="Tìm" onPress={() => setSearch(searchInput.trim())} />
      <View style={styles.chipRow}>
        <Chip label="Mọi loại" active={!questionType} onPress={() => setQuestionType('')} />
        {QUESTION_TYPE_OPTIONS.map((option) => (
          <Chip
            key={option.value}
            label={option.label}
            active={questionType === option.value}
            onPress={() => setQuestionType(questionType === option.value ? '' : option.value)}
          />
        ))}
      </View>
      <View style={styles.chipRow}>
        <Chip label="Mọi mức" active={level === 0} onPress={() => setLevel(0)} />
        {[1, 2, 3, 4].map((value) => (
          <Chip
            key={value}
            label={`Mức ${value}`}
            active={level === value}
            onPress={() => setLevel(level === value ? 0 : value)}
          />
        ))}
      </View>
      <View style={styles.chipRow}>
        <Chip label="Tất cả" active={videoFilter === 'all'} onPress={() => setVideoFilter('all')} />
        <Chip
          label="🎬 Có video giải"
          active={videoFilter === 'with'}
          onPress={() => setVideoFilter(videoFilter === 'with' ? 'all' : 'with')}
        />
        <Chip
          label="Chưa có video giải"
          active={videoFilter === 'without'}
          onPress={() => setVideoFilter(videoFilter === 'without' ? 'all' : 'without')}
        />
      </View>

      {summary ? (
        <Text style={styles.muted}>
          Ngân hàng chuẩn đã duyệt: {summary.approved.toLocaleString('vi-VN')} câu{summary.draft > 0 ? ` (+${summary.draft} câu nháp riêng)` : ''} · Khớp bộ lọc: {total.toLocaleString('vi-VN')} câu
        </Text>
      ) : null}

      {bank.isPending ? (
        <LoadingState />
      ) : bank.isError ? (
        <Card>
          <SectionTitle>Chưa tải được Ngân hàng câu hỏi</SectionTitle>
          <Text style={styles.muted}>
            Kết nối tới máy chủ bị gián đoạn ({errorMessage(bank.error)}). Thầy/cô kiểm tra lại mạng rồi bấm Thử tải lại bên dưới.
          </Text>
          <PrimaryButton title="🔄 Thử tải lại ngân hàng" onPress={() => void bank.refetch()} />
        </Card>
      ) : questions.length === 0 ? (
        <EmptyState message="Không thấy câu nào khớp." />
      ) : (
        questions.map((question) => (
          <Card key={question.id} onPress={() => router.push(`/(teacher)/bank/${question.id}`)}>
            <View style={styles.metaRow}>
              <Text style={[styles.muted, { flex: 1 }]}>
                Khối {question.grade} · {question.lesson} · Mức {question.level}
                {question.status === 'draft' ? ' · Nháp' : ''}
              </Text>
            </View>
            <Text style={styles.prompt} numberOfLines={3}>
              {formatMathPlainLabel(question.promptTex)}
            </Text>
            <View style={styles.bottomRow}>
              <Text style={styles.muted}>
                Đã làm {question.attempts} lượt
                {question.correctRate !== null ? ` · Đúng ${Math.round(question.correctRate * 100)}%` : ''}
              </Text>
              {question?.hasSolutionVideo ? (
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    openQuestionVideo(question);
                  }}
                  style={({ pressed }) => [styles.videoBadgeBtn, pressed && styles.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Xem thử video bài giải"
                >
                  <Text style={styles.videoBadgeText}>🎬 Có video bài giải</Text>
                </Pressable>
              ) : null}
            </View>
          </Card>
        ))
      )}

      {bank.hasNextPage ? (
        <PrimaryButton
          title={bank.isFetchingNextPage ? 'Đang tải…' : `Tải thêm (${questions.length}/${total})`}
          disabled={bank.isFetchingNextPage}
          onPress={() => void bank.fetchNextPage()}
        />
      ) : null}

      <SectionTitle>Câu hỏi mới</SectionTitle>
      <PrimaryButton
        title={showCreate ? 'Đóng form tạo câu' : 'Tạo câu hỏi'}
        onPress={() => setShowCreate((v) => !v)}
      />
      {showCreate ? (
        <BankQuestionForm
          submitLabel="Thêm vào ngân hàng"
          pending={create.isPending}
          onSubmit={(values) => create.mutate(values)}
        />
      ) : null}

      <Modal
        visible={Boolean(previewVideo)}
        animationType="slide"
        onRequestClose={() => setPreviewVideo(null)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle} numberOfLines={2}>
              {previewVideo?.title || 'Video bài giải'}
            </Text>
            <Pressable
              onPress={() => setPreviewVideo(null)}
              style={styles.modalCloseBtn}
              accessibilityRole="button"
            >
              <Text style={styles.modalCloseText}>Đóng</Text>
            </Pressable>
          </View>
          <View style={styles.modalBody}>
            {previewVideo?.url ? <VideoPlayer url={previewVideo.url} /> : null}
          </View>
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  muted: { fontSize: 13.5, color: '#5a665e' },
  prompt: { fontSize: 15, color: '#1c2420', lineHeight: 21 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  videoBadgeBtn: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#E5F4EC',
    borderWidth: 1,
    borderColor: '#B5DBCA',
  },
  videoBadgeText: { fontSize: 12, fontWeight: '800', color: ACCENT },
  pressed: { opacity: 0.78 },
  modalSafe: { flex: 1, backgroundColor: '#F4F5F3' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E1E6E3',
  },
  modalTitle: { flex: 1, fontSize: 15.5, fontWeight: '800', color: '#141917' },
  modalCloseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#EEF2EF',
  },
  modalCloseText: { fontSize: 13, fontWeight: '700', color: '#2B3A32' },
  modalBody: { padding: 14 },
});

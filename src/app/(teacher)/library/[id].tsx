import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { MathContent, type MathSection } from '../../../components/MathContent';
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
} from '../../../components/ui';
import {
  bulkUpdateLibraryExams,
  deleteExamLibraryItem,
  getExamLibraryItemTeacher,
  saveExamLibraryQuestion,
  setExamLibraryPublished,
  updateExamLibraryMeta,
  type LibraryBulkStatusAction,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { ShareLinksSection } from '../exam/[id]';

const PREVIEW_LIMIT = 20;

// Chi tiết đề thư viện: thông tin, xem trước câu hỏi, công khai,
// sửa thông tin, link thi, xóa đề.
export default function TeacherLibraryExamScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const examId = Number(idParam);
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const item = useQuery({
    queryKey: ['teacherLibraryItem', scope, examId],
    queryFn: ({ signal }) => getExamLibraryItemTeacher(examId, teacherToken, signal),
    enabled: Boolean(teacherAuth) && Number.isFinite(examId),
    staleTime: 60_000,
  });
  const exam = item.data?.exam ?? null;

  const [title, setTitle] = useState('');
  const [examType, setExamType] = useState('');
  const [school, setSchool] = useState('');
  const [province, setProvince] = useState('');
  const [schoolYear, setSchoolYear] = useState('');
  const [lessonSummary, setLessonSummary] = useState('');
  // Nạp form khi đổi đề (mẫu render-adjust), tránh ghi đè lúc đang gõ.
  const [formExamId, setFormExamId] = useState<number | null>(null);
  if (exam && formExamId !== exam.id) {
    setFormExamId(exam.id);
    setTitle(exam.title);
    setExamType(exam.examType);
    setSchool(exam.school);
    setProvince(exam.province);
    setSchoolYear(exam.schoolYear);
  }

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['teacherLibraryItem', scope, examId] }),
      queryClient.invalidateQueries({ queryKey: ['teacherLibrary', scope] }),
    ]);
  };
  const onError = (titleText: string) => (err: unknown) => Alert.alert(titleText, errorMessage(err));

  const isOwner = teacherAuth?.kind === 'owner' || item.data?.isOwner === true;

  const publish = useMutation({
    mutationFn: (published: boolean) => setExamLibraryPublished(creds, examId, published),
    onSuccess: invalidate,
    onError: onError('Chưa đổi được trạng thái đề'),
  });
  const visibilityAction = useMutation({
    mutationFn: (action: LibraryBulkStatusAction) =>
      bulkUpdateLibraryExams(creds, { action, ids: [examId] }),
    onSuccess: async (_res, action) => {
      await invalidate();
      if (action === 'public') {
        Alert.alert('Đã duyệt Công khai', 'Đề đã xuất hiện công khai trên Thư viện chung.');
      } else if (action === 'request_public' || action === 'pending_public') {
        Alert.alert(
          'Đã gửi đề xuất',
          'Đề đã chuyển sang trạng thái ⏳ Chờ Admin duyệt lên Thư viện chung.',
        );
      } else if (action === 'private') {
        Alert.alert('Đã chuyển Riêng tư', 'Đề hiện chỉ dùng riêng trong tài khoản của bạn.');
      }
    },
    onError: onError('Chưa đổi được phạm vi hiển thị'),
  });
  const saveMeta = useMutation({
    mutationFn: () =>
      updateExamLibraryMeta(creds, {
        id: examId,
        title: title.trim(),
        examType: examType.trim(),
        school: school.trim(),
        province: province.trim(),
        schoolYear: schoolYear.trim(),
        // Trống = không gửi, giữ nguyên tóm tắt bài cũ trên server.
        ...(lessonSummary.trim() ? { lessonSummaryOverride: lessonSummary.trim() } : {}),
      }),
    onSuccess: async () => {
      setLessonSummary('');
      await invalidate();
      Alert.alert('Đã lưu', 'Thông tin đề đã được cập nhật.');
    },
    onError: onError('Chưa lưu được thông tin đề'),
  });
  const remove = useMutation({
    mutationFn: () => deleteExamLibraryItem(creds, examId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['teacherLibrary', scope] });
      router.back();
    },
    onError: onError('Chưa xóa được đề'),
  });
  const [addEssayOpen, setAddEssayOpen] = useState(false);
  const [essayPrompt, setEssayPrompt] = useState('');
  const [essayRubric, setEssayRubric] = useState('');
  const [essayLevel, setEssayLevel] = useState(3);
  const appendEssay = useMutation({
    mutationFn: () =>
      saveExamLibraryQuestion(creds, {
        examId,
        questionType: 'essay',
        level: essayLevel,
        promptTex: essayPrompt.trim(),
        options: [],
        answerTex: '',
        explanationTex: essayRubric.trim(),
        notes: '',
        section: 'PHẦN IV. Tự luận',
      }),
    onSuccess: async () => {
      setAddEssayOpen(false);
      setEssayPrompt('');
      setEssayRubric('');
      setEssayLevel(3);
      await invalidate();
      Alert.alert('Đã thêm câu Tự luận', 'Câu Tự luận đã được chèn vào cuối đề thư viện.');
    },
    onError: onError('Chưa thêm được câu Tự luận'),
  });

  const sections = useMemo<MathSection[]>(() => {
    const questions = item.data?.questions ?? [];
    return questions.slice(0, PREVIEW_LIMIT).map((q) => ({
      id: String(q.id),
      badge: `Câu ${q.position}`,
      tex: q.sharedStemTex ? `${q.sharedStemTex}\n\n${q.promptTex}` : q.promptTex,
      options: q.options.length > 0 ? q.options : undefined,
      explanationTex: q.explanationTex || undefined,
    }));
  }, [item.data]);

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }
  if (item.isPending) {
    return (
      <Screen header keyboard>
        <LoadingState />
      </Screen>
    );
  }
  if (item.isError) {
    return (
      <Screen header keyboard>
        <ErrorState message={errorMessage(item.error)} onRetry={() => void item.refetch()} />
      </Screen>
    );
  }
  if (!exam) {
    return (
      <Screen header keyboard>
        <EmptyState message="Không thấy đề này." />
      </Screen>
    );
  }

  const published = exam.status === 'published';
  const visibility = exam.visibility ?? 'private';
  const totalQuestions = item.data.questions.length;
  const visibilityLabel =
    visibility === 'public'
      ? '🌐 Công khai trên Thư viện chung'
      : visibility === 'pending_public'
        ? '⏳ Chờ Admin duyệt lên Thư viện chung'
        : '🔒 Dùng riêng (Riêng tư)';

  return (
    <Screen header keyboard>
      <Card>
        <Text style={styles.title}>{typeof exam.title === 'string' ? formatInlineTexForNativeText(exam.title) : exam.title}</Text>
        <Text style={styles.muted}>
          {exam.examType} · {totalQuestions} câu · Năm học {exam.schoolYear}
        </Text>
        {exam.school || exam.province ? (
          <Text style={styles.muted}>
            {[exam.school, exam.province].filter(Boolean).join(' · ')}
          </Text>
        ) : null}
        {exam.shareCode ? <Text style={styles.muted}>Mã chia sẻ: {exam.shareCode}</Text> : null}
        <View style={styles.rowBetween}>
          <Text style={styles.rowLabel}>{published ? 'Đã hoàn thiện (dùng được ngay)' : 'Bản nháp'}</Text>
          <Switch
            value={published}
            disabled={publish.isPending}
            onValueChange={(value) => publish.mutate(value)}
            trackColor={{ true: ACCENT }}
          />
        </View>
        <View style={styles.visibilityBox}>
          <Text style={styles.visibilityTitle}>Phạm vi Thư viện chung</Text>
          <Text style={styles.visibilityBadge}>{visibilityLabel}</Text>
          {!published ? (
            <Text style={styles.muted}>
              Cần bật “Đã hoàn thiện” trước khi gửi duyệt hoặc công khai lên Thư viện chung.
            </Text>
          ) : isOwner ? (
            <View style={{ gap: 8 }}>
              {visibility !== 'public' ? (
                <PrimaryButton
                  title={
                    visibilityAction.isPending
                      ? 'Đang cập nhật…'
                      : '✅ Duyệt Công khai lên Thư viện chung'
                  }
                  disabled={visibilityAction.isPending}
                  onPress={() => visibilityAction.mutate('public')}
                />
              ) : null}
              {visibility !== 'private' ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={visibilityAction.isPending}
                  onPress={() => visibilityAction.mutate('private')}
                  style={styles.secondaryActionBtn}
                >
                  <Text style={styles.secondaryActionText}>
                    {visibility === 'pending_public'
                      ? 'Từ chối duyệt (Chuyển về Riêng tư)'
                      : '🔒 Chuyển về Riêng tư'}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {visibility === 'private' ? (
                <PrimaryButton
                  title={
                    visibilityAction.isPending
                      ? 'Đang gửi…'
                      : '📤 Đề xuất lên Thư viện chung (Chờ Admin duyệt)'
                  }
                  disabled={visibilityAction.isPending}
                  onPress={() => visibilityAction.mutate('request_public')}
                />
              ) : null}
              {visibility === 'pending_public' ? (
                <>
                  <Text style={styles.muted}>
                    Đề đã gửi chờ Admin kiểm duyệt. Trong lúc chờ, bạn vẫn giao bài bằng link thi bình thường.
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    disabled={visibilityAction.isPending}
                    onPress={() => visibilityAction.mutate('private')}
                    style={styles.secondaryActionBtn}
                  >
                    <Text style={styles.secondaryActionText}>Hủy đề xuất (Chuyển về Riêng tư)</Text>
                  </Pressable>
                </>
              ) : null}
              {visibility === 'public' ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={visibilityAction.isPending}
                  onPress={() => visibilityAction.mutate('private')}
                  style={styles.secondaryActionBtn}
                >
                  <Text style={styles.secondaryActionText}>🔒 Chuyển về Riêng tư</Text>
                </Pressable>
              ) : null}
            </View>
          )}
        </View>
      </Card>

      <ShareLinksSection creds={creds} scope={scope} target={{ libraryExamId: examId }} />

      <SectionTitle>Xem trước câu hỏi</SectionTitle>
      {totalQuestions === 0 ? (
        <EmptyState message="Đề chưa có câu hỏi." />
      ) : (
        <Card>
          <MathContent sections={sections} autoHeight />
          {totalQuestions > PREVIEW_LIMIT ? (
            <Text style={styles.muted}>
              Đang xem {PREVIEW_LIMIT}/{totalQuestions} câu đầu.
            </Text>
          ) : null}
        </Card>
      )}

      {!addEssayOpen ? (
        <PrimaryButton title="+ Thêm câu Tự luận" onPress={() => setAddEssayOpen(true)} />
      ) : (
        <Card>
          <Text style={styles.title}>Thêm câu Tự luận vào cuối đề</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {[1, 2, 3, 4].map((lv) => (
              <Chip key={lv} label={`Mức ${lv}`} active={essayLevel === lv} onPress={() => setEssayLevel(lv)} />
            ))}
          </View>
          <Field label="Đề bài Tự luận (TeX) *" value={essayPrompt} onChangeText={setEssayPrompt} multiline />
          <Field
            label="Đáp án & Thang điểm chấm *"
            value={essayRubric}
            onChangeText={setEssayRubric}
            placeholder="Vd: Tìm đúng q = 3: 0,5đ · Kết luận đúng: 0,5đ"
            multiline
          />
          <Text style={styles.muted}>
            Ghi vắn tắt các ý và thang điểm (vd: Tìm đúng q = 3: 0,5đ) để in lời giải và hỗ trợ AI chấm bài.
          </Text>
          <PrimaryButton
            title={appendEssay.isPending ? 'Đang thêm…' : 'Lưu câu Tự luận vào đề'}
            disabled={appendEssay.isPending || !essayPrompt.trim() || !essayRubric.trim()}
            onPress={() => appendEssay.mutate()}
          />
          <Pressable onPress={() => setAddEssayOpen(false)} style={{ alignItems: 'center', paddingVertical: 6 }}>
            <Text style={styles.muted}>Hủy</Text>
          </Pressable>
        </Card>
      )}

      <SectionTitle>Sửa thông tin đề</SectionTitle>
      <Card>
        <Field label="Tên đề" value={title} onChangeText={setTitle} />
        <Field label="Loại đề" value={examType} onChangeText={setExamType} placeholder="Vd: GK2, HK1, Thi thử tốt nghiệp THPT" />
        <Field label="Trường" value={school} onChangeText={setSchool} />
        <Field label="Tỉnh/Thành" value={province} onChangeText={setProvince} />
        <Field label="Năm học" value={schoolYear} onChangeText={setSchoolYear} placeholder="Vd: 2026-2027" />
        <Field
          label="Tóm tắt chương/bài (trống = giữ nguyên)"
          value={lessonSummary}
          onChangeText={setLessonSummary}
          placeholder="Vd: C6 · B15"
        />
        <PrimaryButton
          title={saveMeta.isPending ? 'Đang lưu…' : 'Lưu thông tin'}
          disabled={title.trim().length < 3 || !examType.trim() || schoolYear.trim().length < 4 || saveMeta.isPending}
          onPress={() => saveMeta.mutate()}
        />
      </Card>

      <Pressable
        disabled={remove.isPending}
        onPress={() =>
          Alert.alert('Xóa đề thư viện?', 'Xóa hẳn đề này khỏi thư viện? Link thi của đề cũng mất theo.', [
            { text: 'Hủy', style: 'cancel' },
            { text: 'Xóa đề', style: 'destructive', onPress: () => remove.mutate() },
          ])
        }
        style={({ pressed }) => [styles.dangerBtn, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Text style={styles.dangerText}>{remove.isPending ? 'Đang xóa…' : 'Xóa đề'}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '800', color: '#1c2420' },
  muted: { fontSize: 14, color: '#5a665e' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLabel: { flex: 1, fontSize: 15, color: '#1c2420' },
  visibilityBox: {
    marginTop: 6,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#e4ebe6',
    gap: 8,
  },
  visibilityTitle: { fontSize: 13, fontWeight: '700', color: '#5a665e' },
  visibilityBadge: { fontSize: 14.5, fontWeight: '800', color: '#0B533D' },
  secondaryActionBtn: {
    borderWidth: 1,
    borderColor: '#cfd8d3',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
    backgroundColor: '#f7faf8',
  },
  secondaryActionText: { fontSize: 14, fontWeight: '700', color: '#33413a' },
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

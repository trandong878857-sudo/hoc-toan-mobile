import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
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
  appendEssayQuestionToGeneratedExam,
  createExamShareLink,
  deleteExamShareLink,
  deleteGeneratedExam,
  getExamAnswerKey,
  listExamShareLinks,
  listQuestionBank,
  setExamPublished,
  setExamShareLinkEnabled,
  updateExamShareLink,
  type ExamShareLink,
  type ExamShareLinkConfig,
  type TeacherCreds,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

const QUESTION_TYPE_LABELS: Record<string, string> = {
  multiple_choice: 'Trắc nghiệm',
  true_false: 'Đúng/Sai',
  short_answer: 'Trả lời ngắn',
  essay: 'Tự luận',
};

// Chi tiết đề đã tạo: đáp án, công khai, link thi, xóa đề.
export default function TeacherExamScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const examId = Number(idParam);
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const bank = useQuery({
    queryKey: ['teacherBankExams', scope],
    queryFn: ({ signal }) => listQuestionBank(creds, { limit: 1, offset: 0 }, signal),
    enabled: Boolean(teacherAuth) && Number.isFinite(examId),
    staleTime: 30_000,
  });
  const answerKey = useQuery({
    queryKey: ['teacherAnswerKey', scope, examId],
    queryFn: ({ signal }) => getExamAnswerKey(creds, examId, signal),
    enabled: Boolean(teacherAuth) && Number.isFinite(examId),
    staleTime: 60_000,
  });
  const exam = bank.data?.exams.find((e) => e.id === examId);

  const publish = useMutation({
    mutationFn: (published: boolean) => setExamPublished(creds, examId, published),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['teacherBankExams', scope] }),
    onError: (err) => Alert.alert('Chưa đổi được trạng thái đề', errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: () => deleteGeneratedExam(creds, examId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['teacherBankExams', scope] });
      router.back();
    },
    onError: (err) => Alert.alert('Chưa xóa được đề', errorMessage(err)),
  });
  const [addEssayOpen, setAddEssayOpen] = useState(false);
  const [essayPrompt, setEssayPrompt] = useState('');
  const [essayRubric, setEssayRubric] = useState('');
  const [essayLevel, setEssayLevel] = useState(3);
  const appendEssay = useMutation({
    mutationFn: () =>
      appendEssayQuestionToGeneratedExam(creds, {
        examId,
        promptTex: essayPrompt.trim(),
        explanationTex: essayRubric.trim(),
        level: essayLevel,
      }),
    onSuccess: async (res) => {
      setAddEssayOpen(false);
      setEssayPrompt('');
      setEssayRubric('');
      setEssayLevel(3);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['teacherAnswerKey', scope, examId] }),
        queryClient.invalidateQueries({ queryKey: ['teacherBankExams', scope] }),
      ]);
      Alert.alert('Đã thêm câu Tự luận', `Đã chèn Câu ${res.position} vào cuối đề.`);
    },
    onError: (err) => Alert.alert('Chưa thêm được câu Tự luận', errorMessage(err)),
  });

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  return (
    <Screen header keyboard>
      {answerKey.isPending ? (
        <LoadingState />
      ) : answerKey.isError ? (
        <ErrorState message={errorMessage(answerKey.error)} onRetry={() => void answerKey.refetch()} />
      ) : (
        <Card>
          <Text style={styles.title}>{answerKey.data.title}</Text>
          <Text style={styles.muted}>
            Mã đề {answerKey.data.versionCode} · {answerKey.data.answers.length} câu
            {exam?.shareCode ? ` · Mã chia sẻ ${exam.shareCode}` : ''}
          </Text>
          {exam ? (
            <View style={styles.rowBetween}>
              <Text style={styles.rowLabel}>{exam.published ? 'Đang công khai' : 'Đang ẩn'}</Text>
              <Switch
                value={exam.published}
                disabled={publish.isPending}
                onValueChange={(value) => publish.mutate(value)}
                trackColor={{ true: ACCENT }}
              />
            </View>
          ) : null}
        </Card>
      )}

      <ShareLinksSection creds={creds} scope={scope} target={{ examId }} />

      <SectionTitle>Đáp án</SectionTitle>
      {answerKey.data ? (
        answerKey.data.answers.length === 0 ? (
          <EmptyState message="Đề chưa có câu hỏi." />
        ) : (
          <Card>
            {answerKey.data.answers.map((answer) => (
              <Text key={answer.position} style={styles.line}>
                Câu {answer.position} ({QUESTION_TYPE_LABELS[answer.questionType] ?? answer.questionType}, mức{' '}
                {answer.level}): {answer.questionType === 'essay' ? 'Tự luận' : answer.answer || '—'}
                {answer.lesson ? ` · ${answer.lesson}` : ''}
              </Text>
            ))}
          </Card>
        )
      ) : null}

      {!addEssayOpen ? (
        <PrimaryButton title="+ Thêm câu Tự luận" onPress={() => setAddEssayOpen(true)} />
      ) : (
        <Card>
          <Text style={styles.title}>Thêm câu Tự luận vào cuối đề</Text>
          <View style={styles.rowBetween}>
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
            disabled={appendEssay.isPending || essayPrompt.trim().length < 3 || essayRubric.trim().length < 2}
            onPress={() => appendEssay.mutate()}
          />
          <Pressable onPress={() => setAddEssayOpen(false)} style={{ alignItems: 'center', paddingVertical: 6 }}>
            <Text style={styles.muted}>Hủy</Text>
          </Pressable>
        </Card>
      )}

      <Pressable
        disabled={remove.isPending}
        onPress={() =>
          Alert.alert('Xóa đề?', 'Xóa hẳn đề đã tạo này? Link thi của đề cũng mất theo.', [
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

// Danh sách + tạo/sửa link thi, dùng chung cho đề đã tạo và đề thư viện.
export function ShareLinksSection({
  creds,
  scope,
  target,
}: {
  creds: TeacherCreds;
  scope: string;
  target: { examId: number } | { libraryExamId: number };
}) {
  const queryClient = useQueryClient();
  const targetKey = 'examId' in target ? `exam-${target.examId}` : `library-${target.libraryExamId}`;

  const [editingLinkId, setEditingLinkId] = useState<number | null>(null);
  const [duration, setDuration] = useState('');
  const [accessMode, setAccessMode] = useState<'open' | 'registered'>('open');
  const [resultVisibility, setResultVisibility] =
    useState<'immediate' | 'after_close' | 'never'>('immediate');
  const [showAnswers, setShowAnswers] = useState(true);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [monitorTabSwitch, setMonitorTabSwitch] = useState(true);
  const [password, setPassword] = useState('');

  const links = useQuery({
    queryKey: ['teacherShareLinks', scope, targetKey],
    queryFn: ({ signal }) => listExamShareLinks(creds, target, signal),
    staleTime: 15_000,
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['teacherShareLinks', scope, targetKey] });
  const onError = (title: string) => (err: unknown) => Alert.alert(title, errorMessage(err));

  const resetForm = () => {
    setEditingLinkId(null);
    setDuration('');
    setAccessMode('open');
    setResultVisibility('immediate');
    setShowAnswers(true);
    setShuffleQuestions(true);
    setShuffleOptions(true);
    setMonitorTabSwitch(true);
    setPassword('');
  };

  const buildConfig = (): ExamShareLinkConfig => ({
    durationMinutes: duration.trim() ? Number(duration) : null,
    accessMode,
    resultVisibility,
    showAnswers,
    shuffleQuestions,
    shuffleOptions,
    monitorTabSwitch,
    // Để trống khi sửa = giữ nguyên mật khẩu cũ (server patch theo trường gửi lên).
    ...(password.trim() ? { password: password.trim() } : {}),
  });

  const create = useMutation({
    mutationFn: () => createExamShareLink(creds, { ...target, config: buildConfig() }),
    onSuccess: async (res) => {
      resetForm();
      await invalidate();
      Alert.alert('Đã tạo link thi', `hocgihocdi.online/thi/${res.token}`);
    },
    onError: onError('Chưa tạo được link thi'),
  });
  const update = useMutation({
    mutationFn: () => updateExamShareLink(creds, editingLinkId as number, buildConfig()),
    onSuccess: async () => {
      resetForm();
      await invalidate();
      Alert.alert('Đã lưu', 'Cấu hình link thi đã được cập nhật.');
    },
    onError: onError('Chưa lưu được cấu hình'),
  });
  const setEnabled = useMutation({
    mutationFn: (input: { linkId: number; enabled: boolean }) =>
      setExamShareLinkEnabled(creds, input.linkId, input.enabled),
    onSuccess: invalidate,
    onError: onError('Chưa đổi được trạng thái link'),
  });
  const removeLink = useMutation({
    mutationFn: (linkId: number) => deleteExamShareLink(creds, linkId),
    onSuccess: invalidate,
    onError: onError('Chưa xóa được link'),
  });

  const startEdit = (link: ExamShareLink) => {
    setEditingLinkId(link.linkId);
    setDuration(link.durationMinutes ? String(link.durationMinutes) : '');
    setAccessMode(link.accessMode);
    setResultVisibility(link.resultVisibility);
    setShowAnswers(link.showAnswers);
    setShuffleQuestions(link.shuffleQuestions);
    setShuffleOptions(link.shuffleOptions);
    setMonitorTabSwitch(link.monitorTabSwitch);
    setPassword('');
  };

  const durationValid = !duration.trim() || (Number.isInteger(Number(duration)) && Number(duration) >= 1 && Number(duration) <= 600);
  const saving = create.isPending || update.isPending;

  return (
    <>
      <SectionTitle>Link thi</SectionTitle>
      {links.isPending ? (
        <LoadingState />
      ) : links.isError ? (
        <ErrorState message={errorMessage(links.error)} onRetry={() => void links.refetch()} />
      ) : links.data.links.length === 0 ? (
        <EmptyState message="Chưa có link thi nào. Tạo link ở form dưới để gửi cho học sinh." />
      ) : (
        links.data.links.map((link) => (
          <Card key={link.linkId}>
            <Text selectable style={styles.linkUrl}>
              hocgihocdi.online/thi/{link.token}
            </Text>
            <Text style={styles.muted}>
              Đã bắt đầu {link.started} · Đã nộp {link.submitted}
              {link.durationMinutes ? ` · ${link.durationMinutes} phút` : ''}
              {link.hasPassword ? ' · Có mật khẩu' : ''}
              {link.accessMode === 'registered' ? ' · Cần đăng nhập' : ' · Mở tự do'}
            </Text>
            <View style={styles.rowBetween}>
              <Text style={styles.rowLabel}>{link.enabled ? 'Link đang bật' : 'Link đang tắt'}</Text>
              <Switch
                value={link.enabled}
                disabled={setEnabled.isPending}
                onValueChange={(value) => setEnabled.mutate({ linkId: link.linkId, enabled: value })}
                trackColor={{ true: ACCENT }}
              />
            </View>
            <View style={styles.btnRow}>
              <SmallButton label="Xem kết quả" onPress={() => router.push(`/(teacher)/link/${link.linkId}`)} />
              <SmallButton label="Sửa cấu hình" onPress={() => startEdit(link)} />
              <SmallButton
                label="Xóa link"
                danger
                disabled={removeLink.isPending}
                onPress={() =>
                  Alert.alert('Xóa link thi?', 'Học sinh sẽ không vào được link này nữa.', [
                    { text: 'Hủy', style: 'cancel' },
                    { text: 'Xóa', style: 'destructive', onPress: () => removeLink.mutate(link.linkId) },
                  ])
                }
              />
            </View>
          </Card>
        ))
      )}

      <Card>
        <Text style={styles.cardTitle}>{editingLinkId ? 'Sửa cấu hình link' : 'Tạo link thi mới'}</Text>
        <Field
          label="Thời gian làm bài (phút, trống = mặc định)"
          value={duration}
          onChangeText={setDuration}
          keyboardType="number-pad"
          error={durationValid ? undefined : 'Nhập số phút từ 1 đến 600.'}
        />
        <Text style={styles.fieldLabel}>Ai vào được</Text>
        <View style={styles.chipRow}>
          <Chip label="Mở tự do" active={accessMode === 'open'} onPress={() => setAccessMode('open')} />
          <Chip
            label="Cần đăng nhập"
            active={accessMode === 'registered'}
            onPress={() => setAccessMode('registered')}
          />
        </View>
        <Text style={styles.fieldLabel}>Hiện kết quả</Text>
        <View style={styles.chipRow}>
          <Chip
            label="Ngay sau nộp"
            active={resultVisibility === 'immediate'}
            onPress={() => setResultVisibility('immediate')}
          />
          <Chip
            label="Sau khi đóng đề"
            active={resultVisibility === 'after_close'}
            onPress={() => setResultVisibility('after_close')}
          />
          <Chip label="Không hiện" active={resultVisibility === 'never'} onPress={() => setResultVisibility('never')} />
        </View>
        <ToggleRow label="Hiện đáp án đúng" value={showAnswers} onChange={setShowAnswers} />
        <ToggleRow label="Trộn thứ tự câu" value={shuffleQuestions} onChange={setShuffleQuestions} />
        <ToggleRow label="Trộn phương án" value={shuffleOptions} onChange={setShuffleOptions} />
        <ToggleRow label="Giám sát chuyển tab" value={monitorTabSwitch} onChange={setMonitorTabSwitch} />
        <Field
          label={editingLinkId ? 'Mật khẩu đề (trống = giữ nguyên)' : 'Mật khẩu đề (không bắt buộc)'}
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <PrimaryButton
          title={saving ? 'Đang lưu…' : editingLinkId ? 'Lưu cấu hình' : 'Tạo link thi'}
          disabled={!durationValid || saving}
          onPress={() => (editingLinkId ? update.mutate() : create.mutate())}
        />
        {editingLinkId ? (
          <Pressable onPress={resetForm} accessibilityRole="button" style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Hủy sửa</Text>
          </Pressable>
        ) : null}
      </Card>
    </>
  );
}

function ToggleRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.rowBetween}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: ACCENT }} />
    </View>
  );
}

function SmallButton({
  label,
  onPress,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.smallBtn,
        danger && styles.smallBtnDanger,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={[styles.smallBtnText, danger && styles.smallBtnTextDanger]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '800', color: '#1c2420' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420' },
  muted: { fontSize: 14, color: '#5a665e' },
  line: { fontSize: 15, color: '#1c2420' },
  linkUrl: { fontSize: 15, fontWeight: '700', color: ACCENT },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLabel: { flex: 1, fontSize: 15, color: '#1c2420' },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: '#33413a' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  smallBtn: {
    borderWidth: 1.5,
    borderColor: ACCENT,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  smallBtnDanger: { borderColor: '#c0392b' },
  smallBtnText: { color: ACCENT, fontSize: 14, fontWeight: '700' },
  smallBtnTextDanger: { color: '#c0392b' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.85 },
  cancelBtn: { alignItems: 'center', paddingVertical: 8 },
  cancelText: { color: '#5a665e', fontSize: 15, fontWeight: '600' },
  dangerBtn: {
    borderWidth: 1.5,
    borderColor: '#c0392b',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  dangerText: { color: '#c0392b', fontSize: 15, fontWeight: '700' },
});

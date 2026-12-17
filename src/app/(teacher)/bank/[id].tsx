import { useMutation, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { MathContent } from '../../../components/MathContent';
import {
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
  saveBankQuestion,
  type BankQuestion,
  type ExamQuestionType,
  type QuestionBankResponse,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

export const QUESTION_TYPE_OPTIONS: { value: ExamQuestionType; label: string }[] = [
  { value: 'multiple_choice', label: 'Trắc nghiệm' },
  { value: 'true_false', label: 'Đúng/Sai' },
  { value: 'short_answer', label: 'Trả lời ngắn' },
  { value: 'essay', label: 'Tự luận' },
];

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
};

// Chi tiết một câu ngân hàng: xem trước, sửa, xóa. Câu lấy từ cache danh
// sách ngân hàng (API client chưa có lấy-theo-id), mở từ màn Ngân hàng.
export default function TeacherBankQuestionScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const questionId = Number(idParam);
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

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
    ]);
  };

  const save = useMutation({
    mutationFn: (values: BankQuestionFormValues) =>
      saveBankQuestion(creds, { id: questionId, ...values }),
    onSuccess: async () => {
      await invalidate();
      Alert.alert('Đã lưu', 'Câu hỏi đã được cập nhật.');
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

  const isEssay = questionType === 'essay';
  const valid =
    grade.trim().length > 0 &&
    lesson.trim().length >= 2 &&
    promptTex.trim().length >= 3 &&
    (!isEssay || explanationTex.trim().length >= 2);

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
          })
        }
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  muted: { fontSize: 14, color: '#5a665e' },
  line: { fontSize: 15, color: '#1c2420', fontWeight: '600' },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: '#33413a' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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

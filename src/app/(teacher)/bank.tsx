import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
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
import { listQuestionBank, saveBankQuestion, type ExamQuestionType } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { BankQuestionForm, QUESTION_TYPE_OPTIONS, type BankQuestionFormValues } from './bank/[id]';

const PAGE_SIZE = 30;

// Ngân hàng câu hỏi: tìm kiếm, lọc loại/mức, tải thêm từng đợt 30 câu,
// tạo câu mới; chạm một câu để xem/sửa.
export default function TeacherBankScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [questionType, setQuestionType] = useState<ExamQuestionType | ''>('');
  const [level, setLevel] = useState(0);
  const [showCreate, setShowCreate] = useState(false);

  const bank = useInfiniteQuery({
    queryKey: ['teacherBankList', scope, search, questionType, level],
    queryFn: ({ pageParam, signal }) =>
      listQuestionBank(
        creds,
        {
          search: search || undefined,
          questionType: questionType || undefined,
          level: level || undefined,
          limit: PAGE_SIZE,
          offset: pageParam,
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
    mutationFn: (values: BankQuestionFormValues) => saveBankQuestion(creds, values),
    onSuccess: async () => {
      setShowCreate(false);
      await queryClient.invalidateQueries({ queryKey: ['teacherBankList', scope] });
      Alert.alert('Đã thêm câu hỏi', 'Câu mới đã vào ngân hàng.');
    },
    onError: (err) => Alert.alert('Chưa thêm được câu hỏi', errorMessage(err)),
  });

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  const questions = bank.data?.pages.flatMap((page) => page.questions) ?? [];
  const total = bank.data?.pages[0]?.questionTotal ?? 0;
  const summary = bank.data?.pages[0]?.summary;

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

      {summary ? (
        <Text style={styles.muted}>
          Ngân hàng: {summary.total} câu ({summary.approved} đã duyệt, {summary.draft} nháp) · Khớp lọc: {total} câu
        </Text>
      ) : null}

      {bank.isPending ? (
        <LoadingState />
      ) : bank.isError ? (
        <ErrorState message={errorMessage(bank.error)} onRetry={() => void bank.refetch()} />
      ) : questions.length === 0 ? (
        <EmptyState message="Không thấy câu nào khớp." />
      ) : (
        questions.map((question) => (
          <Card key={question.id} onPress={() => router.push(`/(teacher)/bank/${question.id}`)}>
            <Text style={styles.muted}>
              Khối {question.grade} · {question.lesson} · Mức {question.level}
              {question.status === 'draft' ? ' · Nháp' : ''}
            </Text>
            <Text style={styles.prompt} numberOfLines={3}>
              {question.promptTex}
            </Text>
            <Text style={styles.muted}>
              Đã làm {question.attempts} lượt
              {question.correctRate !== null ? ` · Đúng ${Math.round(question.correctRate * 100)}%` : ''}
            </Text>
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  muted: { fontSize: 14, color: '#5a665e' },
  prompt: { fontSize: 15, color: '#1c2420' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});

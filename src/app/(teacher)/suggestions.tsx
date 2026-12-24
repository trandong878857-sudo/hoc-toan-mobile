import { useQuery } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../components/MobileInlineMathTitle';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import {
  ACCENT,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../components/ui';
import { listPracticeSuggestions } from '../../lib/api';
import { useAuth } from '../../lib/auth';

// Gợi ý luyện: đề luyện nháp hệ thống dựng theo chỗ yếu từng học sinh.
// Chạm vào để mở hồ sơ học sinh (giao việc / tạo thêm đề ở đó).
export default function TeacherSuggestionsScreen() {
  const { teacherAuth } = useAuth();
  const creds = teacherAuth?.creds ?? {};
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const suggestions = useQuery({
    queryKey: ['teacherSuggestions', scope],
    queryFn: ({ signal }) => listPracticeSuggestions(creds, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 30_000,
  });

  if (!teacherAuth) {
    return (
      <Screen header>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  const list = suggestions.data?.suggestions ?? [];

  return (
    <Screen
      header
      refreshing={suggestions.isRefetching}
      onRefresh={() => void suggestions.refetch()}
    >
      <SectionTitle>Gợi ý luyện ({list.length})</SectionTitle>
      {suggestions.isPending ? (
        <LoadingState />
      ) : suggestions.isError ? (
        <ErrorState message={errorMessage(suggestions.error)} onRetry={() => void suggestions.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState message="Chưa có gợi ý luyện nào. Hệ thống sẽ dựng khi học sinh có chỗ yếu rõ rệt." />
      ) : (
        list.map((suggestion) => (
          <Card
            key={suggestion.examId}
            onPress={() => router.push(`/(teacher)/student/${suggestion.studentId}`)}
          >
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{typeof suggestion.title === 'string' ? formatInlineTexForNativeText(suggestion.title) : suggestion.title}</Text>
              <Text style={suggestion.assigned ? styles.assignedBadge : styles.draftBadge}>
                {suggestion.assigned ? 'Đã giao' : 'Nháp chờ duyệt'}
              </Text>
            </View>
            <Text style={styles.muted}>
              {suggestion.studentName}
              {suggestion.className ? ` · ${suggestion.className}` : ''} · {suggestion.lesson} ·{' '}
              {suggestion.questionCount} câu
              {suggestion.wrongRate !== null
                ? ` · Sai ${Math.round(suggestion.wrongRate * 100)}% ở bài này`
                : ''}
            </Text>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420', flex: 1 },
  muted: { fontSize: 14, color: '#5a665e' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  assignedBadge: {
    backgroundColor: '#e6f4ea',
    color: ACCENT,
    fontSize: 12,
    fontWeight: '800',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  draftBadge: {
    backgroundColor: '#fff4e0',
    color: '#9a6a00',
    fontSize: 12,
    fontWeight: '800',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
});

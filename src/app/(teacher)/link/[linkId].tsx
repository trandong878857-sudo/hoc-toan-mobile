import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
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
} from '../../../components/ui';
import { getExamLinkResults } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatHundredths } from '../../../lib/formatters';

const STATUS_LABELS: Record<string, string> = {
  in_progress: 'Đang làm',
  submitted: 'Đã nộp',
  auto_submitted: 'Tự nộp (hết giờ)',
};

// Kết quả một link thi: tổng hợp + danh sách lượt làm, điểm do server chấm.
export default function TeacherLinkResultsScreen() {
  const { linkId: linkIdParam } = useLocalSearchParams<{ linkId: string }>();
  const linkId = Number(linkIdParam);
  const { teacherAuth } = useAuth();
  const creds = teacherAuth?.creds ?? {};
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const results = useQuery({
    queryKey: ['teacherLinkResults', scope, linkId],
    queryFn: ({ signal }) => getExamLinkResults(creds, linkId, signal),
    enabled: Boolean(teacherAuth) && Number.isFinite(linkId),
    staleTime: 15_000,
  });

  const summary = useMemo(() => {
    const all = results.data?.results ?? [];
    const submitted = all.filter((r) => r.status !== 'in_progress');
    const scored = submitted.filter((r) => r.score !== null);
    const average =
      scored.length > 0 ? scored.reduce((sum, r) => sum + (r.score ?? 0), 0) / scored.length : null;
    return { total: all.length, submitted: submitted.length, inProgress: all.length - submitted.length, average };
  }, [results.data]);

  if (!teacherAuth) {
    return (
      <Screen header>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }
  if (results.isPending) {
    return (
      <Screen header>
        <LoadingState />
      </Screen>
    );
  }
  if (results.isError) {
    return (
      <Screen header>
        <ErrorState message={errorMessage(results.error)} onRetry={() => void results.refetch()} />
      </Screen>
    );
  }

  const sorted = [...results.data.results].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  return (
    <Screen header>
      <View style={styles.row}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{summary.total}</Text>
          <Text style={styles.statLabel}>Lượt bắt đầu</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{summary.submitted}</Text>
          <Text style={styles.statLabel}>Đã nộp</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{summary.inProgress}</Text>
          <Text style={styles.statLabel}>Đang làm</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{formatHundredths(summary.average)}</Text>
          <Text style={styles.statLabel}>Điểm trung bình</Text>
        </View>
      </View>

      <SectionTitle>Chi tiết lượt làm</SectionTitle>
      {sorted.length === 0 ? (
        <EmptyState message="Chưa có học sinh nào vào link này." />
      ) : (
        sorted.map((result) => (
          <Card key={result.attemptId}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                {result.studentName}
                {result.isGuest ? ' (khách)' : ''}
              </Text>
              <Text style={styles.scoreValue}>
                {result.score !== null
                  ? `${formatHundredths(result.score)}${result.total !== null ? `/${formatHundredths(result.total)}` : ''}`
                  : '—'}
              </Text>
            </View>
            <Text style={styles.muted}>
              {result.studentClass ? `${result.studentClass} · ` : ''}
              {STATUS_LABELS[result.status] ?? result.status}
              {result.tabSwitchCount > 0 ? ` · Chuyển tab ${result.tabSwitchCount} lần` : ''}
            </Text>
            {result.studentEmail ? <Text style={styles.muted}>{result.studentEmail}</Text> : null}
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  statCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#dfe5df',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 2,
  },
  statValue: { fontSize: 20, fontWeight: '800', color: ACCENT },
  statLabel: { fontSize: 11, color: '#5a665e', textAlign: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420', flex: 1 },
  muted: { fontSize: 14, color: '#5a665e' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scoreValue: { fontSize: 16, fontWeight: '800', color: ACCENT },
});

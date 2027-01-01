import { useQuery } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ACCENT, Card, EmptyState, ErrorState, LoadingState, Screen, SectionTitle, errorMessage } from '../../../components/ui';
import { getWorkspaceTeacher, listQuestionBank, listStudentInsights } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

// Tab Tổng quan giáo viên: chào, số khóa/đơn chờ, học sinh cần quan tâm,
// lối tắt tới các mục ở màn Thêm.
export default function TeacherOverviewScreen() {
  const { teacherAuth } = useAuth();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';
  const isOwner = teacherAuth?.kind === 'owner';

  const workspace = useQuery({
    queryKey: ['teacherWorkspace', scope],
    queryFn: ({ signal }) => getWorkspaceTeacher(teacherToken, signal),
    enabled: isOwner,
    staleTime: 30_000,
  });
  const insights = useQuery({
    queryKey: ['teacherInsights', scope],
    queryFn: ({ signal }) => listStudentInsights(creds, signal),
    enabled: isOwner,
    staleTime: 30_000,
  });

  const bankStats = useQuery({
    queryKey: ['teacherBankStats', scope],
    queryFn: ({ signal }) => listQuestionBank(creds, { limit: 1, offset: 0 }, signal),
    enabled: Boolean(teacherAuth) && !isOwner,
    staleTime: 30_000,
  });

  if (!teacherAuth) {
    return (
      <Screen tab>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  const students = insights.data?.students ?? [];
  const careNeeded = students.filter((s) => s.careNeeded).length;
  const greeting = isOwner ? 'Chủ sở hữu' : (teacherAuth.teacher?.name ?? 'Giáo viên');

  const links: { label: string; path: string; badge?: number }[] = isOwner
    ? [
        { label: 'Trộn đề Word & Phiếu QR Bộ 2 mặt', path: '/(teacher)/shuffle' },
        { label: 'Hậu kiểm Mã QR & Sổ điểm Excel', path: '/s/ENTER' },
        { label: 'Điểm số & Quá trình học', path: '/(teacher)/scores' },
        { label: 'Ngân hàng câu hỏi', path: '/(teacher)/bank' },
        { label: 'Thư viện Video Toán', path: '/(teacher)/videos' },
        { label: 'Đơn hàng & Thu phí', path: '/(teacher)/orders', badge: workspace.data?.pendingOrders },
        { label: 'Gợi ý luyện', path: '/(teacher)/suggestions' },
        { label: 'Ngân hàng & Thu phí', path: '/(teacher)/payment' },
        { label: 'Quản trị giáo viên', path: '/(teacher)/teachers' },
      ]
    : [
        { label: 'Trộn đề Word & Phiếu QR Bộ 2 mặt', path: '/(teacher)/shuffle' },
        { label: 'Hậu kiểm Mã QR & Sổ điểm Excel', path: '/s/ENTER' },
        { label: 'Đề của tôi', path: '/(teacher)/(tabs)/exams' },
        { label: 'Ngân hàng câu hỏi', path: '/(teacher)/(tabs)/bank' },
        { label: 'Thư viện Video Toán', path: '/(teacher)/videos' },
      ];

  return (
    <Screen tab
      refreshing={workspace.isRefetching || insights.isRefetching || bankStats.isRefetching}
      onRefresh={() => {
        void workspace.refetch();
        void insights.refetch();
        void bankStats.refetch();
      }}
    >
      <Text style={styles.greeting}>Xin chào, {greeting}.</Text>

      {!isOwner ? (
        bankStats.isPending ? (
          <LoadingState />
        ) : bankStats.isError ? (
          <ErrorState message={errorMessage(bankStats.error)} onRetry={() => void bankStats.refetch()} />
        ) : (
          <View style={styles.row}>
            <View style={styles.statCard}><Text style={styles.statValue}>{bankStats.data?.exams.length ?? 0}</Text><Text style={styles.statLabel}>Đề đã tạo</Text></View>
            <View style={styles.statCard}><Text style={styles.statValue}>{bankStats.data?.exams.filter((e) => e.shareCode).length ?? 0}</Text><Text style={styles.statLabel}>Đề có mã chia sẻ</Text></View>
            <View style={styles.statCard}><Text style={styles.statValue}>{bankStats.data?.questionTotal ?? 0}</Text><Text style={styles.statLabel}>Câu ngân hàng</Text></View>
            <View style={styles.statCard}><Text style={styles.statValue}>{bankStats.data?.summary.approved ?? 0}</Text><Text style={styles.statLabel}>Câu đã duyệt</Text></View>
          </View>
        )
      ) : workspace.isPending || insights.isPending ? (
        <LoadingState />
      ) : workspace.isError ? (
        <ErrorState message={errorMessage(workspace.error)} onRetry={() => void workspace.refetch()} />
      ) : (
        <View style={styles.row}>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{workspace.data?.courses.length ?? 0}</Text>
            <Text style={styles.statLabel}>Khóa học / lớp</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{students.length}</Text>
            <Text style={styles.statLabel}>Học sinh</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={[styles.statValue, careNeeded > 0 && styles.statWarn]}>{careNeeded}</Text>
            <Text style={styles.statLabel}>Cần quan tâm</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statValue}>{workspace.data?.pendingOrders ?? 0}</Text>
            <Text style={styles.statLabel}>Báo đã chuyển</Text>
          </View>
        </View>
      )}
      {isOwner && insights.isError ? (
        <ErrorState message={errorMessage(insights.error)} onRetry={() => void insights.refetch()} />
      ) : null}

      {isOwner && careNeeded > 0 ? (
        <Card onPress={() => router.push('/(teacher)/(tabs)/classes')}>
          <Text style={styles.cardTitle}>{careNeeded} học sinh cần quan tâm</Text>
          <Text style={styles.muted}>Mở tab Lớp học để xem chi tiết từng em.</Text>
        </Card>
      ) : null}

      <SectionTitle>Lối tắt</SectionTitle>
      {links.map((link) => (
        <Pressable
          key={link.path}
          onPress={() => router.push(link.path as never)}
          style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.linkLabel}>{link.label}</Text>
          {link.badge ? <Text style={styles.badge}>{typeof link.badge === 'string' ? formatInlineTexForNativeText(link.badge) : link.badge}</Text> : null}
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  greeting: { fontSize: 24, fontWeight: '800', color: ACCENT },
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
  statValue: { fontSize: 22, fontWeight: '800', color: ACCENT },
  statWarn: { color: '#c0392b' },
  statLabel: { fontSize: 11, color: '#5a665e', textAlign: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420' },
  muted: { fontSize: 14, color: '#5a665e' },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#dfe5df',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  pressed: { opacity: 0.85 },
  linkLabel: { flex: 1, fontSize: 16, fontWeight: '600', color: '#1c2420' },
  badge: {
    backgroundColor: '#c0392b',
    color: '#fff',
    fontSize: 12,
    fontWeight: '800',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  chevron: { fontSize: 20, color: '#9aa39c' },
});

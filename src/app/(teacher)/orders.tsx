import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  ACCENT,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../components/ui';
import {
  adminMarkShuffleOrderPaid,
  getShuffleAdminOverview,
  listOrders,
  markOrderPaid,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';

export default function TeacherOrdersScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const isOwner = teacherAuth?.kind === 'owner';
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';
  const [tab, setTab] = useState<'courses' | 'shuffle' | 'sepay'>('courses');

  const courseOrders = useQuery({
    queryKey: ['teacherOrders', scope],
    queryFn: ({ signal }) => listOrders(creds, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 15_000,
  });

  const shuffleAdmin = useQuery({
    queryKey: ['shuffleAdminOverview', scope],
    queryFn: ({ signal }) => getShuffleAdminOverview(creds, signal),
    enabled: isOwner,
    staleTime: 15_000,
  });

  const markCoursePaid = useMutation({
    mutationFn: (id: number) => markOrderPaid(creds, id),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['teacherOrders'] }),
        queryClient.invalidateQueries({ queryKey: ['teacherWorkspace'] }),
      ]);
      Alert.alert(
        'Đã xác nhận thanh toán khóa học',
        res.activationCode ? `Mã kích hoạt của học sinh: ${res.activationCode}` : 'Đơn đã chuyển sang Đã thanh toán.',
      );
    },
    onError: (err) => Alert.alert('Chưa xác nhận được', errorMessage(err)),
  });

  const markShufflePaid = useMutation({
    mutationFn: (orderCode: string) => adminMarkShuffleOrderPaid(creds, orderCode),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['shuffleAdminOverview'] });
      Alert.alert('Đã xác nhận nạp lượt', `Đã cộng +${res.creditsAdded} lượt trộn đề cho giáo viên.`);
    },
    onError: (err) => Alert.alert('Không duyệt được đơn', errorMessage(err)),
  });

  if (!teacherAuth) {
    return (
      <Screen header>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  const sortedCourseOrders = [...(courseOrders.data?.orders ?? [])].sort(
    (a, b) => Number(a.status === 'paid') - Number(b.status === 'paid'),
  );
  const pendingCourses = sortedCourseOrders.filter((o) => o.status === 'pending').length;

  return (
    <Screen
      header
      refreshing={courseOrders.isRefetching || shuffleAdmin.isRefetching}
      onRefresh={() => {
        void courseOrders.refetch();
        if (isOwner) void shuffleAdmin.refetch();
      }}
    >
      {isOwner ? (
        <View style={styles.tabs}>
          <Chip label={`Đơn khóa học (${sortedCourseOrders.length})`} active={tab === 'courses'} onPress={() => setTab('courses')} />
          <Chip label={`Đơn Trộn đề (${shuffleAdmin.data?.orders.length ?? 0})`} active={tab === 'shuffle'} onPress={() => setTab('shuffle')} />
          <Chip label={`Log SePay (${shuffleAdmin.data?.sepayLogs?.length ?? 0})`} active={tab === 'sepay'} onPress={() => setTab('sepay')} />
        </View>
      ) : null}

      {tab === 'courses' ? (
        <>
          <SectionTitle>
            Đơn khóa học ({sortedCourseOrders.length}){pendingCourses > 0 ? ` · ${pendingCourses} chờ thanh toán` : ''}
          </SectionTitle>
          {courseOrders.isPending ? (
            <LoadingState />
          ) : courseOrders.isError ? (
            <ErrorState message={errorMessage(courseOrders.error)} onRetry={() => void courseOrders.refetch()} />
          ) : sortedCourseOrders.length === 0 ? (
            <EmptyState message="Chưa có đơn đăng ký khóa học nào." />
          ) : (
            sortedCourseOrders.map((ord) => (
              <Card key={ord.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.title}>{ord.courseTitle}</Text>
                  <Text style={[styles.badge, ord.status === 'paid' ? styles.badgePaid : styles.badgePending]}>
                    {ord.status === 'paid' ? (ord.paidVia === 'sepay' ? 'Đã thu · SePay' : 'Đã thu · tay') : 'Chờ thanh toán'}
                  </Text>
                </View>
                <Text style={styles.meta}>{ord.learnerName} · {ord.learnerEmail}</Text>
                <Text style={styles.amount}>
                  {ord.amountVnd.toLocaleString('vi-VN')}đ
                  {ord.orderCode ? ` · Mã ${ord.orderCode}` : ''}
                  {ord.claimedPaidAt ? ' · HS báo đã CK' : ''}
                </Text>
                {ord.activationCode ? (
                  <Text style={styles.code} selectable>Mã kích hoạt: {ord.activationCode}</Text>
                ) : null}
                {ord.status === 'pending' ? (
                  <PrimaryButton
                    title={markCoursePaid.isPending ? 'Đang xác nhận…' : 'Xác nhận đã nhận tiền'}
                    onPress={() =>
                      Alert.alert('Xác nhận đã nhận tiền?', `Cấp mã kích hoạt ngay cho ${ord.learnerName} (${ord.learnerEmail})?`, [
                        { text: 'Hủy', style: 'cancel' },
                        { text: 'Đã nhận tiền', onPress: () => markCoursePaid.mutate(ord.id) },
                      ])
                    }
                    disabled={markCoursePaid.isPending}
                  />
                ) : null}
              </Card>
            ))
          )}
        </>
      ) : tab === 'shuffle' ? (
        <>
          <SectionTitle>Đơn nạp lượt Trộn đề ({shuffleAdmin.data?.orders.length ?? 0})</SectionTitle>
          {shuffleAdmin.isPending ? (
            <LoadingState />
          ) : shuffleAdmin.isError ? (
            <ErrorState message={errorMessage(shuffleAdmin.error)} onRetry={() => void shuffleAdmin.refetch()} />
          ) : (shuffleAdmin.data?.orders.length ?? 0) === 0 ? (
            <EmptyState message="Chưa có đơn nạp lượt trộn đề nào." />
          ) : (
            (shuffleAdmin.data?.orders ?? []).map((ord) => (
              <Card key={ord.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.title} selectable>{ord.orderCode}</Text>
                  <Text style={[styles.badge, ord.status === 'paid' ? styles.badgePaid : styles.badgePending]}>
                    {ord.status === 'paid' ? `Đã thu (${ord.paidVia ?? 'sepay'})` : 'Chờ CK'}
                  </Text>
                </View>
                <Text style={styles.meta}>{ord.teacherEmail}</Text>
                <Text style={styles.amount}>+{ord.credits} lượt · {ord.amountVnd.toLocaleString('vi-VN')}đ</Text>
                {ord.status !== 'paid' ? (
                  <PrimaryButton
                    title={markShufflePaid.isPending ? 'Đang duyệt…' : 'Xác nhận đã thu & Cộng lượt'}
                    onPress={() =>
                      Alert.alert('Duyệt đơn nạp lượt', `Cộng +${ord.credits} lượt cho ${ord.teacherEmail}?`, [
                        { text: 'Hủy', style: 'cancel' },
                        { text: 'Duyệt ngay', onPress: () => markShufflePaid.mutate(ord.orderCode) },
                      ])
                    }
                    disabled={markShufflePaid.isPending}
                  />
                ) : null}
              </Card>
            ))
          )}
        </>
      ) : (
        <>
          <SectionTitle>Nhật ký Webhook SePay ({shuffleAdmin.data?.sepayLogs?.length ?? 0})</SectionTitle>
          {shuffleAdmin.isPending ? (
            <LoadingState />
          ) : (shuffleAdmin.data?.sepayLogs?.length ?? 0) === 0 ? (
            <EmptyState message="Chưa có nhật ký webhook SePay nào." />
          ) : (
            (shuffleAdmin.data?.sepayLogs ?? []).map((lg) => (
              <Card key={lg.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.title}>GD #{lg.sepayTransactionId}</Text>
                  <Text style={[styles.badge, lg.status === 'fulfilled' ? styles.badgePaid : styles.badgePending]}>
                    {lg.status}
                  </Text>
                </View>
                <Text style={styles.meta}>{new Date(lg.receivedAt).toLocaleString('vi-VN')}</Text>
                <Text style={styles.meta}>{lg.note || '—'}</Text>
              </Card>
            ))
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: '#1c2420' },
  meta: { fontSize: 13.5, color: '#5a665e' },
  amount: { fontSize: 15, fontWeight: '800', color: ACCENT },
  code: { fontSize: 13.5, fontWeight: '700', color: '#1c2420', backgroundColor: '#eef3ef', padding: 8, borderRadius: 8 },
  badge: { fontSize: 11.5, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  badgePaid: { backgroundColor: '#e3efe9', color: ACCENT },
  badgePending: { backgroundColor: '#fef5e7', color: '#b45309' },
});

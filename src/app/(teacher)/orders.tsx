import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
  ACCENT,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../components/ui';
import { listOrders, markOrderPaid } from '../../lib/api';
import { useAuth } from '../../lib/auth';

// Đơn hàng mua khóa: đơn chờ trước, xác nhận đã nhận tiền để cấp mã kích hoạt.
export default function TeacherOrdersScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const orders = useQuery({
    queryKey: ['teacherOrders', scope],
    queryFn: ({ signal }) => listOrders(creds, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 15_000,
  });

  const markPaid = useMutation({
    mutationFn: (id: number) => markOrderPaid(creds, id),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['teacherOrders', scope] }),
        queryClient.invalidateQueries({ queryKey: ['teacherWorkspace', scope] }),
      ]);
      Alert.alert(
        'Đã xác nhận thanh toán',
        res.activationCode
          ? `Mã kích hoạt của học sinh: ${res.activationCode}`
          : 'Đơn đã chuyển sang đã thanh toán.',
      );
    },
    onError: (err) => Alert.alert('Chưa xác nhận được', errorMessage(err)),
  });

  const sorted = useMemo(() => {
    const all = orders.data?.orders ?? [];
    return [...all].sort((a, b) => Number(a.status === 'paid') - Number(b.status === 'paid'));
  }, [orders.data]);
  const pendingCount = sorted.filter((o) => o.status === 'pending').length;

  if (!teacherAuth) {
    return (
      <Screen header>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  return (
    <Screen header refreshing={orders.isRefetching} onRefresh={() => void orders.refetch()}>
      <SectionTitle>
        Đơn hàng ({sorted.length}){pendingCount > 0 ? ` · ${pendingCount} chờ thanh toán` : ''}
      </SectionTitle>
      {orders.isPending ? (
        <LoadingState />
      ) : orders.isError ? (
        <ErrorState message={errorMessage(orders.error)} onRetry={() => void orders.refetch()} />
      ) : sorted.length === 0 ? (
        <EmptyState message="Chưa có đơn hàng nào." />
      ) : (
        sorted.map((order) => (
          <Card key={order.id}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{order.courseTitle}</Text>
              <Text style={order.status === 'pending' ? styles.pendingBadge : styles.paidBadge}>
                {order.status === 'pending' ? 'Chờ thanh toán' : 'Đã thanh toán'}
              </Text>
            </View>
            <Text style={styles.muted}>
              {order.learnerName} · {order.learnerEmail}
            </Text>
            <Text style={styles.muted}>
              {order.amountVnd.toLocaleString('vi-VN')}đ
              {order.orderCode ? ` · Mã đơn ${order.orderCode}` : ''}
              {order.claimedPaidAt ? ' · Học sinh báo đã chuyển' : ''}
              {order.status === 'paid' ? ` · Qua ${order.paidVia === 'sepay' ? 'SePay' : 'xác nhận tay'}` : ''}
            </Text>
            {order.activationCode ? (
              <Text selectable style={styles.codeText}>
                Mã kích hoạt: {order.activationCode}
              </Text>
            ) : null}
            {order.status === 'pending' ? (
              <PrimaryButton
                title={markPaid.isPending ? 'Đang xác nhận…' : 'Xác nhận đã nhận tiền'}
                disabled={markPaid.isPending}
                onPress={() =>
                  Alert.alert(
                    'Xác nhận đã nhận tiền?',
                    `Đơn ${order.amountVnd.toLocaleString('vi-VN')}đ của ${order.learnerName} sẽ được cấp mã kích hoạt ngay.`,
                    [
                      { text: 'Hủy', style: 'cancel' },
                      { text: 'Đã nhận tiền', onPress: () => markPaid.mutate(order.id) },
                    ],
                  )
                }
              />
            ) : null}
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
  pendingBadge: {
    backgroundColor: '#fff4e0',
    color: '#9a6a00',
    fontSize: 12,
    fontWeight: '800',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  paidBadge: {
    backgroundColor: '#e6f4ea',
    color: ACCENT,
    fontSize: 12,
    fontWeight: '800',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  codeText: { fontSize: 15, fontWeight: '800', color: ACCENT },
});

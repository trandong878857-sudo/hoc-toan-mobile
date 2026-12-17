import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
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
  adminMarkShuffleOrderPaid,
  getShuffleAdminOverview,
  listOrders,
  markOrderPaid,
  saveShuffleAdminSettings,
  type ShuffleCreditPackage,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';

type DraftPkg = {
  id: string;
  label: string;
  creditsText: string;
  amountText: string;
};

const FALLBACK_PKGS: ShuffleCreditPackage[] = [
  { id: 'pack10', label: 'Gói Cơ bản (10 lượt)', credits: 10, amountVnd: 10000 },
  { id: 'pack30', label: 'Gói Phổ biến (30 lượt)', credits: 30, amountVnd: 25000 },
  { id: 'pack80', label: 'Gói Tiết kiệm (80 lượt)', credits: 80, amountVnd: 50000 },
];

export default function TeacherOrdersScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const isOwner = teacherAuth?.kind === 'owner';
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';
  const [tab, setTab] = useState<'courses' | 'shuffle' | 'sepay'>('courses');

  // Trạng thái cấu hình Thu phí & Gói lượt (Admin Owner)
  const [billingEnabled, setBillingEnabled] = useState(true);
  const [sepayAutoEnabled, setSepayAutoEnabled] = useState(true);
  const [freeCreditsText, setFreeCreditsText] = useState('3');
  const [draftPackages, setDraftPackages] = useState<DraftPkg[]>(
    FALLBACK_PKGS.map((p) => ({
      id: p.id,
      label: p.label,
      creditsText: String(p.credits),
      amountText: String(p.amountVnd),
    })),
  );
  const [showPgEditor, setShowPgEditor] = useState(false);
  const [pgEnv, setPgEnv] = useState<'sandbox' | 'production'>('production');
  const [pgMerchantId, setPgMerchantId] = useState('');
  const [pgSecretKey, setPgSecretKey] = useState('');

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

  useEffect(() => {
    const s = shuffleAdmin.data?.settings;
    if (s) {
      setBillingEnabled(Boolean(s.billingEnabled));
      setSepayAutoEnabled(Boolean(s.sepayAutoEnabled));
      setFreeCreditsText(String(s.freeCreditsOnSignup ?? 3));
      const pkgs = s.packages?.length ? s.packages : FALLBACK_PKGS;
      setDraftPackages(
        pkgs.map((p) => ({
          id: p.id,
          label: p.label,
          creditsText: String(p.credits),
          amountText: String(p.amountVnd),
        })),
      );
    }
    const pg = shuffleAdmin.data?.sepayPg;
    if (pg) {
      setPgEnv(pg.env === 'sandbox' ? 'sandbox' : 'production');
      setPgMerchantId(pg.merchantId ?? '');
    }
  }, [shuffleAdmin.data]);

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

  const saveSettings = useMutation({
    mutationFn: () => {
      const freeCreditsOnSignup = Math.max(0, Math.min(500, Math.floor(Number(freeCreditsText) || 0)));
      const packages: ShuffleCreditPackage[] = draftPackages.map((p, idx) => ({
        id: p.id || `pack${idx + 1}`,
        label: p.label.trim() || `Gói ${idx + 1}`,
        credits: Math.max(1, Math.floor(Number(p.creditsText) || 10)),
        amountVnd: Math.max(1000, Math.floor(Number(p.amountText) || 10000)),
      }));
      const payload: Record<string, unknown> = {
        billingEnabled,
        sepayAutoEnabled,
        freeCreditsOnSignup,
        packages,
      };
      if (showPgEditor) {
        payload.sepayPg = {
          env: pgEnv,
          merchantId: pgMerchantId.trim(),
          ...(pgSecretKey.trim() ? { secretKey: pgSecretKey.trim() } : {}),
        };
      }
      return saveShuffleAdminSettings(creds, payload);
    },
    onSuccess: async () => {
      setPgSecretKey('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['shuffleAdminOverview'] }),
        queryClient.invalidateQueries({ queryKey: ['shuffleStatus'] }),
      ]);
      Alert.alert('Đã lưu cấu hình thu phí', 'Giá gói nạp và thiết lập lượt tải đã được cập nhật ngay.');
    },
    onError: (err) => Alert.alert('Lưu cấu hình thất bại', errorMessage(err)),
  });

  const updateDraftPkg = (index: number, patch: Partial<DraftPkg>) => {
    setDraftPackages((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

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
  const sepayPg = shuffleAdmin.data?.sepayPg;

  return (
    <Screen
      header
      keyboard
      refreshing={courseOrders.isRefetching || shuffleAdmin.isRefetching}
      onRefresh={() => {
        void courseOrders.refetch();
        if (isOwner) void shuffleAdmin.refetch();
      }}
    >
      {isOwner ? (
        <View style={styles.tabs}>
          <Chip label={`Đơn khóa học (${sortedCourseOrders.length})`} active={tab === 'courses'} onPress={() => setTab('courses')} />
          <Chip label={`Trộn đề & Thu phí (${shuffleAdmin.data?.orders.length ?? 0})`} active={tab === 'shuffle'} onPress={() => setTab('shuffle')} />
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
          {/* Khung chỉnh nhanh Thu phí & Gói lượt cho Chủ sở hữu */}
          <SectionTitle>⚙ Cấu hình Thu phí & Gói lượt (Admin)</SectionTitle>
          {shuffleAdmin.isPending && !shuffleAdmin.data ? (
            <LoadingState />
          ) : shuffleAdmin.isError && !shuffleAdmin.data ? (
            <ErrorState message={errorMessage(shuffleAdmin.error)} onRetry={() => void shuffleAdmin.refetch()} />
          ) : (
            <Card>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Bật thu phí theo lượt tải</Text>
                  <Text style={styles.meta}>Tắt nếu muốn miễn phí hoàn toàn cho mọi giáo viên</Text>
                </View>
                <Switch
                  value={billingEnabled}
                  onValueChange={setBillingEnabled}
                  trackColor={{ true: ACCENT }}
                />
              </View>

              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Tự động duyệt đơn qua SePay</Text>
                  <Text style={styles.meta}>Cộng lượt ngay khi nhận webhook/IPN thanh toán</Text>
                </View>
                <Switch
                  value={sepayAutoEnabled}
                  onValueChange={setSepayAutoEnabled}
                  trackColor={{ true: ACCENT }}
                />
              </View>

              <Field
                label="Số lượt miễn phí tặng tài khoản GV mới"
                value={freeCreditsText}
                onChangeText={setFreeCreditsText}
                keyboardType="number-pad"
                placeholder="3"
              />

              <Text style={styles.pkgHeader}>3 gói nạp lượt (chỉnh tên, số lượt & giá VNĐ)</Text>
              <View style={styles.pkgList}>
                {draftPackages.map((pkg, idx) => (
                  <View key={pkg.id || idx} style={styles.pkgCard}>
                    <TextInput
                      style={styles.pkgLabelInput}
                      value={pkg.label}
                      onChangeText={(v) => updateDraftPkg(idx, { label: v })}
                      placeholder={`Tên gói ${idx + 1}`}
                      placeholderTextColor="#8b968e"
                    />
                    <View style={styles.pkgNumRow}>
                      <View style={styles.pkgNumCol}>
                        <Text style={styles.pkgNumLabel}>Số lượt</Text>
                        <TextInput
                          style={styles.pkgNumInput}
                          value={pkg.creditsText}
                          onChangeText={(v) => updateDraftPkg(idx, { creditsText: v })}
                          keyboardType="number-pad"
                          placeholder="10"
                        />
                      </View>
                      <View style={styles.pkgNumCol}>
                        <Text style={styles.pkgNumLabel}>Giá tiền (VNĐ)</Text>
                        <TextInput
                          style={styles.pkgNumInput}
                          value={pkg.amountText}
                          onChangeText={(v) => updateDraftPkg(idx, { amountText: v })}
                          keyboardType="number-pad"
                          placeholder="10000"
                        />
                      </View>
                    </View>
                  </View>
                ))}
              </View>

              {/* Trạng thái cổng thanh toán SePay PG */}
              <View style={styles.pgBox}>
                <View style={styles.rowBetween}>
                  <Text style={styles.settingTitle}>Cổng SePay Payment Gateway</Text>
                  <Text style={[styles.badge, sepayPg?.configured ? styles.badgePaid : styles.badgePending]}>
                    {sepayPg?.configured
                      ? `Đã bật · ${sepayPg.env === 'sandbox' ? 'Sandbox' : 'Production'}`
                      : 'Chưa cấu hình'}
                  </Text>
                </View>
                {sepayPg?.configured ? (
                  <Text style={styles.meta}>
                    Merchant: {sepayPg.merchantId} · Secret: {sepayPg.secretKeyMasked || '••••••'}
                  </Text>
                ) : (
                  <Text style={styles.meta}>Hiện dùng VietQR dự phòng khi giáo viên nạp lượt.</Text>
                )}
                <Pressable onPress={() => setShowPgEditor((v) => !v)}>
                  <Text style={styles.pgToggleLink}>
                    {showPgEditor ? 'Ẩn chỉnh thông số SePay PG ▲' : 'Chỉnh thông số SePay PG ▾'}
                  </Text>
                </Pressable>

                {showPgEditor ? (
                  <View style={styles.pgForm}>
                    <View style={styles.tabs}>
                      <Chip
                        label="Production"
                        active={pgEnv === 'production'}
                        onPress={() => setPgEnv('production')}
                      />
                      <Chip
                        label="Sandbox"
                        active={pgEnv === 'sandbox'}
                        onPress={() => setPgEnv('sandbox')}
                      />
                    </View>
                    <Field
                      label="Merchant ID"
                      value={pgMerchantId}
                      onChangeText={setPgMerchantId}
                      autoCapitalize="none"
                      autoCorrect={false}
                      placeholder="SP-LIVE-..."
                    />
                    <Field
                      label="Secret Key mới (để trống nếu giữ nguyên)"
                      value={pgSecretKey}
                      onChangeText={setPgSecretKey}
                      autoCapitalize="none"
                      autoCorrect={false}
                      secureTextEntry
                      placeholder={sepayPg?.secretKeyMasked || 'spsk_...'}
                    />
                  </View>
                ) : null}
              </View>

              <PrimaryButton
                title={saveSettings.isPending ? 'Đang lưu cấu hình…' : 'Lưu cấu hình thu phí'}
                disabled={saveSettings.isPending}
                onPress={() => saveSettings.mutate()}
              />
            </Card>
          )}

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
          {sepayPg ? (
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.settingTitle}>Trạng thái SePay PG</Text>
                <Text style={[styles.badge, sepayPg.configured ? styles.badgePaid : styles.badgePending]}>
                  {sepayPg.configured ? `Đã bật (${sepayPg.env})` : 'Chưa cấu hình'}
                </Text>
              </View>
              <Text style={styles.meta}>
                IPN: {sepayPg.ipnPath}
                {sepayPg.merchantId ? ` · Merchant ${sepayPg.merchantId}` : ''}
              </Text>
            </Card>
          ) : null}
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
  settingTitle: { fontSize: 14.5, fontWeight: '700', color: '#1c2420' },
  meta: { fontSize: 13.5, color: '#5a665e' },
  amount: { fontSize: 15, fontWeight: '800', color: ACCENT },
  code: { fontSize: 13.5, fontWeight: '700', color: '#1c2420', backgroundColor: '#eef3ef', padding: 8, borderRadius: 8 },
  badge: { fontSize: 11.5, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  badgePaid: { backgroundColor: '#e3efe9', color: ACCENT },
  badgePending: { backgroundColor: '#fef5e7', color: '#b45309' },

  pkgHeader: { fontSize: 13.5, fontWeight: '700', color: '#1c2420', marginTop: 4 },
  pkgList: { gap: 8 },
  pkgCard: {
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#dce4df',
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  pkgLabelInput: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1c2420',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d3ddd7',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  pkgNumRow: { flexDirection: 'row', gap: 10 },
  pkgNumCol: { flex: 1, gap: 3 },
  pkgNumLabel: { fontSize: 12, color: '#5a665e', fontWeight: '600' },
  pkgNumInput: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1c2420',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d3ddd7',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },

  pgBox: {
    backgroundColor: '#f4f8f6',
    borderWidth: 1,
    borderColor: '#d0dfd7',
    borderRadius: 12,
    padding: 11,
    gap: 6,
  },
  pgToggleLink: { fontSize: 13, fontWeight: '700', color: ACCENT, marginTop: 2 },
  pgForm: { gap: 8, marginTop: 6 },
});

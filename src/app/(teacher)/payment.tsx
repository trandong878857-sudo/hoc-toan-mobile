import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Alert, StyleSheet, Switch, Text, View } from 'react-native';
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
import {
  getBankSettings,
  getShuffleAdminOverview,
  savePaymentInstructions,
  saveShuffleAdminSettings,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { normalizeVietnamese } from '../../lib/formatters';

// Ngân hàng nhận tiền dùng chung cho cả Khóa học & Nạp lượt Trộn đề (VietQR / SePay)
// kèm bảng công tắc quản trị thu phí cho chủ sở hữu.
export default function TeacherPaymentScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const isOwner = teacherAuth?.kind === 'owner';
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const settings = useQuery({
    queryKey: ['teacherBankSettings', scope],
    queryFn: ({ signal }) => getBankSettings(creds, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 30_000,
  });

  const shuffleAdmin = useQuery({
    queryKey: ['shuffleAdminOverview', scope],
    queryFn: ({ signal }) => getShuffleAdminOverview(creds, signal),
    enabled: isOwner,
    staleTime: 15_000,
  });

  const [bankName, setBankName] = useState('');
  const [bankBin, setBankBin] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [instructions, setInstructions] = useState('');
  const [bankSearch, setBankSearch] = useState('');
  const [loaded, setLoaded] = useState(false);

  const [courseSalesEnabled, setCourseSalesEnabled] = useState(true);
  const [billingEnabled, setBillingEnabled] = useState(true);
  const [sepayAutoEnabled, setSepayAutoEnabled] = useState(true);
  const [freeCreditsOnSignup, setFreeCreditsOnSignup] = useState('10');
  const [freeMaxVersions, setFreeMaxVersions] = useState('4');
  const [paidMaxVersions, setPaidMaxVersions] = useState('50');
  const [maxFreeAccountsPerIp30d, setMaxFreeAccountsPerIp30d] = useState('2');
  const [shuffleLoaded, setShuffleLoaded] = useState(false);

  if (settings.data && !loaded) {
    setBankName(settings.data.bankName);
    setBankBin(settings.data.bankBin);
    setAccountNumber(settings.data.accountNumber);
    setAccountHolder(settings.data.accountHolder);
    setInstructions(settings.data.paymentInstructions);
    setLoaded(true);
  }

  if (shuffleAdmin.data && !shuffleLoaded) {
    const st = shuffleAdmin.data.settings;
    setCourseSalesEnabled(st.courseSalesEnabled !== false);
    setBillingEnabled(st.billingEnabled !== false);
    setSepayAutoEnabled(st.sepayAutoEnabled !== false);
    setFreeCreditsOnSignup(String(st.freeCreditsOnSignup));
    setFreeMaxVersions(String(st.freeMaxVersions));
    setPaidMaxVersions(String(st.paidMaxVersions));
    setMaxFreeAccountsPerIp30d(String(st.maxFreeAccountsPerIp30d));
    setShuffleLoaded(true);
  }

  const save = useMutation({
    mutationFn: () =>
      savePaymentInstructions(creds, {
        paymentInstructions: instructions.trim(),
        bankName: bankName.trim(),
        bankBin: bankBin.trim(),
        accountNumber: accountNumber.trim(),
        accountHolder: accountHolder.trim(),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['teacherBankSettings', scope] });
      Alert.alert('Đã lưu', 'Thông tin tài khoản nhận tiền VietQR / SePay đã được cập nhật.');
    },
    onError: (err) => Alert.alert('Chưa lưu được', errorMessage(err)),
  });

  const saveBilling = useMutation({
    mutationFn: () =>
      saveShuffleAdminSettings(creds, {
        courseSalesEnabled,
        billingEnabled,
        sepayAutoEnabled,
        freeCreditsOnSignup: Math.max(0, Number(freeCreditsOnSignup) || 0),
        freeMaxVersions: Math.max(1, Number(freeMaxVersions) || 4),
        paidMaxVersions: Math.max(1, Number(paidMaxVersions) || 50),
        maxFreeAccountsPerIp30d: Math.max(1, Number(maxFreeAccountsPerIp30d) || 2),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['shuffleAdminOverview'] });
      Alert.alert('Đã lưu cấu hình', 'Các công tắc thu phí Khóa học, Trộn đề và SePay đã áp dụng ngay.');
    },
    onError: (err) => Alert.alert('Chưa lưu được cấu hình', errorMessage(err)),
  });

  const banks = useMemo(() => {
    const all = settings.data?.banks ?? [];
    const q = normalizeVietnamese(bankSearch);
    const filtered = q ? all.filter((bank) => normalizeVietnamese(bank.name).includes(q)) : all;
    return filtered.slice(0, 12);
  }, [settings.data, bankSearch]);

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }
  if (settings.isPending) {
    return (
      <Screen header keyboard>
        <LoadingState />
      </Screen>
    );
  }
  if (settings.isError) {
    return (
      <Screen header keyboard>
        <ErrorState message={errorMessage(settings.error)} onRetry={() => void settings.refetch()} />
      </Screen>
    );
  }

  return (
    <Screen header keyboard>
      <Card>
        <Text style={styles.muted}>
          {settings.data.sepayConfigured && sepayAutoEnabled
            ? 'SePay đang bật tự động: tiền chuyển khoản đúng mã đơn sẽ tự kích hoạt khóa học và cộng lượt trộn đề.'
            : settings.data.sepayConfigured && !sepayAutoEnabled
              ? 'SePay đã cấu hình nhưng bạn đang tạm tắt tự động duyệt: các đơn mới sẽ chờ bạn duyệt tay ở mục Đơn hàng.'
              : 'Chưa cấu hình SePay trên máy chủ: học sinh và giáo viên chuyển khoản xong, bạn duyệt tay ở mục Đơn hàng.'}
        </Text>
      </Card>

      {isOwner ? (
        <>
          <SectionTitle>Điều khiển Thu phí & SePay</SectionTitle>
          <Card>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Mở nhận đơn mua khóa học mới</Text>
              <Switch value={courseSalesEnabled} onValueChange={setCourseSalesEnabled} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Bật thu phí theo lượt tải Trộn đề</Text>
              <Switch value={billingEnabled} onValueChange={setBillingEnabled} />
            </View>
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Tự động duyệt tiền vào qua SePay</Text>
              <Switch value={sepayAutoEnabled} onValueChange={setSepayAutoEnabled} />
            </View>
            <View style={styles.grid2}>
              <View style={styles.col}>
                <Field
                  label="Lượt Free khi ĐK"
                  keyboardType="number-pad"
                  value={freeCreditsOnSignup}
                  onChangeText={setFreeCreditsOnSignup}
                />
              </View>
              <View style={styles.col}>
                <Field
                  label="Trần nick Free/IP (30d)"
                  keyboardType="number-pad"
                  value={maxFreeAccountsPerIp30d}
                  onChangeText={setMaxFreeAccountsPerIp30d}
                />
              </View>
            </View>
            <View style={styles.grid2}>
              <View style={styles.col}>
                <Field
                  label="Trần mã đề Free/lần"
                  keyboardType="number-pad"
                  value={freeMaxVersions}
                  onChangeText={setFreeMaxVersions}
                />
              </View>
              <View style={styles.col}>
                <Field
                  label="Trần mã đề Paid/lần"
                  keyboardType="number-pad"
                  value={paidMaxVersions}
                  onChangeText={setPaidMaxVersions}
                />
              </View>
            </View>
            <PrimaryButton
              title={saveBilling.isPending ? 'Đang lưu…' : 'Lưu cấu hình Thu phí & SePay'}
              disabled={saveBilling.isPending}
              onPress={() => saveBilling.mutate()}
            />
          </Card>
        </>
      ) : null}

      <SectionTitle>Tài khoản nhận tiền (Khóa học & Trộn đề)</SectionTitle>
      <Card>
        <Field label="Tìm ngân hàng" value={bankSearch} onChangeText={setBankSearch} placeholder="Vd: MB, Vietcombank" />
        <View style={styles.chipRow}>
          {banks.map((bank) => (
            <Chip
              key={bank.bin}
              label={bank.name}
              active={bankBin === bank.bin}
              onPress={() => {
                setBankName(bank.name);
                setBankBin(bank.bin);
              }}
            />
          ))}
        </View>
        {bankName ? (
          <Text style={styles.muted}>
            Đang chọn: {bankName}
            {bankBin ? ` (BIN ${bankBin})` : ''}
          </Text>
        ) : null}
        <Field
          label="Số tài khoản"
          value={accountNumber}
          onChangeText={setAccountNumber}
          keyboardType="number-pad"
          autoCapitalize="none"
        />
        <Field label="Chủ tài khoản" value={accountHolder} onChangeText={setAccountHolder} autoCapitalize="characters" />
        <Field
          label="Hướng dẫn chuyển khoản cho học sinh"
          value={instructions}
          onChangeText={setInstructions}
          multiline
          placeholder="Vd: Chuyển khoản ghi đúng mã đơn, chụp màn hình gửi thầy nếu cần."
        />
        <PrimaryButton
          title={save.isPending ? 'Đang lưu…' : 'Lưu thông tin nhận tiền'}
          disabled={save.isPending}
          onPress={() => save.mutate()}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  muted: { fontSize: 14, color: '#5a665e' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 4 },
  switchLabel: { flex: 1, fontSize: 14, fontWeight: '600', color: '#1c2420' },
  grid2: { flexDirection: 'row', gap: 10 },
  col: { flex: 1 },
});

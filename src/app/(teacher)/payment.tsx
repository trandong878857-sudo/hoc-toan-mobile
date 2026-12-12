import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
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
import { getBankSettings, savePaymentInstructions } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { normalizeVietnamese } from '../../lib/formatters';

// Ngân hàng nhận tiền khóa học: chọn ngân hàng, số tài khoản, chủ tài khoản,
// hướng dẫn chuyển khoản hiện cho học sinh khi mua khóa trên web.
export default function TeacherPaymentScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const settings = useQuery({
    queryKey: ['teacherBankSettings', scope],
    queryFn: ({ signal }) => getBankSettings(creds, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 30_000,
  });

  const [bankName, setBankName] = useState('');
  const [bankBin, setBankBin] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [instructions, setInstructions] = useState('');
  const [bankSearch, setBankSearch] = useState('');
  const [loaded, setLoaded] = useState(false);

  // Nạp form một lần khi dữ liệu về (mẫu render-adjust).
  if (settings.data && !loaded) {
    setBankName(settings.data.bankName);
    setBankBin(settings.data.bankBin);
    setAccountNumber(settings.data.accountNumber);
    setAccountHolder(settings.data.accountHolder);
    setInstructions(settings.data.paymentInstructions);
    setLoaded(true);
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
      Alert.alert('Đã lưu', 'Thông tin nhận tiền đã được cập nhật.');
    },
    onError: (err) => Alert.alert('Chưa lưu được', errorMessage(err)),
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
          {settings.data.sepayConfigured
            ? 'SePay đã kết nối: tiền vào đúng mã đơn sẽ tự kích hoạt khóa.'
            : 'Chưa kết nối SePay: học sinh chuyển khoản xong, bạn xác nhận tay ở mục Đơn hàng.'}
        </Text>
      </Card>

      <SectionTitle>Tài khoản nhận tiền</SectionTitle>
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
});

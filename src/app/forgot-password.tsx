import { useMutation } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { OtpSixDigitsInput } from '../components/OtpSixDigitsInput';
import { ACCENT, Field, PasswordField, PrimaryButton } from '../components/ui';
import { requestPasswordReset, resetPasswordWithCode } from '../lib/api';
import { useAuth } from '../lib/auth';

export default function ForgotPasswordScreen() {
  const { adoptSession } = useAuth();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const requestMutation = useMutation({
    mutationFn: () => requestPasswordReset(email.trim()),
    onSuccess: (res) => {
      if (res.delivery === 'unavailable') {
        setError('Hệ thống gửi mail đang trục trặc, chưa gửi được mã. Em thử lại sau ít phút nhé.');
        return;
      }
      setCodeSent(true);
      setError(null);
      setCooldown(60);
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Không gửi được mã. Hãy thử lại.'),
  });
  const resetMutation = useMutation({
    mutationFn: (...args: [otpCode?: string]) => resetPasswordWithCode(email.trim(), args[0] ?? code, newPassword),
    onSuccess: async (res) => {
      // Stack.Protected tự chuyển sang màn hình chính khi có phiên.
      // className chưa có trong phản hồi đặt lại mật khẩu; GĐ 1 sẽ tải hồ sơ
      // đầy đủ từ dashboard nên tên lớp sẽ hiện lại.
      await adoptSession(
        res.sessionToken,
        {
          id: res.account.id,
          name: res.account.name,
          className: null,
          email: res.account.email,
          hasPassword: true,
        },
        'password',
      );
    },
    onError: (e) =>
      setError(e instanceof Error ? e.message : 'Đặt lại mật khẩu thất bại. Hãy thử lại.'),
  });

  const busy = requestMutation.isPending || resetMutation.isPending;
  const passwordValid = newPassword.length >= 6 && newPassword.length <= 100;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        // Màn gốc không có header/tab phía trên nên offset để 0.
        keyboardVerticalOffset={0}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <Text style={styles.title}>Quên mật khẩu</Text>
          <Text style={styles.note}>
            Mã đặt lại và mã đăng nhập dùng chung một bảng — xin mã mới sẽ làm mã cũ hết hiệu lực.
          </Text>
          <Field
            label="Email"
            required
            editable={!busy}
            placeholder="Nhập email của em"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            keyboardType="email-address"
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              setCodeSent(false);
              setCode('');
            }}
          />
          <PrimaryButton
            title={cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : 'Gửi mã đặt lại'}
            loading={requestMutation.isPending}
            disabled={busy || cooldown > 0 || email.trim().length === 0}
            onPress={() => requestMutation.mutate()}
          />
          {codeSent ? (
            <>
              <Text style={styles.otpLabel}>Mã xác thực<Text style={styles.requiredStar}> *</Text></Text>
              <OtpSixDigitsInput
                value={code}
                onChange={(next) => { setCode(next); setError(null); }}
                onComplete={passwordValid ? (otpCode) => { setError(null); resetMutation.mutate(otpCode); } : undefined}
                disabled={busy}
                hasError={resetMutation.isError}
                autoFocus
                ariaLabel={`Mã 6 số đã gửi tới ${email.trim()}`}
              />
              <PasswordField
                label="Mật khẩu mới"
                required
                editable={!busy}
                placeholder="6–100 ký tự"
                autoComplete="new-password"
                textContentType="newPassword"
                maxLength={100}
                value={newPassword}
                onChangeText={setNewPassword}
              />
              <PrimaryButton
                title="Đặt mật khẩu mới"
                loading={resetMutation.isPending}
                disabled={busy || code.length !== 6 || !passwordValid}
                onPress={() => {
                  setError(null);
                  resetMutation.mutate();
                }}
              />
            </>
          ) : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Link href="/login" dismissTo style={styles.link}>
            Quay lại đăng nhập
          </Link>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F4F5F3' },
  flex: { flex: 1 },
  container: {
    flexGrow: 1,
    padding: 24,
    justifyContent: 'center',
    gap: 12,
    // Màn hình rộng (tablet ngang): giới hạn chiều rộng form như login.
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  title: { fontSize: 26, fontWeight: '800', color: ACCENT, textAlign: 'center' },
  note: { fontSize: 14, color: '#666', textAlign: 'center', marginBottom: 8 },
  error: { color: '#B3261E', fontSize: 14 },
  otpLabel: { fontWeight: '700', color: '#33413a' },
  requiredStar: { color: '#B3261E' },
  link: { color: ACCENT, textAlign: 'center', marginTop: 8 },
});

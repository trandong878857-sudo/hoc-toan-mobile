import { useMutation } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ACCENT,
  ErrorState,
  Field,
  PasswordField,
  PrimaryButton,
  Screen,
} from '../components/ui';
import { OtpSixDigitsInput } from '../components/OtpSixDigitsInput';
import { requestTeacherLoginCode } from '../lib/api';
import { useAuth } from '../lib/auth';

// Cổng giáo viên: email + mật khẩu (chủ sở hữu dùng mật khẩu owner),
// hoặc mã OTP qua email cho giáo viên ngoài.
export default function TeacherLoginScreen() {
  const { loginTeacherWithPassword, loginTeacherWithCode } = useAuth();
  const [mode, setMode] = useState<'password' | 'code'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const fail = (e: unknown) =>
    setError(e instanceof Error ? e.message : 'Đăng nhập thất bại. Hãy thử lại.');
  const passwordMutation = useMutation({
    mutationFn: () => loginTeacherWithPassword(email.trim(), password),
    onError: fail,
  });
  const codeMutation = useMutation({
    mutationFn: (...args: [otpCode?: string]) => loginTeacherWithCode(email.trim(), args[0] ?? code),
    onError: fail,
  });
  const requestMutation = useMutation({
    mutationFn: () => requestTeacherLoginCode(email.trim()),
    onSuccess: (res) => {
      if (res.delivery === 'unavailable') {
        setError('Hệ thống gửi mail đang trục trặc, chưa gửi được mã. Hãy thử lại sau ít phút.');
        return;
      }
      setCodeSent(true);
      setError(null);
      setCooldown(60);
    },
    onError: fail,
  });
  const busy = passwordMutation.isPending || codeMutation.isPending || requestMutation.isPending;

  return (
    <Screen keyboard>
      <Text style={styles.title}>Giáo viên</Text>
      <View style={styles.tabs}>
        {(['password', 'code'] as const).map((m) => (
          <Pressable
            key={m}
            accessibilityRole="tab"
            accessibilityState={{ selected: mode === m, disabled: busy }}
            disabled={busy}
            onPress={() => setMode(m)}
            style={[styles.tab, mode === m && styles.tabActive]}
          >
            <Text style={[styles.tabText, mode === m && styles.tabTextActive]}>
              {m === 'password' ? 'Mật khẩu' : 'Mã qua email'}
            </Text>
          </Pressable>
        ))}
      </View>
      <Field
        label="Email"
        required
        editable={!busy}
        value={email}
        onChangeText={setEmail}
        placeholder="email@example.com"
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        autoComplete="email"
      />
      {mode === 'password' ? (
        <PasswordField
          label="Mật khẩu"
          required
          editable={!busy}
          value={password}
          onChangeText={setPassword}
          placeholder="Nhập mật khẩu"
          autoComplete="password"
        />
      ) : (
        <View style={{ gap: 10 }}>
          <Text style={styles.otpLabel}>Mã xác thực<Text style={styles.requiredStar}> *</Text></Text>
          <OtpSixDigitsInput
            value={code}
            onChange={(next) => { setCode(next); setError(null); }}
            onComplete={codeSent ? (otpCode) => { setError(null); codeMutation.mutate(otpCode); } : undefined}
            disabled={busy}
            hasError={codeMutation.isError}
            ariaLabel={codeSent ? `Mã 6 số đã gửi tới ${email.trim()}` : 'Mã xác thực 6 số'}
          />
          <PrimaryButton
            title={cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : 'Gửi mã qua email'}
            loading={requestMutation.isPending}
            disabled={busy || cooldown > 0 || !email.trim()}
            onPress={() => requestMutation.mutate()}
          />
          {codeSent ? <Text style={styles.note}>Đã gửi mã. Mã có hiệu lực 20 phút.</Text> : null}
        </View>
      )}
      {error ? <ErrorState message={error} /> : null}
      <PrimaryButton
        title="Đăng nhập"
        loading={mode === 'password' ? passwordMutation.isPending : codeMutation.isPending}
        disabled={busy || !email.trim() || (mode === 'password' ? !password : code.length !== 6)}
        onPress={() => {
          setError(null);
          if (mode === 'password') passwordMutation.mutate();
          else codeMutation.mutate();
        }}
      />
      <Link href="/teacher-register" style={styles.link}>
        Đăng ký tài khoản giáo viên
      </Link>
      <Link href="/login" style={styles.link}>
        Đăng nhập học sinh
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 28, fontWeight: '800', color: ACCENT, textAlign: 'center', marginVertical: 12 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    backgroundColor: '#fff',
  },
  tabActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  tabText: { fontWeight: '700', color: '#33413a' },
  tabTextActive: { color: '#fff' },
  link: { color: ACCENT, fontWeight: '700', textAlign: 'center', paddingVertical: 6 },
  note: { color: '#5a665e', textAlign: 'center' },
  otpLabel: { fontWeight: '700', color: '#33413a' },
  requiredStar: { color: '#B3261E' },
});

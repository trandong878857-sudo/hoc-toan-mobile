import { Ionicons } from '@expo/vector-icons';
import { useMutation } from '@tanstack/react-query';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ACCENT, PrimaryButton } from '../components/PrimaryButton';
import { OtpSixDigitsInput } from '../components/OtpSixDigitsInput';
import TrangNguyenAvatar from '../components/TrangNguyenAvatar';
import { requestEmailLoginCode } from '../lib/api';
import { useAuth } from '../lib/auth';

type Mode = 'password' | 'code';

export default function LoginScreen() {
  const { loginWithPassword, loginWithCode } = useAuth();
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [registering, setRegistering] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // Đăng nhập thành công thì Stack.Protected tự chuyển sang màn hình chính.
  const passwordMutation = useMutation({
    mutationFn: () => loginWithPassword(email.trim(), password),
    onError: (e) => setError(e instanceof Error ? e.message : 'Đăng nhập thất bại. Hãy thử lại.'),
  });
  const codeMutation = useMutation({
    mutationFn: (...args: [otpCode?: string]) => loginWithCode(email.trim(), args[0] ?? code),
    onError: (e) => setError(e instanceof Error ? e.message : 'Mã chưa đúng. Hãy thử lại.'),
  });
  const requestCodeMutation = useMutation({
    mutationFn: () => requestEmailLoginCode(email.trim()),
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

  const busy =
    passwordMutation.isPending || codeMutation.isPending || requestCodeMutation.isPending;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        // Màn gốc không có header/tab phía trên nên offset để 0.
        keyboardVerticalOffset={0}
      >
        <ScrollView
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.logoWrap}><View style={styles.logoTile}><Text style={styles.logoSigma}>∑</Text></View></View>
          <View style={styles.avatarWrap}><TrangNguyenAvatar size={100} /></View>
          <Text style={styles.title}>{registering ? 'Đăng ký học sinh' : 'Đăng nhập'}</Text>
          <Text style={styles.subtitle}>
            {registering
              ? 'Học sinh mới nhập email để nhận mã 6 số tạo tài khoản và điền thông tin lớp học.'
              : 'Cổng học sinh — Học Gì Học Đi'}
          </Text>
          <View style={styles.tabs} accessibilityRole="tablist">
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === 'password', disabled: busy }}
              disabled={busy}
              onPress={() => {
                setMode('password');
                setRegistering(false);
                setError(null);
              }}
              style={[styles.tab, mode === 'password' && styles.tabActive]}
            >
              <Text style={mode === 'password' ? styles.tabTextActive : styles.tabText}>Mật khẩu</Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: mode === 'code', disabled: busy }}
              disabled={busy}
              onPress={() => {
                setMode('code');
                setError(null);
              }}
              style={[styles.tab, mode === 'code' && styles.tabActive]}
            >
              <Text style={mode === 'code' ? styles.tabTextActive : styles.tabText}>Mã qua email</Text>
            </Pressable>
          </View>
          <Text style={styles.label}>
            Email<Text style={styles.requiredStar}> *</Text>
          </Text>
          <TextInput
            editable={!busy}
            style={styles.input}
            placeholder="Nhập email của em"
            placeholderTextColor="#999"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="emailAddress"
            keyboardType="email-address"
            value={email}
            onChangeText={(text) => {
              setEmail(text);
              // Đổi email thì mã đã gửi không còn ý nghĩa.
              setCodeSent(false);
              setCode('');
            }}
          />
          {mode === 'password' ? (
            <>
              <Text style={styles.label}>
                Mật khẩu<Text style={styles.requiredStar}> *</Text>
              </Text>
              <View style={styles.passwordRow}>
                <TextInput
                  editable={!busy}
                  style={[styles.input, styles.passwordInput]}
                  placeholder="Nhập mật khẩu"
                  placeholderTextColor="#999"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  textContentType="password"
                  value={password}
                  onChangeText={setPassword}
                />
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  onPress={() => setShowPassword((v) => !v)}
                  style={styles.eyeButton}
                >
                  <Ionicons
                    name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                    size={22}
                    color="#5a665e"
                  />
                </Pressable>
              </View>
            </>
          ) : (
            <>
              <Text style={styles.label}>
                Mã xác thực<Text style={styles.requiredStar}> *</Text>
              </Text>
              <OtpSixDigitsInput
                value={code}
                onChange={(next) => { setCode(next); setError(null); }}
                onComplete={codeSent ? (otpCode) => { setError(null); codeMutation.mutate(otpCode); } : undefined}
                disabled={busy}
                hasError={codeMutation.isError}
                ariaLabel={codeSent ? `Mã 6 số đã gửi tới ${email.trim()}` : 'Mã xác thực 6 số'}
              />
              <PrimaryButton
                title={
                  cooldown > 0
                    ? `Gửi lại mã sau ${cooldown}s`
                    : codeSent
                      ? 'Gửi lại mã'
                      : 'Gửi mã qua email'
                }
                loading={requestCodeMutation.isPending}
                disabled={busy || cooldown > 0 || email.trim().length === 0}
                onPress={() => requestCodeMutation.mutate()}
              />
            </>
          )}
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <PrimaryButton
            title={registering ? 'Đăng ký' : 'Đăng nhập'}
            loading={
              mode === 'password' ? passwordMutation.isPending : codeMutation.isPending
            }
            disabled={
              busy ||
              email.trim().length === 0 ||
              (mode === 'password' ? password.length === 0 : code.length !== 6)
            }
            onPress={() => {
              setError(null);
              if (mode === 'password') passwordMutation.mutate();
              else codeMutation.mutate();
            }}
          />
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              if (registering) {
                setMode('password');
                setRegistering(false);
              } else {
                setMode('code');
                setRegistering(true);
              }
              setError(null);
            }}
          >
            <Text style={styles.link}>{registering ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký học sinh mới'}</Text>
          </Pressable>
          <Link href="/forgot-password" style={styles.link}>
            Quên mật khẩu?
          </Link>
          <Link href="/teacher-login" style={styles.link}>
            Đăng nhập giáo viên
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
    // Màn hình rộng (tablet ngang): giới hạn chiều rộng form, căn giữa.
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
  },
  label: { fontSize: 15, fontWeight: '700', color: '#1a1a1a', marginBottom: -6 },
  requiredStar: { color: '#c0392b' },
  passwordRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  passwordInput: { flex: 1 },
  eyeButton: {
    // Vùng bấm tối thiểu 44×44 cho dễ chạm.
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
  },
  avatarWrap: { width: '100%', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { fontSize: 26, fontWeight: '800', color: ACCENT, textAlign: 'center' },
  logoWrap: { width: '100%', alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginBottom: 10 },
  logoTile: { width: 56, height: 56, borderRadius: 14, backgroundColor: '#EEF2EF', borderWidth: 1, borderColor: '#DCE3DE', alignItems: 'center', justifyContent: 'center' },
  logoSigma: { fontSize: 32, fontWeight: '800', color: ACCENT },
  subtitle: { fontSize: 14, color: '#666', textAlign: 'center', marginBottom: 12 },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
  },
  tabActive: { borderColor: ACCENT, backgroundColor: '#EEF2EF' },
  tabText: { color: '#33413a' },
  tabTextActive: { color: ACCENT, fontWeight: '700' },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: '#1c2420',
  },
  error: { color: '#B3261E', fontSize: 14 },
  link: { color: ACCENT, textAlign: 'center', marginTop: 8 },
});

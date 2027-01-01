import { useSmartKeyboardLiftScroll } from "../components/ui";
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation } from '@tanstack/react-query';
import { Link, router, useLocalSearchParams } from 'expo-router';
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
import { OtpSixDigitsInput } from '../components/OtpSixDigitsInput';
import { ACCENT, PrimaryButton } from '../components/PrimaryButton';
import TrangNguyenAvatar from '../components/TrangNguyenAvatar';
import { requestEmailLoginCode, type StudentGrade } from '../lib/api';
import { useAuth } from '../lib/auth';

type Mode = 'password' | 'code';

const GRADES: { value: StudentGrade; label: string }[] = [
  { value: '10', label: 'Lớp 10' },
  { value: '11', label: 'Lớp 11' },
  { value: '12', label: 'Lớp 12' },
];

export default function LoginScreen() {
  const { register, returnTo } = useLocalSearchParams<{ register?: string; returnTo?: string }>();
  const safeReturnTo =
    typeof returnTo === 'string' && returnTo.startsWith('/s/') ? returnTo : null;
  const { loginWithPassword, loginWithCode, registerStudentAccount } = useAuth();
  const kbLift = useSmartKeyboardLiftScroll();
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [showPassword, setShowPassword] = useState(false);
  const [registering, setRegistering] = useState(register === '1');
  const [lastRegisterParam, setLastRegisterParam] = useState(register);
  if (register !== lastRegisterParam) {
    setLastRegisterParam(register);
    if (register === '1') setRegistering(true);
  }

  // Trường Bước 1 Đăng ký học sinh miễn phí (lưu ngay vào server để không mất Khối/Tỉnh/Trường)
  const [regName, setRegName] = useState('');
  const [regGrade, setRegGrade] = useState<StudentGrade>('12');
  const [regProvince, setRegProvince] = useState('');
  const [regSchoolName, setRegSchoolName] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  // Đăng nhập / đăng ký thành công: nếu có returnTo (/s/...) thì mở lại ngay khung chia sẻ để tự mở khóa.
  const navigateReturnIfNeeded = () => {
    if (safeReturnTo) {
      setTimeout(() => {
        router.replace(safeReturnTo as never);
      }, 60);
    }
  };
  const passwordMutation = useMutation({
    mutationFn: () => loginWithPassword(email.trim(), password),
    onSuccess: navigateReturnIfNeeded,
    onError: (e) => setError(e instanceof Error ? e.message : 'Đăng nhập thất bại. Hãy thử lại.'),
  });
  const codeMutation = useMutation({
    mutationFn: () => loginWithCode(email.trim(), code),
    onSuccess: navigateReturnIfNeeded,
    onError: (e) => setError(e instanceof Error ? e.message : 'Mã chưa đúng. Hãy thử lại.'),
  });
  const registerMutation = useMutation({
    mutationFn: () =>
      registerStudentAccount({
        name: regName.trim(),
        email: email.trim(),
        password,
        grade: regGrade,
        province: regProvince.trim() || undefined,
        schoolName: regSchoolName.trim() || undefined,
      }),
    onSuccess: navigateReturnIfNeeded,
    onError: (e) => setError(e instanceof Error ? e.message : 'Chưa đăng ký được. Hãy thử lại.'),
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
    passwordMutation.isPending ||
    codeMutation.isPending ||
    requestCodeMutation.isPending ||
    registerMutation.isPending;

  const canSubmitRegister =
    !busy &&
    regName.trim().length >= 2 &&
    email.trim().length > 0 &&
    password.length >= 6;

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        // Màn gốc không có header/tab phía trên nên offset để 0.
        keyboardVerticalOffset={0}
      >
        <ScrollView
          ref={kbLift.activeScrollRef}
          onScroll={(e) => kbLift.registerScroll(e)}
          scrollEventThrottle={16}
          onTouchEndCapture={kbLift.notifyPossibleFocusChange}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          contentContainerStyle={[styles.container, { paddingBottom: kbLift.keyboardBottomPad }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.logoWrap}>
            <View style={styles.logoTile}>
              <Text style={styles.logoSigma}>∑</Text>
            </View>
          </View>
          <View style={styles.avatarWrap}>
            <TrangNguyenAvatar size={100} />
          </View>
          <Text style={styles.title}>{registering ? 'Đăng ký học sinh' : 'Đăng nhập'}</Text>
          <Text style={styles.subtitle}>
            {registering
              ? 'Bước 1/2 · Tạo tài khoản miễn phí — Khối lớp, Tỉnh và Trường sẽ được lưu ngay để sang Bước 2 chốt mục tiêu học tập.'
              : 'Cổng học sinh — Học Gì Học Đi'}
          </Text>

          {/* Phễu trải nghiệm công khai không bắt đăng nhập (đạt chuẩn App Store / Google Play) */}
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => router.push('/public-library')}
            style={({ pressed }) => [styles.guestCard, pressed && styles.guestCardPressed]}
          >
            <View style={styles.guestCardBadgeRow}>
              <Text style={styles.guestCardBadge}>MIỄN PHÍ · KHÔNG CẦN ĐĂNG NHẬP</Text>
            </View>
            <Text style={styles.guestCardTitle}>📚 Xem Thư viện đề chuẩn & Làm thử ngay →</Text>
            <Text style={styles.guestCardSub}>
              Khám phá bộ đề Toán THPT đã kiểm duyệt · Bấm máy tính fx-580/880 trực tiếp & chấm điểm tự động.
            </Text>
          </Pressable>

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => router.push('/s/ENTER' as any)}
            style={({ pressed }) => [styles.guestCard, { marginTop: 8 }, pressed && styles.guestCardPressed]}
          >
            <View style={styles.guestCardBadgeRow}>
              <Text style={styles.guestCardBadge}>QUÉT PHIẾU GIẤY BỘ GD&ĐT · BALO ĐỀ 30 NGÀY</Text>
            </View>
            <Text style={styles.guestCardTitle}>📷 Nhập / Quét Mã QR Phiếu Trắc Nghiệm Trên Lớp →</Text>
            <Text style={styles.guestCardSub}>
              Chụp phiếu trả lời 2 mặt chuẩn Bộ GD&ĐT để tự nắn phẳng 4 góc, chấm điểm ngay và xem Video giải 1080p.
            </Text>
          </Pressable>

          {registering ? (
            <>
              <Text style={styles.label}>
                Họ và tên<Text style={styles.requiredStar}> *</Text>
              </Text>
              <TextInput
                editable={!busy}
                style={styles.input}
                placeholder="Ví dụ: Nguyễn Văn A"
                placeholderTextColor="#999"
                autoCapitalize="words"
                autoComplete="name"
                value={regName}
                onChangeText={setRegName}
              />

              <Text style={styles.label}>
                Email đăng nhập<Text style={styles.requiredStar}> *</Text>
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
                onChangeText={setEmail}
              />

              <Text style={styles.label}>
                Mật khẩu (từ 6 ký tự)<Text style={styles.requiredStar}> *</Text>
              </Text>
              <View style={styles.passwordRow}>
                <TextInput
                  editable={!busy}
                  style={[styles.input, styles.passwordInput]}
                  placeholder="Tạo mật khẩu từ 6 ký tự trở lên"
                  placeholderTextColor="#999"
                  secureTextEntry={!showPassword}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="new-password"
                  textContentType="newPassword"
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

              <Text style={styles.label}>
                Khối lớp đang học<Text style={styles.requiredStar}> *</Text>
              </Text>
              <View style={styles.tabs} accessibilityRole="radiogroup">
                {GRADES.map((g) => {
                  const active = regGrade === g.value;
                  return (
                    <Pressable
                      key={g.value}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: active, disabled: busy }}
                      disabled={busy}
                      onPress={() => setRegGrade(g.value)}
                      style={[styles.tab, active && styles.tabActive]}
                    >
                      <Text style={active ? styles.tabTextActive : styles.tabText}>{g.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              <Text style={styles.label}>Tỉnh / Thành phố (tùy chọn)</Text>
              <TextInput
                editable={!busy}
                style={styles.input}
                placeholder="Ví dụ: Tây Ninh"
                placeholderTextColor="#999"
                autoCapitalize="words"
                value={regProvince}
                onChangeText={setRegProvince}
              />

              <Text style={styles.label}>Trường THPT đang học (tùy chọn)</Text>
              <TextInput
                editable={!busy}
                style={styles.input}
                placeholder="Ví dụ: THPT Chuyên Hoàng Lê Kha"
                placeholderTextColor="#999"
                autoCapitalize="words"
                value={regSchoolName}
                onChangeText={setRegSchoolName}
              />

              {error ? <Text style={styles.error}>{error}</Text> : null}
              <PrimaryButton
                title="Tạo tài khoản & Chốt mục tiêu →"
                loading={registerMutation.isPending}
                disabled={!canSubmitRegister}
                onPress={() => {
                  setError(null);
                  registerMutation.mutate();
                }}
              />
            </>
          ) : (
            <>
              <View style={styles.tabs} accessibilityRole="tablist">
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: mode === 'password', disabled: busy }}
                  disabled={busy}
                  onPress={() => {
                    setMode('password');
                    setError(null);
                  }}
                  style={[styles.tab, mode === 'password' && styles.tabActive]}
                >
                  <Text style={mode === 'password' ? styles.tabTextActive : styles.tabText}>
                    Mật khẩu
                  </Text>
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
                  <Text style={mode === 'code' ? styles.tabTextActive : styles.tabText}>
                    Mã qua email
                  </Text>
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
                    onChangeText={(text) => {
                      setCode(text);
                      if (error) setError(null);
                    }}
                    onComplete={() => {
                      if (!busy && email.trim().length > 0) codeMutation.mutate();
                    }}
                    disabled={busy}
                    error={Boolean(error)}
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
                title="Đăng nhập"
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
            </>
          )}

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              setRegistering((prev) => !prev);
              setMode('password');
              setError(null);
            }}
          >
            <Text style={styles.link}>
              {registering ? 'Đã có tài khoản? Đăng nhập' : 'Chưa có tài khoản? Đăng ký học sinh mới'}
            </Text>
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
  avatarWrap: {
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  title: { fontSize: 26, fontWeight: '800', color: ACCENT, textAlign: 'center' },
  logoWrap: {
    width: '100%',
    alignSelf: 'center',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  logoTile: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: '#EEF2EF',
    borderWidth: 1,
    borderColor: '#DCE3DE',
    alignItems: 'center',
    justifyContent: 'center',
  },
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
  guestCard: {
    backgroundColor: '#E8F3EE',
    borderWidth: 1.5,
    borderColor: '#9ACAB6',
    borderRadius: 14,
    padding: 14,
    gap: 4,
    marginBottom: 4,
  },
  guestCardPressed: { opacity: 0.85 },
  guestCardBadgeRow: { flexDirection: 'row', alignItems: 'center' },
  guestCardBadge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: ACCENT,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  guestCardTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#0B533D',
    marginTop: 2,
  },
  guestCardSub: {
    fontSize: 12.5,
    lineHeight: 18,
    color: '#2F5246',
  },
});

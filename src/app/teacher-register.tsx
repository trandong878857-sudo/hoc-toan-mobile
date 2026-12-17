import { useMutation } from '@tanstack/react-query';
import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { OtpSixDigitsInput } from '../components/OtpSixDigitsInput';
import {
  ACCENT,
  ErrorState,
  Field,
  PasswordField,
  PrimaryButton,
  Screen,
} from '../components/ui';
import { registerTeacher, requestTeacherLoginCode } from '../lib/api';
import { useAuth } from '../lib/auth';

// Giáo viên đăng ký miễn phí kèm Tỉnh/Trường (không bắt buộc) và xác thực OTP 6 số ngay tại chỗ.
export default function TeacherRegisterScreen() {
  const { loginTeacherWithCode } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [province, setProvince] = useState('');
  const [school, setSchool] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [sentTo, setSentTo] = useState('');
  const [otp, setOtp] = useState('');
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((v) => v - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const registerMutation = useMutation({
    mutationFn: () =>
      registerTeacher({
        name: name.trim(),
        email: email.trim(),
        password,
        phone: phone.trim(),
        subject: subject.trim(),
        province: province.trim(),
        school: school.trim(),
      }),
    onSuccess: () => {
      setError(null);
      setSentTo(email.trim());
      setOtp('');
      setCooldown(60);
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Đăng ký thất bại. Hãy thử lại.'),
  });

  const verifyMutation = useMutation({
    mutationFn: (codeOverride?: string) => loginTeacherWithCode(sentTo, codeOverride ?? otp),
    onSuccess: () => {
      router.replace('/(teacher)/(tabs)');
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Mã xác thực chưa đúng hoặc đã hết hạn.'),
  });

  const resendMutation = useMutation({
    mutationFn: () => requestTeacherLoginCode(sentTo),
    onSuccess: () => {
      setError(null);
      setCooldown(60);
    },
    onError: (e) => setError(e instanceof Error ? e.message : 'Không gửi lại được mã xác thực.'),
  });

  if (sentTo) {
    return (
      <Screen keyboard>
        <Text style={styles.title}>Xác thực email giáo viên</Text>
        <Text style={styles.note}>
          Nhập mã 6 số đã gửi tới <Text style={styles.bold}>{sentTo}</Text> để kích hoạt và vào thẳng trang giáo viên.
        </Text>
        <OtpSixDigitsInput
          value={otp}
          onChangeText={(next) => {
            setOtp(next);
            if (error) setError(null);
          }}
          onComplete={(code) => {
            if (!verifyMutation.isPending) verifyMutation.mutate(code);
          }}
          disabled={verifyMutation.isPending}
          error={Boolean(error)}
          autoFocus
        />
        {error ? <ErrorState message={error} /> : null}
        <PrimaryButton
          title={verifyMutation.isPending ? 'Đang xác thực…' : 'Xác thực & vào trang giáo viên'}
          loading={verifyMutation.isPending}
          disabled={verifyMutation.isPending || otp.length !== 6}
          onPress={() => {
            setError(null);
            verifyMutation.mutate(otp);
          }}
        />
        <PrimaryButton
          title={cooldown > 0 ? `Gửi lại mã sau ${cooldown}s` : 'Gửi lại mã xác thực'}
          loading={resendMutation.isPending}
          disabled={cooldown > 0 || resendMutation.isPending || verifyMutation.isPending}
          onPress={() => resendMutation.mutate()}
        />
        <Pressable
          onPress={() => {
            setSentTo('');
            setOtp('');
            setError(null);
          }}
        >
          <Text style={styles.link}>← Quay lại sửa thông tin / email khác</Text>
        </Pressable>
      </Screen>
    );
  }

  return (
    <Screen keyboard>
      <Text style={styles.title}>Đăng ký giáo viên</Text>
      <Field
        label="Họ tên"
        required
        editable={!registerMutation.isPending}
        value={name}
        onChangeText={setName}
        placeholder="Nguyễn Văn A"
      />
      <Field
        label="Email"
        required
        editable={!registerMutation.isPending}
        value={email}
        onChangeText={setEmail}
        placeholder="email@example.com"
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="email"
      />
      <PasswordField
        label="Mật khẩu"
        required
        editable={!registerMutation.isPending}
        value={password}
        onChangeText={setPassword}
        placeholder="Ít nhất 6 ký tự"
        autoComplete="new-password"
      />
      <Field
        label="Số điện thoại (không bắt buộc)"
        editable={!registerMutation.isPending}
        value={phone}
        onChangeText={setPhone}
        keyboardType="phone-pad"
      />
      <Field
        label="Môn dạy (không bắt buộc)"
        editable={!registerMutation.isPending}
        value={subject}
        onChangeText={setSubject}
        placeholder="Toán"
      />
      <View style={styles.hintBox}>
        <Text style={styles.hintText}>
          ✨ Gợi ý nên điền (không bắt buộc): Nhập Tỉnh và Trường để khi xuất đề Word/PDF hệ thống tự động dàn sẵn khung
          tiêu đề 2 cột IN HOA chuẩn đề thi của trường.
        </Text>
      </View>
      <Field
        label="Tỉnh / Thành phố (Sở GD&ĐT)"
        editable={!registerMutation.isPending}
        value={province}
        onChangeText={setProvince}
        placeholder="Ví dụ: Tây Ninh (không bắt buộc)"
      />
      <Field
        label="Trường giảng dạy"
        editable={!registerMutation.isPending}
        value={school}
        onChangeText={setSchool}
        placeholder="Ví dụ: THPT Chuyên Hoàng Lê Kha (không bắt buộc)"
      />
      {error ? <ErrorState message={error} /> : null}
      <PrimaryButton
        title="Đăng ký & nhận mã xác thực"
        loading={registerMutation.isPending}
        disabled={registerMutation.isPending || name.trim().length < 2 || !email.trim() || password.length < 6}
        onPress={() => {
          setError(null);
          registerMutation.mutate();
        }}
      />
      <Link href="/teacher-login" style={styles.link}>
        Đã có tài khoản giáo viên
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 24, fontWeight: '800', color: ACCENT, textAlign: 'center', marginVertical: 10 },
  note: { fontSize: 14.5, color: '#444', textAlign: 'center', lineHeight: 21 },
  bold: { fontWeight: '800', color: '#1c2420' },
  hintBox: {
    backgroundColor: '#eef6f2',
    borderWidth: 1,
    borderColor: '#b7dcc9',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  hintText: { fontSize: 13, color: '#1f4d3b', lineHeight: 19 },
  link: { color: ACCENT, fontWeight: '700', textAlign: 'center', paddingVertical: 8 },
});

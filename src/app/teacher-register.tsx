import { useMutation } from '@tanstack/react-query';
import { Link, router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  ACCENT,
  ErrorState,
  Field,
  PasswordField,
  PrimaryButton,
  Screen,
} from '../components/ui';
import { registerTeacher } from '../lib/api';

// Giáo viên ngoài đăng ký miễn phí; tài khoản chờ duyệt, mã OTP xác thực email.
export default function TeacherRegisterScreen() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [school, setSchool] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const mutation = useMutation({
    mutationFn: () =>
      registerTeacher({
        name: name.trim(),
        email: email.trim(),
        password,
        phone: phone.trim(),
        subject: subject.trim(),
        school: school.trim(),
      }),
    onSuccess: () => setDone(true),
    onError: (e) => setError(e instanceof Error ? e.message : 'Đăng ký thất bại. Hãy thử lại.'),
  });

  if (done) {
    return (
      <Screen keyboard>
        <Text style={styles.title}>Đã đăng ký</Text>
        <Text style={styles.note}>
          Mã xác thực đã gửi qua email. Đăng nhập bằng mã qua email để xác thực; tài khoản sẽ dùng
          được đầy đủ sau khi được duyệt.
        </Text>
        <PrimaryButton title="Đăng nhập giáo viên" onPress={() => router.replace('/teacher-login')} />
      </Screen>
    );
  }

  return (
    <Screen keyboard>
      <Text style={styles.title}>Đăng ký giáo viên</Text>
      <Field
        label="Họ tên"
        required
        editable={!mutation.isPending}
        value={name}
        onChangeText={setName}
        placeholder="Nguyễn Văn A"
      />
      <Field
        label="Email"
        required
        editable={!mutation.isPending}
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
        editable={!mutation.isPending}
        value={password}
        onChangeText={setPassword}
        placeholder="Ít nhất 6 ký tự"
        autoComplete="new-password"
      />
      <Field label="Số điện thoại (không bắt buộc)" editable={!mutation.isPending} value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Field label="Môn dạy (không bắt buộc)" editable={!mutation.isPending} value={subject} onChangeText={setSubject} placeholder="Toán" />
      <Field label="Trường (không bắt buộc)" editable={!mutation.isPending} value={school} onChangeText={setSchool} placeholder="THPT ABC" />
      {error ? <ErrorState message={error} /> : null}
      <PrimaryButton
        title="Đăng ký"
        loading={mutation.isPending}
        disabled={mutation.isPending || name.trim().length < 2 || !email.trim() || password.length < 6}
        onPress={() => {
          setError(null);
          mutation.mutate();
        }}
      />
      <Link href="/teacher-login" style={styles.link}>
        Đã có tài khoản giáo viên
      </Link>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 26, fontWeight: '800', color: ACCENT, textAlign: 'center', marginVertical: 12 },
  note: { fontSize: 15, color: '#444', textAlign: 'center' },
  link: { color: ACCENT, fontWeight: '700', textAlign: 'center', paddingVertical: 6 },
});

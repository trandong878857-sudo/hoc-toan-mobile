import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text } from 'react-native';
import {
  Card,
  EmptyState,
  PasswordField,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../../components/ui';
import { deleteTeacherAccount, setTeacherPassword } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

// Tab Hồ sơ giáo viên: thông tin, đổi mật khẩu, xóa tài khoản, đăng xuất.
export default function TeacherProfileScreen() {
  const { teacherAuth, logoutTeacher } = useAuth();
  const queryClient = useQueryClient();
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [notice, setNotice] = useState('');

  const isTeacher = teacherAuth?.kind === 'teacher';
  const teacherToken = isTeacher ? teacherAuth.token : undefined;

  const changePassword = useMutation({
    mutationFn: () => setTeacherPassword(teacherToken, password),
    onSuccess: () => {
      setPassword('');
      setConfirmPassword('');
      setNotice('Đã đổi mật khẩu.');
    },
    onError: (err) => Alert.alert('Chưa đổi được mật khẩu', errorMessage(err)),
  });

  const deleteAccount = useMutation({
    mutationFn: () => deleteTeacherAccount(teacherToken),
    onSuccess: async (res) => {
      if (res.blocked) {
        Alert.alert(
          'Chưa xóa được tài khoản',
          `Tài khoản còn ${res.courses} khóa học, ${res.libraryExams} đề thư viện và ${res.pendingOrders} đơn chờ. Hãy xử lý hết rồi thử lại.`,
        );
        return;
      }
      queryClient.clear();
      await logoutTeacher();
    },
    onError: (err) => Alert.alert('Chưa xóa được tài khoản', errorMessage(err)),
  });

  if (!teacherAuth) {
    return (
      <Screen tab keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  const teacher = teacherAuth.teacher;
  const passwordValid = password.length >= 6 && password === confirmPassword;

  return (
    <Screen tab keyboard>
      <Card>
        <Text style={styles.name}>{isTeacher ? (teacher?.name ?? 'Giáo viên') : 'Chủ sở hữu'}</Text>
        {isTeacher && teacher ? (
          <>
            <Text style={styles.muted}>{teacher.email}</Text>
            {teacher.subject ? <Text style={styles.muted}>Môn: {teacher.subject}</Text> : null}
            {teacher.school ? <Text style={styles.muted}>Trường: {teacher.school}</Text> : null}
            {teacher.phone ? <Text style={styles.muted}>SĐT: {teacher.phone}</Text> : null}
            <Text style={styles.muted}>
              Trạng thái: {teacher.status === 'approved' ? 'Đã duyệt' : teacher.status === 'pending' ? 'Chờ duyệt' : 'Tạm khóa'}
            </Text>
          </>
        ) : (
          <Text style={styles.muted}>Tài khoản quản trị toàn hệ thống.</Text>
        )}
      </Card>

      {isTeacher ? (
        <>
          <SectionTitle>Đổi mật khẩu</SectionTitle>
          <Card>
            <PasswordField
              label="Mật khẩu mới (từ 6 ký tự)"
              required
              editable={!changePassword.isPending}
              value={password}
              onChangeText={setPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
            />
            <PasswordField
              label="Nhập lại mật khẩu mới"
              required
              editable={!changePassword.isPending}
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              autoCapitalize="none"
              autoCorrect={false}
              autoComplete="new-password"
              error={confirmPassword && password !== confirmPassword ? 'Hai mật khẩu chưa khớp.' : undefined}
            />
            {notice ? <Text style={styles.notice}>{notice}</Text> : null}
            <PrimaryButton
              title="Lưu mật khẩu"
              loading={changePassword.isPending}
              disabled={!passwordValid || changePassword.isPending}
              onPress={() => changePassword.mutate()}
            />
          </Card>

          <SectionTitle>Xóa tài khoản</SectionTitle>
          <Card>
            <Text style={styles.muted}>
              Xóa hẳn tài khoản giáo viên. Nếu còn khóa học, đề thư viện hoặc đơn chờ thì hệ thống sẽ chặn.
            </Text>
            <Pressable
              disabled={deleteAccount.isPending}
              onPress={() =>
                Alert.alert('Xóa tài khoản?', 'Không khôi phục được sau khi xóa.', [
                  { text: 'Hủy', style: 'cancel' },
                  {
                    text: 'Xóa tài khoản',
                    style: 'destructive',
                    onPress: () => deleteAccount.mutate(),
                  },
                ])
              }
              style={({ pressed }) => [styles.dangerBtn, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.dangerText}>
                {deleteAccount.isPending ? 'Đang xóa…' : 'Xóa tài khoản'}
              </Text>
            </Pressable>
          </Card>
        </>
      ) : null}

      <PrimaryButton title="Đăng xuất" onPress={() => void logoutTeacher()} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 20, fontWeight: '800', color: '#1c2420' },
  muted: { fontSize: 14, color: '#5a665e' },
  notice: { fontSize: 14, color: '#0B6B4F', fontWeight: '600' },
  dangerBtn: {
    borderWidth: 1.5,
    borderColor: '#c0392b',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerText: { color: '#c0392b', fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.85 },
});

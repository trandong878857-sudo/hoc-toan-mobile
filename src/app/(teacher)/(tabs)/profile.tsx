import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  Card,
  EmptyState,
  Field,
  PasswordField,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../../components/ui';
import { deleteTeacherAccount, setTeacherPassword, updateTeacherProfile } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

// Tab Hồ sơ giáo viên: thông tin, chỉnh sửa Tỉnh/Trường, đổi mật khẩu, xóa tài khoản, đăng xuất.
export default function TeacherProfileScreen() {
  const { teacherAuth, syncTeacher, logoutTeacher } = useAuth();
  const queryClient = useQueryClient();
  const [nameInput, setNameInput] = useState(teacherAuth?.teacher?.name ?? '');
  const [provinceInput, setProvinceInput] = useState(teacherAuth?.teacher?.province ?? '');
  const [schoolInput, setSchoolInput] = useState(teacherAuth?.teacher?.school ?? '');
  const [subjectInput, setSubjectInput] = useState(teacherAuth?.teacher?.subject ?? '');
  const [phoneInput, setPhoneInput] = useState(teacherAuth?.teacher?.phone ?? '');
  const [profileNotice, setProfileNotice] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [notice, setNotice] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const isTeacher = teacherAuth?.kind === 'teacher';
  const teacherToken = isTeacher ? teacherAuth.token : undefined;

  useEffect(() => {
    const t = teacherAuth?.teacher;
    if (!t) return;
    setNameInput(t.name ?? '');
    setProvinceInput(t.province ?? '');
    setSchoolInput(t.school ?? '');
    setSubjectInput(t.subject ?? '');
    setPhoneInput(t.phone ?? '');
  }, [teacherAuth?.teacher?.id]);

  const saveProfile = useMutation({
    mutationFn: () =>
      updateTeacherProfile(teacherToken, {
        name: nameInput.trim(),
        email: teacherAuth?.teacher?.email ?? '',
        phone: phoneInput.trim(),
        subject: subjectInput.trim(),
        province: provinceInput.trim(),
        school: schoolInput.trim(),
      }),
    onSuccess: (res) => {
      if (teacherAuth?.teacher) {
        syncTeacher({
          ...teacherAuth.teacher,
          name: res.teacher.name,
          phone: res.teacher.phone,
          subject: res.teacher.subject,
          province: res.teacher.province,
          school: res.teacher.school,
        });
      }
      setProfileNotice('Đã lưu hồ sơ giáo viên.');
      Alert.alert('Đã lưu hồ sơ', 'Tỉnh và Trường sẽ tự động dàn sẵn khung tiêu đề 2 cột khi xuất Word/PDF.');
    },
    onError: (err) => Alert.alert('Chưa lưu được hồ sơ', errorMessage(err)),
  });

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
    mutationFn: () => deleteTeacherAccount(teacherToken, deletePassword),
    onSuccess: async (res) => {
      if (res.blocked) {
        Alert.alert(
          'Chưa xóa được tài khoản',
          `Tài khoản còn ${res.courses} khóa học, ${res.libraryExams} đề thư viện và ${res.pendingOrders} đơn chờ. Hãy xử lý hết rồi thử lại.`,
        );
        return;
      }
      setDeletePassword('');
      queryClient.clear();
      await logoutTeacher();
    },
    onError: (err) => setDeleteError(errorMessage(err)),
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
  const confirmDelete = () => {
    if (teacher?.hasPassword && !deletePassword) {
      setDeleteError('Hãy nhập mật khẩu hiện tại để xác nhận xóa tài khoản.');
      return;
    }
    setDeleteError(null);
    Alert.alert('Xóa tài khoản?', 'Không khôi phục được sau khi xóa.', [
      { text: 'Hủy', style: 'cancel' },
      {
        text: 'Xóa tài khoản',
        style: 'destructive',
        onPress: () => {
          if (!deleteAccount.isPending) deleteAccount.mutate();
        },
      },
    ]);
  };

  return (
    <Screen tab keyboard>
      <Card>
        <Text style={styles.name}>{isTeacher ? (teacher?.name ?? 'Giáo viên') : 'Chủ sở hữu'}</Text>
        {isTeacher && teacher ? (
          <>
            <Text style={styles.muted}>{teacher.email}</Text>
            {teacher.subject ? <Text style={styles.muted}>Môn: {teacher.subject}</Text> : null}
            {teacher.province ? <Text style={styles.muted}>Tỉnh / Sở GD&ĐT: {teacher.province}</Text> : null}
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
          <SectionTitle>Chỉnh sửa hồ sơ</SectionTitle>
          <Card>
            <View style={styles.hintBox}>
              <Text style={styles.hintText}>
                ✨ Gợi ý nên điền (không bắt buộc): Nhập Tỉnh và Trường để khi xuất đề Word/PDF hệ thống tự động dàn sẵn
                khung tiêu đề 2 cột IN HOA chuẩn đề thi của trường.
              </Text>
            </View>
            <Field
              label="Họ tên"
              required
              editable={!saveProfile.isPending}
              value={nameInput}
              onChangeText={(v) => {
                setNameInput(v);
                setProfileNotice('');
              }}
              placeholder="Nguyễn Văn A"
            />
            <Field
              label="Tỉnh / Thành phố (Sở GD&ĐT)"
              editable={!saveProfile.isPending}
              value={provinceInput}
              onChangeText={(v) => {
                setProvinceInput(v);
                setProfileNotice('');
              }}
              placeholder="Ví dụ: Tây Ninh"
            />
            <Field
              label="Trường giảng dạy"
              editable={!saveProfile.isPending}
              value={schoolInput}
              onChangeText={(v) => {
                setSchoolInput(v);
                setProfileNotice('');
              }}
              placeholder="Ví dụ: THPT Chuyên Hoàng Lê Kha"
            />
            <Field
              label="Môn dạy"
              editable={!saveProfile.isPending}
              value={subjectInput}
              onChangeText={(v) => {
                setSubjectInput(v);
                setProfileNotice('');
              }}
              placeholder="Toán"
            />
            <Field
              label="Số điện thoại"
              editable={!saveProfile.isPending}
              value={phoneInput}
              onChangeText={(v) => {
                setPhoneInput(v);
                setProfileNotice('');
              }}
              keyboardType="phone-pad"
              placeholder="09xx xxx xxx"
            />
            {profileNotice ? <Text style={styles.notice}>{profileNotice}</Text> : null}
            <PrimaryButton
              title={saveProfile.isPending ? 'Đang lưu…' : 'Lưu hồ sơ'}
              loading={saveProfile.isPending}
              disabled={saveProfile.isPending || nameInput.trim().length < 2}
              onPress={() => saveProfile.mutate()}
            />
          </Card>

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
              onPress={() => {
                setDeleteOpen((open) => !open);
                setDeleteError(null);
              }}
              style={({ pressed }) => [styles.dangerBtn, pressed && styles.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.dangerText}>Xóa tài khoản</Text>
            </Pressable>
            {deleteOpen ? (
              <>
                {teacher?.hasPassword ? (
                  <PasswordField
                    label="Mật khẩu hiện tại để xác nhận"
                    required
                    placeholder="Nhập mật khẩu đang dùng"
                    value={deletePassword}
                    onChangeText={(value) => {
                      setDeletePassword(value);
                      setDeleteError(null);
                    }}
                    editable={!deleteAccount.isPending}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="current-password"
                    textContentType="password"
                    error={deleteError ?? undefined}
                  />
                ) : deleteError ? (
                  <Text style={styles.deleteError}>{deleteError}</Text>
                ) : null}
                <Pressable
                  disabled={deleteAccount.isPending}
                  onPress={confirmDelete}
                  style={({ pressed }) => [styles.dangerBtn, pressed && styles.pressed]}
                  accessibilityRole="button"
                >
                  <Text style={styles.dangerText}>
                    {deleteAccount.isPending ? 'Đang xóa…' : 'Xóa tài khoản của tôi'}
                  </Text>
                </Pressable>
                <Pressable
                  disabled={deleteAccount.isPending}
                  onPress={() => {
                    setDeleteOpen(false);
                    setDeletePassword('');
                    setDeleteError(null);
                  }}
                  accessibilityRole="button"
                >
                  <Text style={styles.muted}>Hủy</Text>
                </Pressable>
              </>
            ) : null}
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
  hintBox: {
    backgroundColor: '#eef6f2',
    borderWidth: 1,
    borderColor: '#b7dcc9',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  hintText: { fontSize: 12.5, color: '#1f4d3b', lineHeight: 18 },
  dangerBtn: {
    borderWidth: 1.5,
    borderColor: '#c0392b',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  dangerText: { color: '#c0392b', fontSize: 15, fontWeight: '700' },
  deleteError: { color: '#c0392b', fontSize: 14 },
  pressed: { opacity: 0.85 },
});

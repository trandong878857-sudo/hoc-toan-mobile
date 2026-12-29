import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  ACCENT,
  Card,
  Chip,
  EmptyState,
  Field,
  LoadingState,
  PasswordField,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../../components/ui';
import {
  deleteStudentAccount,
  getPushSettings,
  getStudentDashboardBySession,
  getWorkspace,
  isSessionExpiredError,
  listMyClasses,
  listMyEnrollments,
  redeemActivationCode,
  setStudentLearningMode,
  setStudentPassword,
  updatePushSettings,
  type PushSettings,
  type StudentLearningMode,
} from '../../../lib/api';
import {
  StudentPlusModal,
  studentPlusBadgeInfo,
  useStudentPlusStatus,
} from '../../../components/StudentPlusModal';
import { StudentFeedbackButton } from '../../../components/StudentFeedbackButton';
import TrangNguyenAvatar from '../../../components/TrangNguyenAvatar';
import { fmtShortVnDate } from '../../../lib/precisionCatalog';
import { formatGradeLabel } from '../../../lib/formatters';
import { useAuth } from '../../../lib/auth';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

// Tab Hồ sơ: thông tin, lớp của tôi, mã kích hoạt, mật khẩu, nhắc học,
// đăng xuất và xóa tài khoản. Không giá/mua trên bản native (Apple 3.1.1).
export default function ProfileScreen({ isStack = false }: { isStack?: boolean } = {}) {
  const { token, student, logout, syncStudent } = useAuth();
  const queryClient = useQueryClient();
  const [plusOpen, setPlusOpen] = useState(false);
  const plusStatus = useStudentPlusStatus(Boolean(token));
  const plusBadge = studentPlusBadgeInfo(plusStatus.data);

  const dashboard = useQuery({
    queryKey: queryKeys.dashboard(student?.id),
    queryFn: ({ signal }) => getStudentDashboardBySession(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });
  const myClasses = useQuery({
    queryKey: queryKeys.myClasses(student?.id),
    queryFn: ({ signal }) => listMyClasses(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });
  const workspace = useQuery({
    queryKey: queryKeys.workspace(),
    queryFn: ({ signal }) => getWorkspace(signal),
    ...QUERY_PRESETS.catalog,
  });
  const enrollments = useQuery({
    queryKey: queryKeys.enrollments(student?.id),
    queryFn: ({ signal }) => listMyEnrollments(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });
  const pushSettings = useQuery({
    queryKey: queryKeys.pushSettings(student?.id),
    queryFn: ({ signal }) => getPushSettings(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const info = dashboard.data?.student ?? student;
  const classes = myClasses.data?.classes ?? [];
  // Đã vào lớp rồi thì ẩn nút "Vào lớp bằng mã". Chống nhấp nháy: khi
  // myClasses còn đang tải (chưa biết có lớp hay chưa) thì chưa hiện nút —
  // mục "Lớp của tôi" lúc đó cũng đang hiện trạng thái tải nên không lệch;
  // tránh cảnh nút hiện lên rồi biến mất với em đã có lớp.
  const hasClass = classes.length > 0 || Boolean(info?.className);
  const showJoinClass = !hasClass && !myClasses.isPending;
  const enrolledIds = new Set(enrollments.data?.courseIds ?? []);
  const redeemableCourses = (workspace.data?.courses ?? []).filter(
    (course) => course.status === 'published' && !enrolledIds.has(course.id),
  );

  const switchMode = useMutation({
    mutationFn: (mode: StudentLearningMode) =>
      setStudentLearningMode({ sessionToken: token as string, mode }),
    retry: false,
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
      Alert.alert(
        res.learningMode === 'exam_only' ? 'Chế độ Luyện đề thuần' : 'Chế độ Lộ trình đầy đủ',
        res.learningMode === 'exam_only'
          ? 'Đã gọn giao diện để em tập trung làm đề & chữa câu sai.'
          : 'Đã bật lại mục Hôm nay theo tiến độ học trên trường.',
      );
    },
    onError: (err) => Alert.alert('Chưa đổi được chế độ', errorMessage(err)),
  });

  // --- Mã kích hoạt ---
  const [redeemCourseId, setRedeemCourseId] = useState<number | null>(null);
  const [redeemCode, setRedeemCode] = useState('');
  const [redeemMessage, setRedeemMessage] = useState<string | null>(null);
  const redeem = useMutation({
    mutationFn: (courseId: number) =>
      redeemActivationCode(token as string, courseId, redeemCode.trim()),
    retry: false,
    onSuccess: (data, courseId) => {
      setRedeemMessage(`Đã mở khóa học "${data.courseTitle}".`);
      setRedeemCode('');
      void queryClient.invalidateQueries({ queryKey: queryKeys.enrollments(student?.id) });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.course(student?.id, courseId),
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
    },
    onError: (err) => setRedeemMessage(errorMessage(err)),
  });

  // --- Mật khẩu ---
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const changePassword = useMutation({
    mutationFn: () => setStudentPassword(token as string, newPassword),
    retry: false,
    onSuccess: () => {
      setPasswordMessage('Đã lưu mật khẩu mới.');
      setNewPassword('');
      setConfirmPassword('');
      if (student) syncStudent({ ...student, hasPassword: true });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
    },
    onError: (err) => setPasswordMessage(errorMessage(err)),
  });
  const onChangePassword = () => {
    if (newPassword.length < 6) {
      setPasswordMessage('Mật khẩu cần ít nhất 6 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordMessage('Hai mật khẩu chưa khớp nhau.');
      return;
    }
    setPasswordMessage(null);
    changePassword.mutate();
  };

  // --- Nhắc học ---
  const [reminderTimeOverride, setReminderTimeOverride] = useState<string | null>(null);
  const reminderTime = reminderTimeOverride ?? pushSettings.data?.reminderTime ?? '';
  const [pushMessage, setPushMessage] = useState<string | null>(null);
  const updatePush = useMutation({
    mutationFn: (patch: Partial<Omit<PushSettings, 'hasToken'>>) =>
      updatePushSettings(token as string, patch),
    retry: false,
    onSuccess: (data) => {
      setPushMessage('Đã lưu cài đặt nhắc học.');
      queryClient.setQueryData<PushSettings>(queryKeys.pushSettings(student?.id), (prev) =>
        prev ? { ...prev, ...data } : prev,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.pushSettings(student?.id) });
    },
    onError: (err) => setPushMessage(errorMessage(err)),
  });
  const onSaveReminderTime = () => {
    const value = reminderTime.trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      setPushMessage('Giờ nhắc theo dạng HH:MM, ví dụ 19:30.');
      return;
    }
    setPushMessage(null);
    updatePush.mutate({ reminderTime: value });
  };

  // --- Xóa tài khoản ---
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const deleteAccount = useMutation({
    mutationFn: () => deleteStudentAccount(token as string, deletePassword),
    retry: false,
    onSuccess: async () => {
      setDeletePassword('');
      await logout();
    },
    onError: (err) => setDeleteError(errorMessage(err)),
  });
  const confirmDelete = () => {
    if (info?.hasPassword && !deletePassword) {
      setDeleteError('Hãy nhập mật khẩu hiện tại để xác nhận xóa tài khoản.');
      return;
    }
    setDeleteError(null);
    Alert.alert(
      'Xóa tài khoản?',
      'Toàn bộ hồ sơ và bài làm của em sẽ bị xóa và không khôi phục được.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Xóa hẳn',
          style: 'destructive',
          onPress: () => {
            if (!deleteAccount.isPending) deleteAccount.mutate();
          },
        },
      ],
    );
  };

  const push = pushSettings.data;

  return (
    <Screen header={isStack} tab={!isStack} keyboard>
      {dashboard.isError ? (
        <Card>
          <Text style={styles.deleteError}>{errorMessage(dashboard.error)}</Text>
          <PrimaryButton
            title={isSessionExpiredError(dashboard.error) ? 'Đăng nhập lại' : 'Đăng xuất'}
            onPress={() => void logout()}
          />
        </Card>
      ) : null}
      <Card>
        <View style={styles.identityRow}>
          <TrangNguyenAvatar size={64} />
          <View style={styles.identityText}>
            <Text style={styles.name}>{info?.name ?? 'Học sinh'}</Text>
        {info?.className ? <Text style={styles.meta}>Lớp: {info.className}</Text> : null}
        {info?.email ? <Text style={styles.meta}>{info.email}</Text> : null}
        {dashboard.data?.student.schoolName ? (
          <Text style={styles.meta}>
            {[dashboard.data.student.schoolName, dashboard.data.student.province]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        ) : null}
        {plusBadge.kind === 'plus' ? (
          <View style={styles.plusBadge}>
            <Text style={styles.plusBadgeText}>{plusBadge.text}</Text>
          </View>
        ) : plusBadge.kind === 'upgrade' ? (
          <Pressable onPress={() => setPlusOpen(true)} style={styles.plusUpgradeBtn}>
            <Text style={styles.plusUpgradeText}>{plusBadge.text}</Text>
          </Pressable>
        ) : null}
          </View>
        </View>
      </Card>

      <Card>
        <View style={styles.commitHeaderRow}>
          <Text style={styles.itemTitle}>Lộ trình & Mốc học tập</Text>
          <Pressable
            onPress={() => router.push('/(app)/onboarding?edit=1')}
            style={styles.editCommitBtn}
          >
            <Text style={styles.editCommitText}>Chỉnh sửa</Text>
          </Pressable>
        </View>
        <Text style={styles.meta}>
          {[
            dashboard.data?.profile.grade ? `Khối ${dashboard.data.profile.grade}` : 'Chưa chọn khối',
            dashboard.data?.profile.recentMathScore !== null &&
            dashboard.data?.profile.recentMathScore !== undefined
              ? `Điểm gần nhất: ${String(dashboard.data.profile.recentMathScore).replace('.', ',')}đ`
              : null,
            dashboard.data?.profile.targetMathScore !== null &&
            dashboard.data?.profile.targetMathScore !== undefined
              ? `Mục tiêu: ${String(dashboard.data.profile.targetMathScore).replace('.', ',')}đ`
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {dashboard.data?.profile.upcomingExamDate ? (
          <Text style={styles.meta}>
            Kỳ thi tới: {dashboard.data.profile.upcomingExamKind || 'Định kỳ'} ·{' '}
            {fmtShortVnDate(dashboard.data.profile.upcomingExamDate)}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
          <Chip
            label="Luyện đề thuần"
            active={dashboard.data?.profile.learningMode === 'exam_only'}
            onPress={() => {
              if (!switchMode.isPending) switchMode.mutate('exam_only');
            }}
          />
          <Chip
            label="Lộ trình đầy đủ"
            active={dashboard.data?.profile.learningMode !== 'exam_only'}
            onPress={() => {
              if (!switchMode.isPending) switchMode.mutate('roadmap');
            }}
          />
        </View>
      </Card>
      <SectionTitle>Lớp của tôi</SectionTitle>
      {myClasses.isPending ? (
        <LoadingState />
      ) : classes.length === 0 ? (
        <EmptyState message="Em chưa vào lớp nào." />
      ) : (
        classes.map((item) => (
          <Card key={item.courseId} onPress={() => router.push(`/(app)/course/${item.courseId}`)}>
            <Text style={styles.itemTitle}>{typeof item.title === 'string' ? formatInlineTexForNativeText(item.title) : item.title}</Text>
            <Text style={styles.meta}>
              {[
                formatGradeLabel(item.grade),
                item.teacherName,
                item.status === 'approved' ? 'Đã vào lớp' : 'Chờ duyệt',
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Card>
        ))
      )}
      {showJoinClass ? (
        <PrimaryButton title="Vào lớp bằng mã" onPress={() => router.push('/(app)/join-class')} />
      ) : null}

      <SectionTitle>Nhập mã kích hoạt</SectionTitle>
      <Card>
        <Text style={styles.meta}>Chọn khóa học rồi nhập mã giáo viên đã cấp.</Text>
        {workspace.isPending ? (
          <LoadingState />
        ) : redeemableCourses.length === 0 ? (
          <Text style={styles.meta}>Không còn khóa học nào cần mở.</Text>
        ) : (
          <View style={styles.chips}>
            {redeemableCourses.map((course) => (
              <Chip
                key={course.id}
                label={course.title}
                active={redeemCourseId === course.id}
                onPress={() => {
                  setRedeemCourseId(course.id);
                  setRedeemMessage(null);
                }}
              />
            ))}
          </View>
        )}
        <Field
          label="Mã kích hoạt"
          placeholder="HT-XXXXXX-XXXXXX"
          autoCapitalize="characters"
          autoCorrect={false}
          value={redeemCode}
          onChangeText={(value) => {
            setRedeemCode(value);
            setRedeemMessage(null);
          }}
          editable={!redeem.isPending}
        />
        {redeemMessage ? <Text style={styles.message}>{redeemMessage}</Text> : null}
        <PrimaryButton
          title={redeem.isPending ? 'Đang mở…' : 'Mở khóa học'}
          loading={redeem.isPending}
          disabled={redeem.isPending || redeemCourseId === null || redeemCode.trim().length === 0}
          onPress={() => {
            if (redeemCourseId !== null) redeem.mutate(redeemCourseId);
          }}
        />
      </Card>

      <SectionTitle>{info?.hasPassword ? 'Đổi mật khẩu' : 'Đặt mật khẩu'}</SectionTitle>
      <Card>
        <PasswordField
          label="Mật khẩu mới"
          placeholder="Ít nhất 6 ký tự"
          required
          autoCapitalize="none"
          autoCorrect={false}
          value={newPassword}
          onChangeText={setNewPassword}
          editable={!changePassword.isPending}
        />
        <PasswordField
          label="Nhập lại mật khẩu mới"
          placeholder="Nhập lại để kiểm tra"
          required
          autoCapitalize="none"
          autoCorrect={false}
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          editable={!changePassword.isPending}
        />
        {passwordMessage ? <Text style={styles.message}>{passwordMessage}</Text> : null}
        <PrimaryButton
          title={changePassword.isPending ? 'Đang lưu…' : 'Lưu mật khẩu'}
          loading={changePassword.isPending}
          disabled={changePassword.isPending || newPassword.length === 0}
          onPress={onChangePassword}
        />
      </Card>

      <SectionTitle>Cài đặt nhắc học</SectionTitle>
      <Card>
        {pushSettings.isPending ? (
          <LoadingState />
        ) : pushSettings.isError || !push ? (
          <>
            <Text style={styles.meta}>{errorMessage(pushSettings.error)}</Text>
            {isSessionExpiredError(pushSettings.error) ? (
              <PrimaryButton title="Đăng nhập lại" onPress={() => void logout()} />
            ) : (
              <PrimaryButton title="Thử lại" onPress={() => void pushSettings.refetch()} />
            )}
          </>
        ) : (
          <>
            <ToggleRow
              label="Nhắc học hằng ngày"
              value={push.reminderEnabled}
              disabled={updatePush.isPending}
              onChange={(value) => updatePush.mutate({ reminderEnabled: value })}
            />
            <ToggleRow
              label="Nhắc lịch thi"
              value={push.examReminders}
              disabled={updatePush.isPending}
              onChange={(value) => updatePush.mutate({ examReminders: value })}
            />
            <ToggleRow
              label="Thông báo từ giáo viên"
              value={push.announcements}
              disabled={updatePush.isPending}
              onChange={(value) => updatePush.mutate({ announcements: value })}
            />
            {!push.hasToken ? (
              <Text style={styles.meta}>Thiết bị này chưa bật thông báo đẩy.</Text>
            ) : null}
            <Field
              label="Giờ nhắc học (HH:MM)"
              placeholder="19:30"
              keyboardType="numbers-and-punctuation"
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={5}
              value={reminderTime}
              onChangeText={setReminderTimeOverride}
              editable={!updatePush.isPending}
            />
            {pushMessage ? <Text style={styles.message}>{pushMessage}</Text> : null}
            <PrimaryButton
              title={updatePush.isPending ? 'Đang lưu…' : 'Lưu giờ nhắc'}
              loading={updatePush.isPending}
              disabled={updatePush.isPending}
              onPress={onSaveReminderTime}
            />
          </>
        )}
      </Card>

      <StudentFeedbackButton
        targetKind="app"
        defaultCategory="feature_idea"
        label="🚩 Báo lỗi / Góp ý cho ứng dụng"
        variant="card"
      />
      <PrimaryButton title="Đăng xuất" onPress={() => void logout()} />
      <Pressable
        accessibilityRole="button"
        disabled={deleteAccount.isPending}
        onPress={() => {
          setDeleteOpen((open) => !open);
          setDeleteError(null);
        }}
        style={styles.deleteButton}
      >
        <Text style={styles.deleteText}>Xóa tài khoản</Text>
      </Pressable>
      {deleteOpen ? (
        <Card>
          <Text style={styles.meta}>
            Toàn bộ hồ sơ và bài làm của em sẽ bị xóa và không khôi phục được.
          </Text>
          {info?.hasPassword ? (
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
            accessibilityRole="button"
            disabled={deleteAccount.isPending}
            onPress={confirmDelete}
            style={styles.deleteButton}
          >
            <Text style={styles.deleteText}>
              {deleteAccount.isPending ? 'Đang xóa…' : 'Xóa tài khoản của em'}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={deleteAccount.isPending}
            onPress={() => {
              setDeleteOpen(false);
              setDeletePassword('');
              setDeleteError(null);
            }}
            style={styles.deleteButton}
          >
            <Text style={styles.meta}>Hủy</Text>
          </Pressable>
        </Card>
      ) : null}
      <View style={styles.bottomPad} />
      <StudentPlusModal visible={plusOpen} onClose={() => setPlusOpen(false)} />
    </Screen>
  );
}

function ToggleRow({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <Text style={styles.toggleLabel}>{label}</Text>
      <Switch
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        trackColor={{ true: ACCENT }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  identityText: { flex: 1 },
  name: { fontSize: 20, fontWeight: '800', color: '#0B6B4F' },
  meta: { fontSize: 14, color: '#5a665e' },
  itemTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420' },
  commitHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  editCommitBtn: {
    backgroundColor: '#E3EFE9',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  editCommitText: { fontSize: 12, fontWeight: '700', color: ACCENT },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  message: { fontSize: 14, color: '#33413a' },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  toggleLabel: { flex: 1, fontSize: 15, color: '#1c2420' },
  deleteButton: { alignItems: 'center', paddingVertical: 12 },
  deleteText: { fontSize: 15, fontWeight: '700', color: '#c0392b' },
  deleteError: { fontSize: 14, color: '#c0392b' },
  bottomPad: { height: 12 },
  plusBadge: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: '#fcd34d',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  plusBadgeText: { fontSize: 12.5, fontWeight: '800', color: '#b45309' },
  plusUpgradeBtn: {
    alignSelf: 'flex-start',
    marginTop: 6,
    backgroundColor: '#e3efe9',
    borderWidth: 1,
    borderColor: ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
  },
  plusUpgradeText: { fontSize: 12.5, fontWeight: '800', color: ACCENT },
});

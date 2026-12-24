import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { useLocalSearchParams } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  ACCENT,
  Card,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../../components/ui';
import {
  announceToClass,
  ensureClassCode,
  getWorkspaceTeacher,
  inviteStudentToClass,
  listClassMembers,
  setClassAutoApprove,
  setClassMemberStatus,
  type ClassMember,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

// Chi tiết lớp: mã lớp, duyệt tự động, thành viên (chờ duyệt trước),
// mời học sinh bằng email, gửi thông báo cho cả lớp.
export default function TeacherClassScreen() {
  const { courseId: courseIdParam } = useLocalSearchParams<{ courseId: string }>();
  const courseId = Number(courseIdParam);
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeBody, setNoticeBody] = useState('');
  const [noticeResult, setNoticeResult] = useState('');

  const workspace = useQuery({
    queryKey: ['teacherWorkspace', scope],
    queryFn: ({ signal }) => getWorkspaceTeacher(teacherToken, signal),
    enabled: Boolean(teacherAuth) && Number.isFinite(courseId),
    staleTime: 30_000,
  });
  const members = useQuery({
    queryKey: ['teacherClassMembers', scope, courseId],
    queryFn: ({ signal }) => listClassMembers(creds, courseId, signal),
    enabled: Boolean(teacherAuth) && Number.isFinite(courseId),
    staleTime: 15_000,
  });

  const invalidate = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['teacherClassMembers', scope, courseId] }),
      queryClient.invalidateQueries({ queryKey: ['teacherWorkspace', scope] }),
      queryClient.invalidateQueries({ queryKey: ['teacherInsights', scope] }),
    ]);
  };
  const onError = (title: string) => (err: unknown) => Alert.alert(title, errorMessage(err));

  const ensureCode = useMutation({
    mutationFn: () => ensureClassCode(creds, courseId),
    onSuccess: async (res) => {
      await invalidate();
      Alert.alert('Mã lớp', `Mã lớp là ${res.classCode}. Học sinh nhập mã này để xin vào lớp.`);
    },
    onError: onError('Chưa tạo được mã lớp'),
  });
  const autoApprove = useMutation({
    mutationFn: (value: boolean) => setClassAutoApprove(creds, courseId, value),
    onSuccess: invalidate,
    onError: onError('Chưa đổi được duyệt tự động'),
  });
  const memberStatus = useMutation({
    mutationFn: (input: { membershipId: number; action: 'approve' | 'remove' }) =>
      setClassMemberStatus(creds, input.membershipId, input.action),
    onSuccess: invalidate,
    onError: onError('Chưa cập nhật được thành viên'),
  });
  const invite = useMutation({
    mutationFn: () =>
      inviteStudentToClass(creds, { courseId, email: inviteEmail.trim(), name: inviteName.trim() }),
    onSuccess: async (res) => {
      setInviteEmail('');
      setInviteName('');
      await invalidate();
      Alert.alert(
        'Đã mời học sinh',
        res.delivery === 'queued' ? 'Email mời đã được gửi.' : 'Đã thêm vào lớp, email mời chưa gửi được.',
      );
    },
    onError: onError('Chưa mời được học sinh'),
  });
  const announce = useMutation({
    mutationFn: () =>
      announceToClass(creds, { courseId, title: noticeTitle.trim(), body: noticeBody.trim() }),
    onSuccess: (res) => {
      setNoticeTitle('');
      setNoticeBody('');
      setNoticeResult(
        res.fcmConfigured
          ? `Đã gửi thông báo tới ${res.sent}/${res.recipients} học sinh.`
          : `Đã ghi thông báo cho ${res.recipients} học sinh (chưa cấu hình đẩy thông báo).`,
      );
    },
    onError: onError('Chưa gửi được thông báo'),
  });

  const course = workspace.data?.courses.find((c) => c.id === courseId);
  const sortedMembers = useMemo(() => {
    const all = members.data?.members ?? [];
    return [...all].sort((a, b) => Number(a.status === 'approved') - Number(b.status === 'approved'));
  }, [members.data]);
  const pendingCount = sortedMembers.filter((m) => m.status === 'pending').length;

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }
  if (!Number.isFinite(courseId)) {
    return (
      <Screen header keyboard>
        <EmptyState message="Lớp không hợp lệ." />
      </Screen>
    );
  }

  const confirmMember = (member: ClassMember, action: 'approve' | 'remove') => {
    const isApprove = action === 'approve';
    Alert.alert(
      isApprove ? 'Duyệt vào lớp?' : 'Xóa khỏi lớp?',
      isApprove ? `Duyệt ${member.name} vào lớp này?` : `Xóa ${member.name} khỏi lớp này?`,
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: isApprove ? 'Duyệt' : 'Xóa',
          style: isApprove ? 'default' : 'destructive',
          onPress: () => memberStatus.mutate({ membershipId: member.membershipId, action }),
        },
      ],
    );
  };

  return (
    <Screen header keyboard>
      {workspace.isPending ? (
        <LoadingState />
      ) : workspace.isError ? (
        <ErrorState message={errorMessage(workspace.error)} onRetry={() => void workspace.refetch()} />
      ) : !course ? (
        <EmptyState message="Không thấy lớp này." />
      ) : (
        <Card>
          <Text style={styles.title}>{typeof course.title === 'string' ? formatInlineTexForNativeText(course.title) : course.title}</Text>
          <Text style={styles.muted}>Khối {course.grade}</Text>
          {course.classCode ? (
            <Text style={styles.code}>Mã lớp: {course.classCode}</Text>
          ) : (
            <PrimaryButton
              title={ensureCode.isPending ? 'Đang tạo mã…' : 'Tạo mã lớp'}
              disabled={ensureCode.isPending}
              onPress={() => ensureCode.mutate()}
            />
          )}
          <View style={styles.rowBetween}>
            <Text style={styles.rowLabel}>Duyệt tự động khi học sinh xin vào</Text>
            <Switch
              value={course.autoApprove}
              disabled={autoApprove.isPending}
              onValueChange={(value) => autoApprove.mutate(value)}
              trackColor={{ true: ACCENT }}
            />
          </View>
        </Card>
      )}

      <SectionTitle>
        Thành viên ({sortedMembers.length}){pendingCount > 0 ? ` · ${pendingCount} chờ duyệt` : ''}
      </SectionTitle>
      {members.isPending ? (
        <LoadingState />
      ) : members.isError ? (
        <ErrorState message={errorMessage(members.error)} onRetry={() => void members.refetch()} />
      ) : sortedMembers.length === 0 ? (
        <EmptyState message="Chưa có học sinh nào trong lớp." />
      ) : (
        sortedMembers.map((member) => (
          <Card key={member.membershipId}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{member.name}</Text>
              {member.status === 'pending' ? <Text style={styles.pendingBadge}>Chờ duyệt</Text> : null}
            </View>
            <Text style={styles.muted}>
              {member.className || 'Chưa ghi lớp'}
              {member.email ? ` · ${member.email}` : ''}
            </Text>
            <View style={styles.btnRow}>
              {member.status === 'pending' ? (
                <SmallButton
                  label="Duyệt"
                  disabled={memberStatus.isPending}
                  onPress={() => confirmMember(member, 'approve')}
                />
              ) : null}
              <SmallButton
                label="Xóa khỏi lớp"
                danger
                disabled={memberStatus.isPending}
                onPress={() => confirmMember(member, 'remove')}
              />
            </View>
          </Card>
        ))
      )}

      <SectionTitle>Mời học sinh</SectionTitle>
      <Card>
        <Field label="Họ tên học sinh" value={inviteName} onChangeText={setInviteName} />
        <Field
          label="Email học sinh"
          value={inviteEmail}
          onChangeText={setInviteEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <PrimaryButton
          title={invite.isPending ? 'Đang mời…' : 'Gửi lời mời'}
          disabled={!inviteName.trim() || !inviteEmail.trim() || invite.isPending}
          onPress={() => invite.mutate()}
        />
      </Card>

      <SectionTitle>Thông báo cho cả lớp</SectionTitle>
      <Card>
        <Field label="Tiêu đề" value={noticeTitle} onChangeText={setNoticeTitle} />
        <Field label="Nội dung" value={noticeBody} onChangeText={setNoticeBody} multiline />
        {noticeResult ? <Text style={styles.notice}>{noticeResult}</Text> : null}
        <PrimaryButton
          title={announce.isPending ? 'Đang gửi…' : 'Gửi thông báo'}
          disabled={!noticeTitle.trim() || !noticeBody.trim() || announce.isPending}
          onPress={() => announce.mutate()}
        />
      </Card>
    </Screen>
  );
}

function SmallButton({
  label,
  onPress,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.smallBtn,
        danger && styles.smallBtnDanger,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={[styles.smallBtnText, danger && styles.smallBtnTextDanger]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '800', color: '#1c2420' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420', flex: 1 },
  muted: { fontSize: 14, color: '#5a665e' },
  code: { fontSize: 18, fontWeight: '800', color: ACCENT },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLabel: { flex: 1, fontSize: 15, color: '#1c2420' },
  pendingBadge: {
    backgroundColor: '#fff4e0',
    color: '#9a6a00',
    fontSize: 12,
    fontWeight: '800',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  smallBtn: {
    borderWidth: 1.5,
    borderColor: ACCENT,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  smallBtnDanger: { borderColor: '#c0392b' },
  smallBtnText: { color: ACCENT, fontSize: 14, fontWeight: '700' },
  smallBtnTextDanger: { color: '#c0392b' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.85 },
  notice: { fontSize: 14, color: ACCENT, fontWeight: '600' },
});

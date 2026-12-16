import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ACCENT,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../components/ui';
import {
  adminGrantShuffleCredits,
  getShuffleAdminOverview,
  listTeachers,
  setTeacherStatus,
  type TeacherAdminItem,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';

type StatusFilter = 'pending' | 'approved' | 'suspended' | '';
type TeacherAction = 'approve' | 'reject' | 'suspend' | 'reopen';

const STATUS_LABELS: Record<string, string> = {
  pending: 'Chờ duyệt',
  approved: 'Đã duyệt',
  suspended: 'Tạm khóa',
};

// Quản trị giáo viên (chỉ chủ sở hữu): duyệt / từ chối / tạm khóa / mở lại + ví lượt trộn đề.
export default function TeacherAdminScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const isOwner = teacherAuth?.kind === 'owner';

  const [filter, setFilter] = useState<StatusFilter>('pending');
  const [rejectReason, setRejectReason] = useState('');

  const teachers = useQuery({
    queryKey: ['teacherAdminList', filter],
    queryFn: ({ signal }) => listTeachers(filter || undefined, signal),
    enabled: isOwner,
    staleTime: 15_000,
  });

  const shuffleAdmin = useQuery({
    queryKey: ['shuffleAdminOverview', 'teachers'],
    queryFn: ({ signal }) => getShuffleAdminOverview(creds, signal),
    enabled: isOwner,
    staleTime: 15_000,
  });

  const walletByTeacherId = useMemo(() => {
    const map = new Map<number, { credits: number; totalPurchased: number }>();
    for (const item of shuffleAdmin.data?.teachers ?? []) {
      map.set(item.id, { credits: item.credits, totalPurchased: item.totalPurchased });
    }
    return map;
  }, [shuffleAdmin.data]);

  const setStatus = useMutation({
    mutationFn: (input: { teacherId: number; action: TeacherAction; reason?: string }) =>
      setTeacherStatus(input),
    onSuccess: async () => {
      setRejectReason('');
      await queryClient.invalidateQueries({ queryKey: ['teacherAdminList'] });
    },
    onError: (err) => Alert.alert('Chưa cập nhật được giáo viên', errorMessage(err)),
  });

  const grantCredits = useMutation({
    mutationFn: (input: { teacherId: number; email: string; delta: number }) =>
      adminGrantShuffleCredits(creds, input),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['shuffleAdminOverview'] });
      Alert.alert('Đã cộng lượt trộn đề', `${res.email} hiện có ${res.credits} lượt.`);
    },
    onError: (err) => Alert.alert('Không cộng được lượt', errorMessage(err)),
  });

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }
  if (!isOwner) {
    return (
      <Screen header keyboard>
        <EmptyState message="Mục này chỉ dành cho chủ sở hữu." />
      </Screen>
    );
  }

  const confirmAction = (teacher: TeacherAdminItem, action: TeacherAction, label: string) => {
    Alert.alert(`${label}?`, `${label} tài khoản của ${teacher.name} (${teacher.email})?`, [
      { text: 'Hủy', style: 'cancel' },
      {
        text: label,
        style: action === 'reject' || action === 'suspend' ? 'destructive' : 'default',
        onPress: () =>
          setStatus.mutate({
            teacherId: teacher.id,
            action,
            reason: action === 'reject' ? rejectReason.trim() || undefined : undefined,
          }),
      },
    ]);
  };

  const list = teachers.data?.teachers ?? [];

  return (
    <Screen
      header
      keyboard
      refreshing={teachers.isRefetching || shuffleAdmin.isRefetching}
      onRefresh={() => {
        void teachers.refetch();
        void shuffleAdmin.refetch();
      }}
    >
      <View style={styles.chipRow}>
        <Chip label="Chờ duyệt" active={filter === 'pending'} onPress={() => setFilter('pending')} />
        <Chip label="Đã duyệt" active={filter === 'approved'} onPress={() => setFilter('approved')} />
        <Chip label="Tạm khóa" active={filter === 'suspended'} onPress={() => setFilter('suspended')} />
        <Chip label="Tất cả" active={filter === ''} onPress={() => setFilter('')} />
      </View>

      <SectionTitle>Giáo viên ({list.length})</SectionTitle>
      {teachers.isPending ? (
        <LoadingState />
      ) : teachers.isError ? (
        <ErrorState message={errorMessage(teachers.error)} onRetry={() => void teachers.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState message="Không có giáo viên nào ở trạng thái này." />
      ) : (
        list.map((teacher) => {
          const wallet = walletByTeacherId.get(teacher.id);
          return (
            <Card key={teacher.id}>
              <View style={styles.rowBetween}>
                <Text style={styles.cardTitle}>{teacher.name}</Text>
                <Text style={styles.statusBadge}>{STATUS_LABELS[teacher.status] ?? teacher.status}</Text>
              </View>
              <Text style={styles.muted}>{teacher.email}</Text>
              <Text style={styles.muted}>
                {[teacher.subject, teacher.school, teacher.phone].filter(Boolean).join(' · ') || 'Chưa ghi thêm thông tin'}
              </Text>
              <Text style={styles.muted}>
                {teacher.classCount} lớp · {teacher.studentCount} học sinh · 🎟 {wallet?.credits ?? 0} lượt trộn (đã nạp {wallet?.totalPurchased ?? 0})
              </Text>
              {teacher.rejectReason ? <Text style={styles.muted}>Lý do: {teacher.rejectReason}</Text> : null}
              <View style={styles.btnRow}>
                {teacher.status === 'pending' ? (
                  <>
                    <SmallButton
                      label="Duyệt"
                      disabled={setStatus.isPending}
                      onPress={() => confirmAction(teacher, 'approve', 'Duyệt')}
                    />
                    <SmallButton
                      label="Từ chối"
                      danger
                      disabled={setStatus.isPending}
                      onPress={() => confirmAction(teacher, 'reject', 'Từ chối')}
                    />
                  </>
                ) : null}
                {teacher.status === 'approved' ? (
                  <SmallButton
                    label="Tạm khóa"
                    danger
                    disabled={setStatus.isPending}
                    onPress={() => confirmAction(teacher, 'suspend', 'Tạm khóa')}
                  />
                ) : null}
                {teacher.status === 'suspended' ? (
                  <SmallButton
                    label="Mở lại"
                    disabled={setStatus.isPending}
                    onPress={() => confirmAction(teacher, 'reopen', 'Mở lại')}
                  />
                ) : null}
                <SmallButton
                  label="+10 lượt trộn"
                  disabled={grantCredits.isPending}
                  onPress={() =>
                    Alert.alert('Cộng +10 lượt trộn đề?', `Cộng thêm 10 lượt trộn cho ${teacher.name} (${teacher.email})?`, [
                      { text: 'Hủy', style: 'cancel' },
                      {
                        text: 'Cộng +10 lượt',
                        onPress: () => grantCredits.mutate({ teacherId: teacher.id, email: teacher.email, delta: 10 }),
                      },
                    ])
                  }
                />
              </View>
            </Card>
          );
        })
      )}

      <Card>
        <Field
          label="Lý do từ chối (ghi trước khi bấm Từ chối, không bắt buộc)"
          value={rejectReason}
          onChangeText={setRejectReason}
          multiline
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
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420', flex: 1 },
  muted: { fontSize: 14, color: '#5a665e' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusBadge: {
    backgroundColor: '#e6f4ea',
    color: ACCENT,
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
});

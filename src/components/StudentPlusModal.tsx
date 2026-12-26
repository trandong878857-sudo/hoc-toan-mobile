import { useQuery } from '@tanstack/react-query';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  getStudentPlusStatus,
  MOBILE_COMMERCE_NOTICE,
  MOBILE_HIDE_COMMERCE,
  type StudentPlusStatus,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { ACCENT, PrimaryButton } from './ui';

export function useStudentPlusStatus(enabled = true) {
  const { token, student } = useAuth();
  return useQuery({
    queryKey: ['studentPlusStatus', student?.id ?? 'guest', token ?? ''],
    queryFn: ({ signal }) => getStudentPlusStatus({ sessionToken: token ?? undefined }, signal),
    enabled: enabled && Boolean(token),
    staleTime: 20_000,
    retry: false,
  });
}

export function studentPlusBadgeInfo(status: StudentPlusStatus | undefined): {
  kind: 'plus' | 'upgrade' | 'hidden';
  text: string;
} {
  if (!status || !status.billingEnabled) return { kind: 'hidden', text: '' };
  if (status.isPlus) {
    if (status.source === 'enrolled_class') return { kind: 'plus', text: '✨ Quyền Lớp học' };
    if (status.expiresAt && status.expiresAt > Date.now()) {
      const daysLeft = Math.max(1, Math.ceil((status.expiresAt - Date.now()) / 86_400_000));
      return { kind: 'plus', text: `✨ Đã mở khóa · còn ${daysLeft} ngày` };
    }
    return { kind: 'plus', text: '✨ Đã đồng bộ quyền học' };
  }
  if (MOBILE_HIDE_COMMERCE) {
    return { kind: 'hidden', text: '' };
  }
  return { kind: 'upgrade', text: '⚡ Quyền lợi học tập' };
}

export function StudentPlusModal({
  visible,
  reason,
  onClose,
}: {
  visible: boolean;
  reason?: string;
  onClose: () => void;
  onUpgraded?: () => void;
}) {
  const statusQuery = useStudentPlusStatus(visible);
  const status = statusQuery.data;

  if (!visible) return null;

  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>Quyền lợi học tập trên ứng dụng</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Đóng">
              <Text style={styles.closeText}>Đóng</Text>
            </Pressable>
          </View>

          {reason ? <Text style={styles.reasonText}>{reason}</Text> : null}

          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>
              {status?.isPlus
                ? '✓ Tài khoản của em đã được đồng bộ đầy đủ quyền học tập'
                : 'Tài khoản đang ở chế độ luyện tập tiêu chuẩn'}
            </Text>
            <Text style={styles.noticeBody}>
              {MOBILE_HIDE_COMMERCE
                ? `${MOBILE_COMMERCE_NOTICE} Nếu em học trong lớp của thầy/cô, hãy đăng nhập đúng Email đã được cấp quyền hoặc nhập Mã lớp / Mã học nội bộ tại mục Lớp học để đồng bộ học liệu.`
                : 'Đăng nhập đúng tài khoản trường/lớp để đồng bộ quyền học tập của em.'}
            </Text>
          </View>

          <PrimaryButton title="Đã hiểu · Quay lại học" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 18,
  },
  card: {
    backgroundColor: '#ffffff',
    borderRadius: 18,
    padding: 18,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1c2420',
  },
  closeText: {
    fontSize: 14,
    fontWeight: '700',
    color: ACCENT,
  },
  reasonText: {
    fontSize: 13.5,
    color: '#374151',
    lineHeight: 19,
  },
  noticeBox: {
    backgroundColor: '#f4f8f5',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d5e4da',
    padding: 13,
    gap: 6,
  },
  noticeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: ACCENT,
  },
  noticeBody: {
    fontSize: 13,
    color: '#4b5563',
    lineHeight: 19,
  },
});

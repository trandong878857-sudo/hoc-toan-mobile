// Nút chính dùng chung hai nền tảng (Button mặc định của RN hiển thị khác
// nhau giữa iOS và Android). Tông xanh lá theo giao diện web.
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';

export const ACCENT = '#0B6B4F';

type Props = {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  // Đang chờ xử lý (gửi form, đăng nhập...): hiện spinner trắng cạnh chữ
  // (giữ nguyên chữ để người dùng biết đang chờ việc gì) và khóa nút để
  // tránh bấm trùng.
  loading?: boolean;
};

export function PrimaryButton({ title, onPress, disabled, loading }: Props) {
  const isDisabled = Boolean(disabled || loading);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: Boolean(loading) }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        // Đang loading chỉ mờ nhẹ để spinner + chữ vẫn rõ; mờ hẳn là
        // trạng thái không bấm được vì chưa đủ điều kiện (disabled).
        loading ? styles.loading : disabled && styles.disabled,
        pressed && !isDisabled && styles.pressed,
      ]}
    >
      {loading ? <ActivityIndicator color="#fff" size="small" /> : null}
      <Text style={styles.text}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    backgroundColor: ACCENT,
    borderRadius: 10,
    paddingVertical: 13,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  disabled: { opacity: 0.45 },
  loading: { opacity: 0.85 },
  pressed: { opacity: 0.85 },
  text: { color: '#fff', fontSize: 16, fontWeight: '700' },
});

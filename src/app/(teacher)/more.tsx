import { MOBILE_HIDE_COMMERCE } from '../../lib/api';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { EmptyState, Screen } from '../../components/ui';
import { useAuth } from '../../lib/auth';

// Màn Thêm: lối vào các mục quản trị không nằm trên tab chính.
export default function TeacherMoreScreen() {
  const { teacherAuth } = useAuth();
  if (!teacherAuth) {
    return (
      <Screen header>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }
  const isOwner = teacherAuth.kind === 'owner';
  const links: { label: string; hint: string; path: string }[] = [
    { label: 'Trộn đề Word & LaTeX', hint: 'Trộn .docx & .tex, giữ công thức', path: '/(teacher)/shuffle' },
    { label: 'Điểm số & Quá trình học', hint: 'Hàng ngang & Ô lưới, tiến độ từng em', path: '/(teacher)/scores' },
    { label: 'Ngân hàng câu hỏi', hint: 'Tìm, sửa, thêm câu hỏi', path: '/(teacher)/bank' },
    { label: 'Ma trận đề', hint: 'Danh sách gọn, chi tiết & sinh đề', path: '/(teacher)/matrices' },
    { label: 'Thư viện Video Toán', hint: 'Bài giảng SGK · Casio · Chữa đề', path: '/(teacher)/videos' },
    ...(isOwner
      ? [
          ...(!MOBILE_HIDE_COMMERCE
            ? [
                { label: 'Đơn hàng', hint: 'Đối soát đơn đăng ký', path: '/(teacher)/orders' },
                { label: 'Cấu hình thanh toán', hint: 'Thông tin chuyển khoản', path: '/(teacher)/payment' },
              ]
            : []),
          { label: 'Gợi ý luyện', hint: 'Đề luyện theo chỗ yếu của học sinh', path: '/(teacher)/suggestions' },
          { label: 'Quản trị giáo viên', hint: 'Duyệt, tạm khóa tài khoản giáo viên', path: '/(teacher)/teachers' },
        ]
      : []),
  ];
  return (
    <Screen header>
      {links.map((link) => (
        <Pressable
          key={link.path}
          onPress={() => router.push(link.path as never)}
          style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
          accessibilityRole="button"
        >
          <Text style={styles.linkLabel}>{link.label}</Text>
          <Text style={styles.hint}>{link.hint}</Text>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#dfe5df',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  pressed: { opacity: 0.85 },
  linkLabel: { fontSize: 16, fontWeight: '700', color: '#1c2420' },
  hint: { flex: 1, fontSize: 13, color: '#5a665e', textAlign: 'right' },
  chevron: { fontSize: 20, color: '#9aa39c' },
});

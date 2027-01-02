import { themeTokensV605 } from "../../lib/themeTokensV605";
import { Stack } from 'expo-router'; import { ACCENT } from '../../components/PrimaryButton'; import { MOBILE_HIDE_COMMERCE } from '../../lib/api'; export default function TeacherGroupLayout() { return (<Stack
      screenOptions={{ headerTintColor: ACCENT, headerStyle: { backgroundColor: themeTokensV605.bgSurface }, headerTitleStyle: { fontWeight: '700' },
        orientation: 'portrait_up', }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="shuffle" options={{ title: 'Trộn đề Word & LaTeX' }} />
      <Stack.Screen name="class/[courseId]" options={{ title: 'Lớp học' }} />
      <Stack.Screen name="student/[id]" options={{ title: 'Học sinh' }} />
      <Stack.Screen name="course/[id]" options={{ title: 'Khóa học' }} />
      <Stack.Screen name="exam/[id]" options={{ title: 'Đề' }} />
      <Stack.Screen name="library/[id]" options={{ title: 'Đề thư viện' }} />
      <Stack.Screen name="link/[linkId]" options={{ title: 'Kết quả link thi' }} />
      <Stack.Screen name="bank/[id]" options={{ title: 'Câu hỏi' }} />
      <Stack.Screen name="more" options={{ title: 'Thêm' }} />
      <Stack.Screen name="bank" options={{ title: 'Ngân hàng câu hỏi' }} />
      <Stack.Screen name="matrices" options={{ title: 'Ma trận đề' }} />
      <Stack.Screen name="videos" options={{ title: 'Thư viện Video Toán', orientation: 'all' }} />
      <Stack.Screen name="scores" options={{ title: 'Điểm số & Quá trình học' }} />
      <Stack.Screen name="orders" options={{ title: MOBILE_HIDE_COMMERCE ? 'Hồ sơ ghi danh' : 'Đơn hàng & Thu phí' }} />
      <Stack.Screen name="suggestions" options={{ title: 'Gợi ý luyện' }} />
      <Stack.Screen name="teachers" options={{ title: 'Quản trị giáo viên' }} />
      <Stack.Screen name="payment" options={{ title: MOBILE_HIDE_COMMERCE ? 'Đồng bộ tài khoản' : 'Ngân hàng & Thu phí' }} />
    </Stack>); }

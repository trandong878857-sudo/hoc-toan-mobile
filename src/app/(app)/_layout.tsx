import Ionicons from '@expo/vector-icons/Ionicons';
import { Stack, router } from 'expo-router';
import { Pressable } from 'react-native';
import { ACCENT } from '../../components/PrimaryButton';

// Nhóm màn hình sau khi đăng nhập học sinh: (tabs) chính, chi tiết tại đây.
// Ngăn kéo Máy tính Casio ảo được gắn ở root (_layout.tsx) để dùng xuyên suốt cả khách làm thử, học sinh và giáo viên.
export default function AppGroupLayout() {
  return (
    <Stack
      screenOptions={{
        headerTintColor: ACCENT,
        headerStyle: { backgroundColor: '#F4F5F3' },
        headerTitleStyle: { fontWeight: '700' },
        orientation: 'portrait_up',
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="student-account"
        options={{
          headerShown: true,
          title: 'Hồ sơ & Cài đặt',
          headerLeft: () => (
            <Pressable
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/(app)/(tabs)/courses');
                }
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel="Quay lại"
              style={{ marginRight: 12, padding: 4 }}
            >
              <Ionicons name="arrow-back" size={22} color={ACCENT} />
            </Pressable>
          ),
        }}
      />
      <Stack.Screen name="exam/[id]" options={{ title: 'Chi tiết đề' }} />
      <Stack.Screen name="exam/take/[token]" options={{ title: 'Làm bài', headerBackVisible: false }} />
      <Stack.Screen name="digital-sat/[examId]" options={{ title: 'Phòng thi Digital SAT', headerShown: false }} />
      <Stack.Screen name="course/[id]" options={{ title: 'Khóa học' }} />
      <Stack.Screen name="course/study/[courseId]" options={{ title: 'Phòng học 4 bước', headerShown: false, orientation: 'all' }} />
      <Stack.Screen name="lesson/[id]" options={{ title: 'Bài học', orientation: 'all' }} />
      <Stack.Screen name="video/[id]" options={{ title: 'Video', orientation: 'all' }} />
      <Stack.Screen name="onboarding" options={{ title: 'Hồ sơ học tập', headerBackVisible: false }} />
      <Stack.Screen name="join-class" options={{ title: 'Vào lớp' }} />
      <Stack.Screen name="quick-ask" options={{ title: 'Hỏi liền Gia sư AI' }} />
    </Stack>
  );
}

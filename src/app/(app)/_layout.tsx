import { Stack } from 'expo-router';
import { View } from 'react-native';
import { CasioBottomSheet } from '../../components/CasioBottomSheet';
import { ACCENT } from '../../components/PrimaryButton';

// Nhóm màn hình sau khi đăng nhập học sinh: (tabs) chính, chi tiết tại đây.
// Ngăn kéo Máy tính Casio ảo đặt ở đây để chia màn hình và giữ nguyên trạng thái Ans/A-F/Table xuyên suốt phiên.
export default function AppGroupLayout() {
  return (
    <View style={{ flex: 1 }}>
      <Stack
        screenOptions={{
          headerTintColor: ACCENT,
          headerStyle: { backgroundColor: '#F4F5F3' },
          headerTitleStyle: { fontWeight: '700' },
          orientation: 'portrait_up',
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="exam/[id]" options={{ title: 'Chi tiết đề' }} />
        <Stack.Screen name="exam/take/[token]" options={{ title: 'Làm bài', headerBackVisible: false }} />
        <Stack.Screen name="course/[id]" options={{ title: 'Khóa học' }} />
        <Stack.Screen name="lesson/[id]" options={{ title: 'Bài học', orientation: 'all' }} />
        <Stack.Screen name="video/[id]" options={{ title: 'Video', orientation: 'all' }} />
        <Stack.Screen name="onboarding" options={{ title: 'Hồ sơ học tập', headerBackVisible: false }} />
        <Stack.Screen name="join-class" options={{ title: 'Vào lớp' }} />
      </Stack>
      <CasioBottomSheet />
    </View>
  );
}

import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { ACCENT } from '../../../components/PrimaryButton';
import { useAuth } from '../../../lib/auth';

// Tab giáo viên trên di động: gộp từ nav web (Khóa học, Đề, Lớp học, Video,
// Ngân hàng) thành 5 tab, phần còn lại ở màn Hồ sơ/Thêm.
export default function TeacherTabsLayout() {
  const { teacherAuth } = useAuth();
  const isOwner = teacherAuth?.kind === 'owner';
  const icon = (name: string, outline: string) => {
    function TabIcon({ color, size, focused }: { color: unknown; size: number; focused: boolean }) {
      return (
        <Ionicons
          name={(focused ? name : outline) as never}
          color={typeof color === 'string' ? color : ACCENT}
          size={size}
        />
      );
    }
    return TabIcon;
  };
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: ACCENT,
        tabBarInactiveTintColor: '#666',
        headerStyle: { backgroundColor: '#F4F5F3' },
        headerTitleStyle: { color: ACCENT, fontWeight: '800' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Tổng quan', tabBarIcon: icon('home', 'home-outline') }} />
      <Tabs.Screen name="classes" options={{ title: 'Lớp học', href: isOwner ? undefined : null, tabBarIcon: icon('people', 'people-outline') }} />
      <Tabs.Screen name="exams" options={{ title: 'Đề', tabBarIcon: icon('document-text', 'document-text-outline') }} />
      <Tabs.Screen name="bank" options={{ title: 'Ngân hàng', href: isOwner ? null : undefined, tabBarIcon: icon('library', 'library-outline') }} />
      <Tabs.Screen name="courses" options={{ title: 'Khóa học', href: isOwner ? undefined : null, tabBarIcon: icon('book', 'book-outline') }} />
      <Tabs.Screen name="profile" options={{ title: 'Hồ sơ', tabBarIcon: icon('person-circle', 'person-circle-outline') }} />
    </Tabs>
  );
}

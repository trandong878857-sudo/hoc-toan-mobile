import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { ACCENT } from '../../../components/PrimaryButton';

// 5 tab chính của cổng học sinh theo kế hoạch GĐ 1.
export default function StudentTabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: ACCENT,
        tabBarInactiveTintColor: '#666',
        headerStyle: { backgroundColor: '#F4F5F3' },
        headerTitleStyle: { color: ACCENT, fontWeight: '800' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Tổng quan',
          tabBarLabel: 'Tổng quan',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'home' : 'home-outline'} color={typeof color === 'string' ? color : ACCENT} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: 'Thư viện đề',
          tabBarLabel: 'Thư viện',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'document-text' : 'document-text-outline'}
              color={typeof color === 'string' ? color : ACCENT}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="courses"
        options={{
          title: 'Khóa học',
          tabBarLabel: 'Khóa học',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons name={focused ? 'book' : 'book-outline'} color={typeof color === 'string' ? color : ACCENT} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="videos"
        options={{
          title: 'Kho video',
          tabBarLabel: 'Video',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'play-circle' : 'play-circle-outline'}
              color={typeof color === 'string' ? color : ACCENT}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Hồ sơ',
          tabBarLabel: 'Hồ sơ',
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? 'person-circle' : 'person-circle-outline'}
              color={typeof color === 'string' ? color : ACCENT}
              size={size}
            />
          ),
        }}
      />
    </Tabs>
  );
}

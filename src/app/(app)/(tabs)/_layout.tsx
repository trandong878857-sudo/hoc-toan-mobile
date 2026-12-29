import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { Tabs, router } from 'expo-router';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import TrangNguyenAvatar from '../../../components/TrangNguyenAvatar';
import { ACCENT } from '../../../components/ui';
import { getStudentDashboardBySession } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

function ProfileAvatarButton() {
  return (
    <Pressable
      onPress={() => router.push('/(app)/profile')}
      hitSlop={10}
      accessibilityRole="button"
      accessibilityLabel="Hồ sơ và Cài đặt"
      style={styles.avatarBtn}
    >
      <View style={styles.avatarRing}>
        <TrangNguyenAvatar size={30} />
      </View>
    </Pressable>
  );
}

// 5 TAB ĐÁY cho Học sinh: "Hôm nay" · "Hỏi liền" · "Video" · "Trên lớp" · "Ôn tập".
// Hồ sơ & Cài đặt/Plus/Nhắc học nằm ở nút Avatar tròn góc phải header.
export default function TabsLayout() {
  const { token, student } = useAuth();
  const insets = useSafeAreaInsets();
  const bottomPad = Platform.OS === 'android' ? Math.max(insets.bottom, 10) : insets.bottom;
  const dashboard = useQuery({
    queryKey: queryKeys.dashboard(student?.id),
    queryFn: ({ signal }) => getStudentDashboardBySession(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });
  const ent = dashboard.data?.profile.entitlements;
  const showToday = ent?.showTodayTab !== false;
  const showAsk = ent?.showAskTab !== false;
  const showVideo = ent?.showVideoTab !== false;
  const showClass = ent?.showClassTab !== false;

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: ACCENT,
        tabBarInactiveTintColor: '#5F6C65',
        tabBarAllowFontScaling: false,
        tabBarStyle: {
          backgroundColor: '#FFFFFF',
          borderTopColor: '#E1E6E3',
          height: 58 + bottomPad,
          paddingBottom: bottomPad,
          paddingTop: 4,
        },
        tabBarLabelStyle: {
          fontSize: 10.5,
          fontWeight: '700',
          marginBottom: 1,
        },
        tabBarItemStyle: {
          paddingHorizontal: 0,
        },
        headerStyle: { backgroundColor: '#F4F5F3' },
        headerTitleStyle: { fontWeight: '800', color: '#141917' },
        headerRight: () => <ProfileAvatarButton />,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          href: showToday ? undefined : null,
          title: 'Hôm nay',
          tabBarLabel: 'Hôm nay',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'sunny' : 'sunny-outline'}
              size={22}
              color={typeof color === 'string' ? color : ACCENT}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="ask"
        options={{
          href: showAsk ? undefined : null,
          title: 'Hỏi liền',
          tabBarLabel: 'Hỏi liền',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'chatbubble-ellipses' : 'chatbubble-ellipses-outline'}
              size={22}
              color={typeof color === 'string' ? color : ACCENT}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="videos"
        options={{
          href: showVideo ? undefined : null,
          title: 'Video',
          tabBarLabel: 'Video',
          headerShown: false,
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'play-circle' : 'play-circle-outline'}
              size={22}
              color={typeof color === 'string' ? color : ACCENT}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="courses"
        options={{
          href: showClass ? undefined : null,
          title: 'Trên lớp',
          tabBarLabel: 'Trên lớp',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'school' : 'school-outline'}
              size={22}
              color={typeof color === 'string' ? color : ACCENT}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="library"
        options={{
          title: showToday ? 'Ôn tập' : 'Bộ đề & Ôn tập',
          tabBarLabel: 'Ôn tập',
          tabBarIcon: ({ color, focused }) => (
            <Ionicons
              name={focused ? 'book' : 'book-outline'}
              size={22}
              color={typeof color === 'string' ? color : ACCENT}
            />
          ),
        }}
      />

      {/* Giữ route Hồ sơ hợp lệ khi mở từ Avatar, không chiếm chỗ thanh tab đáy */}
      <Tabs.Screen
        name="profile"
        options={{
          href: null,
          title: 'Hồ sơ & Cài đặt',
          headerRight: () => null,
          headerLeft: () => (
            <Pressable
              onPress={() => {
                if (router.canGoBack()) {
                  router.back();
                } else {
                  router.replace('/(app)/(tabs)');
                }
              }}
              hitSlop={10}
              style={styles.backBtn}
            >
              <Ionicons name="arrow-back" size={22} color={ACCENT} />
            </Pressable>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  avatarBtn: {
    marginRight: 14,
  },
  avatarRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    borderColor: '#C5DDD1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  backBtn: {
    marginLeft: 14,
    padding: 4,
  },
});

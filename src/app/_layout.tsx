import {
  focusManager,
  MutationCache,
  QueryCache,
  QueryClient,
  QueryClientProvider,
} from '@tanstack/react-query';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  AppState,
  Platform,
  Pressable,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { CasioBottomSheet } from '../components/CasioBottomSheet';
import { ACCENT } from '../components/PrimaryButton';
import { isSessionExpiredError } from '../lib/api';
import { AuthProvider, useAuth } from '../lib/auth';

// Giữ splash native tới khi auth đọc xong; lỗi splash không được chặn app.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

// Callback đăng xuất tập trung khi bất kỳ query/mutation nào gặp 401 hết phiên.
// Không tự đăng xuất trên 403 vì một số action (vd khóa chưa kích hoạt) có thể trả 403.
let onUnauthorized: (() => void) | null = null;

function handleAuthError(err: unknown) {
  if (isSessionExpiredError(err)) {
    onUnauthorized?.();
  }
}

const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: handleAuthError }),
  mutationCache: new MutationCache({ onError: handleAuthError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: false, // Retry đã được kiểm soát chặt trong callAction()
    },
  },
});

function useAppStateFocus() {
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      focusManager.setFocused(state === 'active');
    });
    return () => sub.remove();
  }, []);
}

function RootNavigator() {
  const { loading, logout, role, logoutTeacher } = useAuth();
  const loggingOutRef = useRef(false);

  useEffect(() => {
    if (!loading) void SplashScreen.hideAsync().catch(() => undefined);
  }, [loading]);

  useEffect(() => {
    onUnauthorized = () => {
      if (loggingOutRef.current) return;
      loggingOutRef.current = true;
      const fn = role === 'teacher' ? logoutTeacher : logout;
      void fn().finally(() => {
        loggingOutRef.current = false;
      });
    };
    return () => {
      onUnauthorized = null;
    };
  }, [logout, logoutTeacher, role]);

  if (loading) {
    return (
      <View style={styles.loading}>
        <Text style={styles.loadingTitle}>Học Gì Học Đi</Text>
        <ActivityIndicator color={ACCENT} size="large" />
      </View>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <Stack screenOptions={{ headerShown: false, orientation: 'portrait_up' }}>
        <Stack.Protected guard={role === 'student'}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>
        <Stack.Protected guard={role === 'teacher'}>
          <Stack.Screen name="(teacher)" />
        </Stack.Protected>
        <Stack.Protected guard={!role}>
          <Stack.Screen name="login" />
          <Stack.Screen
            name="public-library"
            options={{
              headerShown: true,
              title: 'Thư viện Đề thi Chuẩn',
              headerTintColor: ACCENT,
              headerStyle: { backgroundColor: '#F4F5F3' },
              headerTitleStyle: { fontWeight: '700' },
            }}
          />
          <Stack.Screen
            name="public-exam/[token]"
            options={{
              headerShown: true,
              title: 'Làm thử đề thi',
              headerTintColor: ACCENT,
              headerStyle: { backgroundColor: '#F4F5F3' },
              headerTitleStyle: { fontWeight: '700' },
              headerBackVisible: false,
            }}
          />
          <Stack.Screen name="forgot-password" />
          <Stack.Screen name="teacher-login" />
          <Stack.Screen name="teacher-register" />
        </Stack.Protected>
        <Stack.Screen
          name="s/[code]"
          options={{
            headerShown: true,
            title: 'Phiếu QR Bộ GD&ĐT & Chấm Điểm',
            headerTintColor: ACCENT,
            headerStyle: { backgroundColor: '#F4F5F3' },
            headerTitleStyle: { fontWeight: '700' },
          }}
        />
        <Stack.Screen
          name="s/[type]/[slug]"
          options={{
            headerShown: true,
            title: 'Nội dung chia sẻ',
            headerTintColor: ACCENT,
            headerStyle: { backgroundColor: '#F4F5F3' },
            headerTitleStyle: { fontWeight: '700' },
          }}
        />
      </Stack>
      <CasioBottomSheet />
    </View>
  );
}

export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);
  return (
    <View style={styles.loading}>
      <Text style={styles.loadingTitle}>Học Gì Học Đi</Text>
      <Text style={styles.errorText}>App gặp lỗi khi khởi động. Anh chụp màn hình này gửi lại nhé.</Text>
      <Text style={styles.errorDetail}>{error.message}</Text>
      <Pressable style={styles.retryButton} onPress={() => void retry()}>
        <Text style={styles.retryText}>Thử lại</Text>
      </Pressable>
    </View>
  );
}

export default function RootLayout() {
  useAppStateFocus();
  useEffect(() => {
    RNStatusBar.setBarStyle('dark-content', false);
    if (Platform.OS === 'android') {
      const legacyBar = RNStatusBar as typeof RNStatusBar & {
        setBackgroundColor?: (color: string, animated?: boolean) => void;
        setTranslucent?: (translucent: boolean) => void;
      };
      try {
        legacyBar.setBackgroundColor?.('#F4F5F3', false);
        legacyBar.setTranslucent?.(false);
      } catch {
        // Ignore on Android 15+ edge-to-edge where system bar background is transparent
      }
    }
  }, []);
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <StatusBar style="dark" />
          <RootNavigator />
        </AuthProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    backgroundColor: '#F4F5F3',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  loadingTitle: { fontSize: 28, fontWeight: '800', color: ACCENT },
  errorText: { fontSize: 16, color: '#1c2420', textAlign: 'center', paddingHorizontal: 24 },
  errorDetail: { fontSize: 13, color: '#8a2b2b', textAlign: 'center', paddingHorizontal: 24 },
  retryButton: { backgroundColor: ACCENT, borderRadius: 12, paddingHorizontal: 24, paddingVertical: 12 },
  retryText: { color: '#ffffff', fontSize: 16, fontWeight: '700' },
});

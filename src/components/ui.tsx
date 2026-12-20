// Thành phần giao diện dùng chung: tông xanh lá #0B6B4F trên nền #F4F5F3,
// chữ tối giản, nội dung giới hạn 640px căn giữa trên màn hình rộng.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useState, type ReactNode, type RefObject } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type ScrollViewInstance,
  type NativeSyntheticEvent,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isSessionExpiredMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCasioSheetInset } from '../lib/casioControl';
import { ACCENT, PrimaryButton } from './PrimaryButton';

export { ACCENT, PrimaryButton };
export const BG = '#F4F5F3';
export const CARD_BORDER = '#dfe5df';

export type ScreenProps = {
  children: ReactNode;
  scroll?: boolean;
  // true khi màn hình nằm dưới header của Stack (màn chi tiết): header đã
  // chừa vùng an toàn phía trên nên chỉ cần cạnh dưới (không có tab bar).
  // Mặc định false cho màn tab / màn gốc không header: chỉ cần cạnh trên,
  // cạnh dưới đã có tab bar chừa sẵn.
  header?: boolean;
  // true cho màn tab: Tabs đã có header phía trên và tab bar phía dưới chừa
  // vùng an toàn, Screen không chừa thêm cạnh nào (tránh khoảng trắng thừa).
  tab?: boolean;
  // true cho màn nhiều ô nhập: bọc KeyboardAvoidingView để bàn phím không
  // che ô đang nhập (iOS dùng padding, Android tự co cửa sổ).
  keyboard?: boolean;
  // Kéo để làm mới (chỉ khi scroll): nối với refetch + isRefetching của
  // react-query ở màn danh sách. Màn danh sách không cuộn (FlatList) tự gắn
  // RefreshControl vào FlatList của nó.
  refreshing?: boolean;
  onRefresh?: () => void;
  // Theo dõi vị trí cuộn / điều khiển cuộn từ ngoài (chỉ áp cho nhánh
  // scroll=true): ví dụ hiện nút quay lại khi đã cuộn xuống, hoặc cuộn
  // tới một vị trí nhất định qua scrollRef.
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scrollRef?: RefObject<ScrollViewInstance | null>;
};

export function Screen({
  children,
  scroll = true,
  header = false,
  tab = false,
  keyboard = false,
  refreshing = false,
  onRefresh,
  onScroll,
  scrollRef,
}: ScreenProps) {
  const casioInset = useCasioSheetInset();
  const content = scroll ? (
    <ScrollView
      ref={scrollRef}
      onScroll={onScroll}
      // Chỉ phát sự kiện cuộn liên tục khi màn hình thật sự cần theo dõi.
      scrollEventThrottle={onScroll ? 16 : undefined}
      contentContainerStyle={[
        styles.scrollContent,
        casioInset > 0 && { paddingBottom: 32 + casioInset },
      ]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[ACCENT]}
            tintColor={ACCENT}
          />
        ) : undefined
      }
    >
      <View style={styles.content}>{children}</View>
    </ScrollView>
  ) : (
    <View style={[styles.content, styles.nonScrollContent]}>{children}</View>
  );
  return (
    <SafeAreaView style={styles.screen} edges={tab ? [] : header ? ['bottom'] : ['top']}>
      {keyboard ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          // iOS: khi màn nằm dưới header/tab, vùng tránh bàn phím phải
          // trừ thêm chiều cao header (~88 gồm vùng an toàn) thì ô nhập
          // cuối form mới không bị bàn phím che. Màn gốc không header
          // (đăng nhập...) để 0, thêm offset sẽ đẩy form lên thừa.
          keyboardVerticalOffset={Platform.OS === 'ios' ? (header || tab ? 88 : 0) : 0}
        >
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}

export function Card({ children, onPress }: { children: ReactNode; onPress?: () => void }) {
  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        {children}
      </Pressable>
    );
  }
  return <View style={styles.card}>{children}</View>;
}

export function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
      accessibilityRole="button"
      accessibilityState={{ selected: Boolean(active) }}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

export function Field({
  label,
  error,
  required,
  ...props
}: TextInputProps & { label: string; error?: string; required?: boolean }) {
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>
        {label}
        {required ? <Text style={styles.requiredStar}> *</Text> : null}
      </Text>
      <TextInput
        {...props}
        placeholderTextColor="#9aa39c"
        style={[styles.input, props.multiline && styles.inputMultiline, props.style]}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

// Ô mật khẩu có nút con mắt hiện/ẩn nằm trong cùng khung nhập. Props giống
// Field nhưng không nhận secureTextEntry — trạng thái hiện/ẩn tự quản lý
// bên trong để các màn hình khỏi lặp lại useState + nút bấm.
export function PasswordField({
  label,
  error,
  required,
  style,
  ...props
}: Omit<TextInputProps, 'secureTextEntry'> & {
  label: string;
  error?: string;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <View style={styles.fieldWrap}>
      <Text style={styles.fieldLabel}>
        {label}
        {required ? <Text style={styles.requiredStar}> *</Text> : null}
      </Text>
      <View style={styles.passwordWrap}>
        <TextInput
          {...props}
          secureTextEntry={!visible}
          placeholderTextColor="#9aa39c"
          style={[styles.passwordInput, style]}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={visible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
          disabled={props.editable === false}
          onPress={() => setVisible((v) => !v)}
          style={styles.eyeButton}
        >
          <Ionicons
            name={visible ? 'eye-off-outline' : 'eye-outline'}
            size={22}
            color="#5a665e"
          />
        </Pressable>
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

export function LoadingState() {
  return (
    <View style={styles.state}>
      <ActivityIndicator color={ACCENT} size="large" />
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { role, logout, logoutTeacher } = useAuth();
  const expired = isSessionExpiredMessage(message);
  const handleRelogin = () => {
    const fn = role === 'teacher' ? logoutTeacher : logout;
    void fn().finally(() => {
      try {
        router.replace('/login');
      } catch {
        // ignore
      }
    });
  };
  return (
    <View style={styles.state}>
      <Text style={styles.stateText}>{message}</Text>
      {expired ? (
        <PrimaryButton title="Đăng nhập lại" onPress={handleRelogin} />
      ) : onRetry ? (
        <PrimaryButton title="Thử lại" onPress={onRetry} />
      ) : null}
    </View>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <View style={styles.state}>
      <Text style={styles.stateText}>{message}</Text>
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.sectionTitle}>{children}</Text>;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : 'Có lỗi xảy ra. Hãy thử lại.';
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: BG },
  flex: { flex: 1 },
  scrollContent: { padding: 16, alignItems: 'center' },
  content: { width: '100%', maxWidth: 640, gap: 12 },
  nonScrollContent: { flex: 1, alignSelf: 'center', padding: 16 },
  card: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: CARD_BORDER,
    borderRadius: 12,
    padding: 14,
    gap: 6,
  },
  pressed: { opacity: 0.85 },
  chip: {
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#fff',
  },
  chipActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  chipText: { fontSize: 14, color: '#33413a', fontWeight: '600' },
  chipTextActive: { color: '#fff' },
  fieldWrap: { gap: 6 },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: '#33413a' },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
    color: '#1c2420',
  },
  inputMultiline: { minHeight: 88, textAlignVertical: 'top' },
  requiredStar: { color: '#c0392b' },
  // Khung ô mật khẩu: viền/nền như ô nhập thường, nút con mắt nằm trong
  // khung ở mép phải để không tốn thêm một nút rời cạnh ô.
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 10,
  },
  passwordInput: {
    flex: 1,
    paddingLeft: 12,
    paddingVertical: 11,
    fontSize: 16,
    color: '#1c2420',
  },
  // Vùng bấm tối thiểu 44×44 cho dễ chạm trên điện thoại.
  eyeButton: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorText: { color: '#c0392b', fontSize: 14 },
  state: { alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14 },
  stateText: { fontSize: 15, color: '#5a665e', textAlign: 'center' },
  sectionTitle: { fontSize: 17, fontWeight: '800', color: ACCENT, marginTop: 8 },
});

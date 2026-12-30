// Thành phần giao diện dùng chung: tông xanh lá #0B6B4F trên nền #F4F5F3,
// chữ tối giản, nội dung giới hạn 640px căn giữa trên màn hình rộng.
// V4.0: Chống bàn phím che form đồng nhất 100% trên cả Android (Galaxy Tab 4 / điện thoại) và iOS (iPhone / iPad),
// tự động đẩy cả màn hình thường lẫn Modal lên trên bàn phím và tự cuộn tới ô TextInput đang gõ.
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  ActivityIndicator,
  Dimensions,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  type StyleProp,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { isSessionExpiredMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useCasioSheetInset } from '../lib/casioControl';
import { ACCENT, PrimaryButton } from './PrimaryButton';

export { ACCENT, PrimaryButton };
export const BG = '#F4F5F3';
export const CARD_BORDER = '#dfe5df';

/**
 * Hook theo dõi chiều cao bàn phím thực tế trên cả Android & iOS.
 */
export function useCrossPlatformKeyboardHeight(): number {
  const [kbHeight, setKbHeight] = useState(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (e: KeyboardEvent) => {
      const h = Math.max(0, Math.round(e?.endCoordinates?.height ?? 0));
      setKbHeight(h);
    };
    const onHide = () => setKbHeight(0);

    const subShow = Keyboard.addListener(showEvent, onShow);
    const subHide = Keyboard.addListener(hideEvent, onHide);
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  return kbHeight;
}

/**
 * V4.3.2: Hook tự động đẩy xếch khung nhập (Tên đăng nhập, Mật khẩu, Mã lớp, Tự luận 3 bước, Trả lời ngắn)
 * lên dải nhìn thoáng 38%..44% phía trên màn hình ngay khi bàn phím bật lên HOẶC khi chạm chuyển giữa các ô TextInput.
 */
export function useSmartKeyboardLiftScroll(externalRef?: RefObject<ScrollViewInstance | null>) {
  const kbHeight = useCrossPlatformKeyboardHeight();
  const internalScrollRef = useRef<ScrollViewInstance | null>(null);
  const activeScrollRef = externalRef ?? internalScrollRef;
  const scrollOffsetYRef = useRef(0);
  const lastFocusedRef = useRef<any>(null);

  const liftFocusedInputUp = useCallback(
    (overrideKbHeight?: number) => {
      const effKb = overrideKbHeight !== undefined ? overrideKbHeight : kbHeight;
      const focusedInput = TextInput.State?.currentlyFocusedInput?.();
      if (!focusedInput || typeof (focusedInput as any).measureInWindow !== 'function') return;

      (focusedInput as any).measureInWindow((_x: number, y: number, _w: number, h: number) => {
        if (!Number.isFinite(y) || !Number.isFinite(h) || h <= 0) return;
        const winH = Dimensions.get('window').height;
        const assumedKb = effKb > 0 ? effKb : Math.round(winH * 0.38);
        const kbTopY = winH - assumedKb - 52;
        // Đẩy đáy ô đang gõ lên vùng 42% trên màn hình (chừa ~92px bên dưới ô để thấy rõ cả ô Mật khẩu / nút Đăng nhập!)
        const comfortableBottomY = Math.max(130, Math.min(kbTopY - 88, Math.round(winH * 0.44)));
        const inputBottomY = y + h;
        if (inputBottomY > comfortableBottomY || y < 56) {
          const delta = inputBottomY - comfortableBottomY;
          if (Math.abs(delta) > 8) {
            activeScrollRef.current?.scrollTo({
              y: Math.max(0, scrollOffsetYRef.current + delta),
              animated: true,
            });
          }
        }
      });
    },
    [kbHeight, activeScrollRef],
  );

  useEffect(() => {
    if (kbHeight > 0) {
      const t1 = setTimeout(() => liftFocusedInputUp(kbHeight), 80);
      const t2 = setTimeout(() => liftFocusedInputUp(kbHeight), 240);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
    return undefined;
  }, [kbHeight, liftFocusedInputUp]);

  const notifyPossibleFocusChange = useCallback(() => {
    setTimeout(() => {
      const cur = TextInput.State?.currentlyFocusedInput?.() ?? null;
      if (cur && (cur !== lastFocusedRef.current || kbHeight > 0)) {
        lastFocusedRef.current = cur;
        liftFocusedInputUp();
      }
    }, 110);
    setTimeout(() => {
      const cur = TextInput.State?.currentlyFocusedInput?.() ?? null;
      if (cur) liftFocusedInputUp();
    }, 290);
  }, [kbHeight, liftFocusedInputUp]);

  const registerScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>, forward?: (ev: NativeSyntheticEvent<NativeScrollEvent>) => void) => {
      scrollOffsetYRef.current = e.nativeEvent.contentOffset.y;
      forward?.(e);
    },
    [],
  );

  // Đệm đáy đủ lớn (kbHeight + 140px) để ngay cả ô nằm cuối màn hình cũng cuộn xếch lên nhẹ nhàng
  const keyboardBottomPad = kbHeight > 0 ? kbHeight + 140 : 28;

  return {
    kbHeight,
    activeScrollRef,
    keyboardBottomPad,
    registerScroll,
    notifyPossibleFocusChange,
    liftFocusedInputUp,
  };
}

export type ScreenProps = {
  children: ReactNode;
  scroll?: boolean;
  header?: boolean;
  tab?: boolean;
  // V4.0: Mặc định bật tránh bàn phím trên mọi màn cuộn cho cả Android & iOS
  keyboard?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  scrollRef?: RefObject<ScrollViewInstance | null>;
};

export function Screen({
  children,
  scroll = true,
  header = false,
  tab = false,
  keyboard = true,
  refreshing = false,
  onRefresh,
  onScroll,
  scrollRef,
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const casioInset = useCasioSheetInset();
  const { activeScrollRef, keyboardBottomPad, registerScroll, notifyPossibleFocusChange } =
    useSmartKeyboardLiftScroll(scrollRef);

  const handleScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    registerScroll(e, onScroll);
  };

  // Đệm đáy thông minh: vừa tránh CasioSheet vừa nâng toàn bộ form vượt khỏi bàn phím trên cả Android lẫn iOS
  const extraBottomPad = Math.max(
    casioInset > 0 ? 32 + casioInset : 24,
    keyboardBottomPad,
  );

  const iosVerticalOffset = header ? 52 + insets.top : tab ? 52 + insets.top : 0;

  const content = scroll ? (
    <ScrollView
      ref={activeScrollRef}
      onScroll={handleScroll}
      scrollEventThrottle={16}
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      contentContainerStyle={[
        styles.scrollContent,
        { paddingBottom: extraBottomPad },
      ]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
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
      <View style={styles.content} onTouchEndCapture={notifyPossibleFocusChange}>{children}</View>
    </ScrollView>
  ) : (
    <View style={[styles.content, styles.nonScrollContent]}>{children}</View>
  );

  return (
    <SafeAreaView style={styles.screen} edges={tab ? [] : header ? ['bottom'] : ['top']}>
      {keyboard ? (
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          enabled={Platform.OS === 'ios' || !scroll}
          keyboardVerticalOffset={Platform.OS === 'ios' ? iosVerticalOffset : 0}
        >
          {content}
        </KeyboardAvoidingView>
      ) : (
        content
      )}
    </SafeAreaView>
  );
}

/**
 * Khung bọc Modal Bottom-Sheet tự đẩy form lên trên bàn phím đồng nhất trên cả iOS và Android.
 */
export function KeyboardSafeModalSheet({
  children,
  onClose,
  sheetStyle,
}: {
  children: ReactNode;
  onClose?: () => void;
  sheetStyle?: StyleProp<ViewStyle>;
}) {
  const kbHeight = useCrossPlatformKeyboardHeight();
  const insets = useSafeAreaInsets();
  return (
    <KeyboardAvoidingView
      style={styles.modalBackdrop}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <Pressable style={styles.flex} onPress={onClose} />
      <View
        style={[
          styles.modalSheet,
          {
            paddingBottom:
              Platform.OS === 'android' && kbHeight > 0
                ? kbHeight + 16
                : Math.max(18, insets.bottom + 14),
          },
          sheetStyle,
        ]}
      >
        <ScrollView keyboardShouldPersistTaps="handled" bounces={false}>
          <View style={{ gap: 12 }}>{children}</View>
        </ScrollView>
      </View>
    </KeyboardAvoidingView>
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
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.45)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingHorizontal: 18,
    paddingTop: 18,
    maxHeight: '88%',
  },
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

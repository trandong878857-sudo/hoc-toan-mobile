import { Image } from 'expo-image';
import { useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

// Avatar Trạng nguyên giống bản web: một store duy nhất cấp module để mọi
// chỗ hiện avatar cùng trạng thái. Chào 5 giây đầu -> làm việc; 12 giây
// không thao tác -> chờ; có thao tác -> làm việc.
export type TrangNguyenState = 'chao' | 'cho' | 'lam-viec';

const GREETING_MS = 5000;
const IDLE_MS = 12000;

const GIFS: Record<TrangNguyenState, number> = {
  chao: require('../../assets/avatars/trang-nguyen-chao.gif'),
  cho: require('../../assets/avatars/trang-nguyen-cho.gif'),
  'lam-viec': require('../../assets/avatars/trang-nguyen-lam-viec.gif'),
};

const LABELS: Record<TrangNguyenState, string> = {
  chao: 'Trạng nguyên đang chào',
  cho: 'Trạng nguyên đang chờ',
  'lam-viec': 'Trạng nguyên đang làm việc',
};

let phase: TrangNguyenState = 'chao';
const listeners = new Set<() => void>();
let idleTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;

function setPhase(next: TrangNguyenState) {
  if (phase === next) return;
  phase = next;
  listeners.forEach((notify) => notify());
}

function scheduleIdle() {
  if (idleTimer !== null) clearTimeout(idleTimer);
  idleTimer = setTimeout(() => setPhase('cho'), IDLE_MS);
}

export function noteTrangNguyenActivity() {
  if (phase !== 'chao') setPhase('lam-viec');
  scheduleIdle();
}

function subscribe(onStoreChange: () => void) {
  listeners.add(onStoreChange);
  if (!started) {
    started = true;
    setTimeout(() => {
      setPhase('lam-viec');
      scheduleIdle();
    }, GREETING_MS);
    scheduleIdle();
  }
  return () => {
    listeners.delete(onStoreChange);
  };
}

function getPhase(): TrangNguyenState {
  return phase;
}

export function useTrangNguyenState(): TrangNguyenState {
  return useSyncExternalStore(subscribe, getPhase);
}

export function getAvatarInitials(name?: string | null, fallback = 'GV'): string {
  const cleaned = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return fallback;
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    const first = Array.from(parts[0] ?? '')[0] ?? '';
    const last = Array.from(parts[parts.length - 1] ?? '')[0] ?? '';
    const initials = `${first}${last}`.toLocaleUpperCase('vi');
    return initials || fallback;
  }
  const chars = Array.from(parts[0] ?? '').slice(0, 2).join('').toLocaleUpperCase('vi');
  return chars || fallback;
}

export function UserAvatar({
  src,
  name,
  fallbackInitials = 'GV',
  size = 44,
  accessibilityLabel,
  style,
}: {
  src?: string | number | null;
  name?: string | null;
  fallbackInitials?: string;
  size?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const [failedSrc, setFailedSrc] = useState<string | number | null>(null);

  const normalizedSrc =
    typeof src === 'number'
      ? src
      : typeof src === 'string' && src.trim().length > 0
        ? src.trim()
        : null;

  const resolvedSource =
    typeof normalizedSrc === 'number'
      ? normalizedSrc
      : typeof normalizedSrc === 'string'
        ? { uri: normalizedSrc }
        : null;

  const initials = getAvatarInitials(name, fallbackInitials);
  const failed = normalizedSrc !== null && failedSrc === normalizedSrc;
  const showFallback = !resolvedSource || failed;

  return (
    <View
      style={[
        styles.halo,
        showFallback ? styles.fallbackBg : null,
        { width: size, height: size, borderRadius: size / 2 },
        style,
      ]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel || (name ? `Avatar của ${name}` : 'Avatar người dùng')}
    >
      {showFallback ? (
        <Text
          style={[styles.initialsText, { fontSize: Math.max(11, Math.round(size * 0.38)) }]}
          numberOfLines={1}
        >
          {initials}
        </Text>
      ) : (
        <Image
          source={resolvedSource}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          contentFit="cover"
          onError={() => setFailedSrc(normalizedSrc)}
        />
      )}
    </View>
  );
}

export default function TrangNguyenAvatar({
  state,
  size = 44,
  name,
  fallbackInitials = 'GV',
}: {
  state?: TrangNguyenState;
  size?: number;
  name?: string | null;
  fallbackInitials?: string;
}) {
  const autoState = useTrangNguyenState();
  const shown = state ?? autoState;
  return (
    <UserAvatar
      src={GIFS[shown]}
      name={name}
      fallbackInitials={fallbackInitials}
      size={size}
      accessibilityLabel={LABELS[shown]}
    />
  );
}

const styles = StyleSheet.create({
  halo: {
    backgroundColor: '#fff',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#0B6B4F',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackBg: {
    backgroundColor: '#0B6B4F',
  },
  initialsText: {
    color: '#ffffff',
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});

import { Image } from 'expo-image';
import { useSyncExternalStore } from 'react';
import { StyleSheet, View } from 'react-native';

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
let listeners = new Set<() => void>();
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

export default function TrangNguyenAvatar({
  state,
  size = 44,
}: {
  state?: TrangNguyenState;
  size?: number;
}) {
  const autoState = useTrangNguyenState();
  const shown = state ?? autoState;
  return (
    <View
      style={[styles.halo, { width: size, height: size, borderRadius: size / 2 }]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={LABELS[shown]}
    >
      <Image
        source={GIFS[shown]}
        style={{ width: size, height: size, borderRadius: size / 2 }}
        contentFit="cover"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  halo: {
    backgroundColor: '#fff',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: '#0B6B4F',
  },
});

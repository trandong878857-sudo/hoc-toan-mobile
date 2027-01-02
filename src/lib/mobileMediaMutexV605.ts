import { recordHandledCatchV605 } from "./runtimeSafetyV605";

/**
 * Trụ cột 2 Mobile (Android & iOS — V6.0.5):
 * ExclusiveMobileMediaMutex — đảm bảo tại mọi thời điểm chỉ có tối đa 1 trình phát
 * video/audio hoạt động trên iPhone, iPad, điện thoại Android & Samsung Galaxy Tab S4,
 * đồng thời khóa cứng âm thanh nền ngay khi mở Test Đánh giá đầu vào / Chẩn đoán / Modal.
 */
export interface PausableMobilePlayerV605 {
  pause: () => void;
}

const activePlayers = new Set<PausableMobilePlayerV605>();
const activeOverlayLocks = new Set<string>();

export function isMobileMediaLockedByOverlayV605(): boolean {
  return activeOverlayLocks.size > 0;
}

export function registerMobileVideoPlayerV605(player: PausableMobilePlayerV605 | null | undefined): () => void {
  if (!player) return () => {};
  activePlayers.add(player);
  if (isMobileMediaLockedByOverlayV605()) {
    try {
      player.pause();
    } catch (_e) {
      recordHandledCatchV605(_e);
    }
  }
  return () => {
    activePlayers.delete(player);
  };
}

export function pauseAllMobileMediaV605(exceptPlayer?: PausableMobilePlayerV605 | null): void {
  for (const p of Array.from(activePlayers)) {
    if (exceptPlayer && p === exceptPlayer) continue;
    try {
      p.pause();
    } catch (_e) {
      recordHandledCatchV605(_e);
    }
  }
}

export function setMobileOverlayMediaLockV605(lockId: string, locked: boolean): void {
  if (locked) {
    activeOverlayLocks.add(lockId);
    pauseAllMobileMediaV605(null);
  } else {
    activeOverlayLocks.delete(lockId);
  }
}

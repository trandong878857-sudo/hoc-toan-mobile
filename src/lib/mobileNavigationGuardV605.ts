import { useEffect, useRef } from "react";
import { BackHandler, Platform } from "react-native";

/**
 * Trụ cột 1 Mobile (Android & iOS — V6.0.5):
 * Chuẩn hóa phím Back vật lý / vuốt cạnh Android & Galaxy Tab S4 (`BackHandler`)
 * song hành với cử chỉ vuốt cạnh iOS và vùng đệm chạm chuẩn Apple HIG / Material 44-48dp.
 */
export const FOCUS_TOUCH_HIT_SLOP_V605 = {
  top: 12,
  bottom: 12,
  left: 12,
  right: 12,
} as const;

export function useUnifiedMobileBackGuardV605(opts?: {
  enabled?: boolean;
  onHardwareBack?: () => boolean;
}): void {
  const handlerRef = useRef(opts?.onHardwareBack);
  handlerRef.current = opts?.onHardwareBack;
  const enabled = opts?.enabled !== false;

  useEffect(() => {
    if (!enabled || Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (typeof handlerRef.current === "function") {
        return handlerRef.current();
      }
      return false;
    });
    return () => {
      sub.remove();
    };
  }, [enabled]);
}

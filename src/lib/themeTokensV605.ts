import { Appearance, useColorScheme, useWindowDimensions } from "react-native";

/**
 * Trụ cột 3 & 4 Mobile (Android & iOS — V6.0.5):
 * Semantic Theme Tokens thích ứng Sáng / Tối cho cả iPhone, iPad, Android Phone & Galaxy Tab S4,
 * thay thế toàn bộ mã màu Hex gắn cứng gây lóa trắng hoặc mất chữ ở chế độ Tối.
 */
export interface MobileSemanticPaletteV605 {
  readonly bgPage: string;
  readonly bgSurface: string;
  readonly bgSubtle: string;
  readonly bgMuted: string;
  readonly bgGreenSoft: string;
  readonly bgEmeraldSoft: string;
  readonly bgBlueSoft: string;
  readonly bgAmberSoft: string;
  readonly bgRedSoft: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly border: string;
}

export const LIGHT_MOBILE_PALETTE_V605: MobileSemanticPaletteV605 = {
  bgPage: "rgb(244, 245, 243)",
  bgSurface: "rgb(255, 255, 255)",
  bgSubtle: "rgb(248, 250, 252)",
  bgMuted: "rgb(241, 245, 249)",
  bgGreenSoft: "rgb(240, 253, 244)",
  bgEmeraldSoft: "rgb(236, 253, 245)",
  bgBlueSoft: "rgb(239, 246, 255)",
  bgAmberSoft: "rgb(255, 251, 235)",
  bgRedSoft: "rgb(254, 242, 242)",
  textPrimary: "rgb(15, 23, 42)",
  textSecondary: "rgb(51, 65, 85)",
  textMuted: "rgb(71, 85, 105)",
  border: "rgb(203, 213, 225)",
};

export const DARK_MOBILE_PALETTE_V605: MobileSemanticPaletteV605 = {
  bgPage: "rgb(12, 20, 28)",
  bgSurface: "rgb(20, 33, 46)",
  bgSubtle: "rgb(27, 43, 60)",
  bgMuted: "rgb(34, 52, 72)",
  bgGreenSoft: "rgba(16, 185, 129, 0.18)",
  bgEmeraldSoft: "rgba(5, 150, 105, 0.20)",
  bgBlueSoft: "rgba(59, 130, 246, 0.20)",
  bgAmberSoft: "rgba(245, 158, 11, 0.20)",
  bgRedSoft: "rgba(239, 68, 68, 0.20)",
  textPrimary: "rgb(238, 244, 250)",
  textSecondary: "rgb(203, 213, 225)",
  textMuted: "rgb(148, 163, 184)",
  border: "rgb(51, 74, 99)",
};

export function getThemeTokensV605(scheme?: "light" | "dark" | null): MobileSemanticPaletteV605 {
  const active = scheme ?? (Appearance?.getColorScheme?.() === "dark" ? "dark" : "light");
  return active === "dark" ? DARK_MOBILE_PALETTE_V605 : LIGHT_MOBILE_PALETTE_V605;
}

export const themeTokensV605: MobileSemanticPaletteV605 = new Proxy(LIGHT_MOBILE_PALETTE_V605, {
  get(_target, prop: keyof MobileSemanticPaletteV605) {
    const pal = getThemeTokensV605();
    return pal[prop] ?? LIGHT_MOBILE_PALETTE_V605[prop];
  },
});

export function useMobileThemeTokensV605(): MobileSemanticPaletteV605 {
  const scheme = useColorScheme();
  return scheme === "dark" ? DARK_MOBILE_PALETTE_V605 : LIGHT_MOBILE_PALETTE_V605;
}

export function useResponsiveViewportV605() {
  const { width, height } = useWindowDimensions();
  const shortEdge = Math.min(width, height);
  const isTablet = shortEdge >= 600 || width >= 700;
  const isCompactPhone = width <= 360;
  const isLandscape = width > height;
  return { width, height, isTablet, isCompactPhone, isLandscape };
}

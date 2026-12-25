// Hợp đồng Thi công Kỹ thuật Toàn diện v9.9 — Tầng Bảo mật, Đại số Quyền & 17 Gói Thương mại Mùa thi 2027 trên Mobile (Android APK / iOS IPA)

export const VN_OFFSET_MS = 7 * 3600 * 1000;
export const DAY_MS = 86_400_000;
export const MIN_PAUSE_DEDUCTION_MS = 7 * DAY_MS; // 604_800_000 ms (khấu trừ bảo lưu tối thiểu 7 ngày)

export const ANCHOR_2027_06_30_VN_MS = 1814374799999; // 2027-06-30T23:59:59.999+07:00
export const ANCHOR_2027_07_15_VN_MS = 1815670799999; // 2027-07-15T23:59:59.999+07:00
export const ANCHOR_2027_07_31_VN_MS = 1817053199999; // 2027-07-31T23:59:59.999+07:00

export type MobileAiQuotaTierV99 = 'free' | 'exam_only' | 'exam_pro' | 'self_paced_plus';

export interface MobileDailyCapsV99 {
  readonly selfExams: number;
  readonly explanations: number;
  readonly aiTurns: number;
  readonly quickAsk: number;
  readonly deepTutorQuestions: number;
  readonly essayAiGrades: number;
  readonly casioTrials: number;
}

export const MOBILE_TIER_DAILY_CAPS_V99: Record<MobileAiQuotaTierV99, MobileDailyCapsV99> = {
  free: {
    selfExams: 1,
    explanations: 3,
    aiTurns: 3,
    quickAsk: 3,
    deepTutorQuestions: 1,
    essayAiGrades: 0,
    casioTrials: 1,
  },
  exam_only: {
    selfExams: 9999,
    explanations: 9999,
    aiTurns: 3,
    quickAsk: 3,
    deepTutorQuestions: 1,
    essayAiGrades: 0,
    casioTrials: 1,
  },
  exam_pro: {
    selfExams: 9999,
    explanations: 9999,
    aiTurns: 20,
    quickAsk: 15,
    deepTutorQuestions: 10,
    essayAiGrades: 5,
    casioTrials: 9999,
  },
  self_paced_plus: {
    selfExams: 9999,
    explanations: 9999,
    aiTurns: 40,
    quickAsk: 30,
    deepTutorQuestions: 25,
    essayAiGrades: 10,
    casioTrials: 9999,
  },
};

export interface MobileCommercialProductV99 {
  readonly index: number;
  readonly productCode: string;
  readonly title: string;
  readonly retailPriceVnd: number;
  readonly duoPriceVnd: number | null;
  readonly rollingDays: number;
  readonly seasonAnchorMs: number | null;
  readonly maxPauses: number;
  readonly maxFreezeDays: number;
  readonly aiTier: MobileAiQuotaTierV99;
  readonly decomposedScopes: readonly string[];
}

export const MOBILE_COMMERCIAL_CATALOG_17_V99: Record<string, MobileCommercialProductV99> = {
  tripwire_pack: { index: 1, productCode: 'tripwire_pack', title: 'Vé Học & Thi Thử 7 Ngày', retailPriceVnd: 39_000, duoPriceVnd: null, rollingDays: 7, seasonAnchorMs: null, maxPauses: 0, maxFreezeDays: 0, aiTier: 'exam_pro', decomposedScopes: ['tripwire_pack'] },
  tn_7plus: { index: 2, productCode: 'tn_7plus', title: 'Kho Đề Thi Thử TN THPT Trường & Sở 2026–2027', retailPriceVnd: 199_000, duoPriceVnd: 338_000, rollingDays: 210, seasonAnchorMs: ANCHOR_2027_07_15_VN_MS, maxPauses: 1, maxFreezeDays: 45, aiTier: 'exam_pro', decomposedScopes: ['tn_7plus'] },
  vact_20: { index: 3, productCode: 'vact_20', title: 'Trọn Bộ 20 Đề ĐGNL ĐHQG TP.HCM (V-ACT 2027)', retailPriceVnd: 299_000, duoPriceVnd: 518_000, rollingDays: 180, seasonAnchorMs: ANCHOR_2027_06_30_VN_MS, maxPauses: 1, maxFreezeDays: 45, aiTier: 'exam_pro', decomposedScopes: ['vact_20'] },
  hsca_10_10: { index: 4, productCode: 'hsca_10_10', title: 'Bộ 20 Đề Toán Chuyên Biệt ĐHSP (H-SCA 2027)', retailPriceVnd: 249_000, duoPriceVnd: 418_000, rollingDays: 180, seasonAnchorMs: ANCHOR_2027_06_30_VN_MS, maxPauses: 1, maxFreezeDays: 45, aiTier: 'exam_pro', decomposedScopes: ['hsca_10_10'] },
  sat_math_20: { index: 5, productCode: 'sat_math_20', title: 'Bộ 20 Đề Digital SAT Math Thực Chiến', retailPriceVnd: 399_000, duoPriceVnd: 698_000, rollingDays: 240, seasonAnchorMs: null, maxPauses: 2, maxFreezeDays: 60, aiTier: 'exam_pro', decomposedScopes: ['sat_math_20'] },
  sgk_10_step4: { index: 6, productCode: 'sgk_10_step4', title: 'Khóa Toán 10 KNTT — Phòng Học 4 Bước Cả Năm', retailPriceVnd: 249_000, duoPriceVnd: null, rollingDays: 300, seasonAnchorMs: ANCHOR_2027_07_31_VN_MS, maxPauses: 2, maxFreezeDays: 90, aiTier: 'self_paced_plus', decomposedScopes: ['sgk_10_step4'] },
  sgk_11_step4: { index: 7, productCode: 'sgk_11_step4', title: 'Khóa Toán 11 KNTT — Phòng Học 4 Bước Cả Năm', retailPriceVnd: 249_000, duoPriceVnd: null, rollingDays: 300, seasonAnchorMs: ANCHOR_2027_07_31_VN_MS, maxPauses: 2, maxFreezeDays: 90, aiTier: 'self_paced_plus', decomposedScopes: ['sgk_11_step4'] },
  sgk_12_step4: { index: 8, productCode: 'sgk_12_step4', title: 'Khóa Toán 12 KNTT — Phòng Học 4 Bước Cả Năm', retailPriceVnd: 249_000, duoPriceVnd: null, rollingDays: 300, seasonAnchorMs: ANCHOR_2027_07_31_VN_MS, maxPauses: 2, maxFreezeDays: 90, aiTier: 'self_paced_plus', decomposedScopes: ['sgk_12_step4'] },
  bundle_tn_vact: { index: 9, productCode: 'bundle_tn_vact', title: 'Combo Tốt Nghiệp + V-ACT', retailPriceVnd: 399_000, duoPriceVnd: null, rollingDays: 210, seasonAnchorMs: ANCHOR_2027_07_15_VN_MS, maxPauses: 1, maxFreezeDays: 45, aiTier: 'self_paced_plus', decomposedScopes: ['tn_7plus', 'vact_20'] },
  bundle_south_dgnl: { index: 10, productCode: 'bundle_south_dgnl', title: 'Combo Kép ĐGNL Phía Nam (V-ACT + H-SCA + 180d Plus)', retailPriceVnd: 449_000, duoPriceVnd: null, rollingDays: 180, seasonAnchorMs: ANCHOR_2027_06_30_VN_MS, maxPauses: 1, maxFreezeDays: 45, aiTier: 'self_paced_plus', decomposedScopes: ['vact_20', 'hsca_10_10', 'plus_utility'] },
  bundle_finish_2k9: { index: 11, productCode: 'bundle_finish_2k9', title: 'Combo Về Đích 2K9 (Toán 12 + Trường & Sở)', retailPriceVnd: 499_000, duoPriceVnd: null, rollingDays: 300, seasonAnchorMs: ANCHOR_2027_07_31_VN_MS, maxPauses: 2, maxFreezeDays: 90, aiTier: 'self_paced_plus', decomposedScopes: ['sgk_12_step4', 'tn_7plus'] },
  bundle_vip_2k9: { index: 12, productCode: 'bundle_vip_2k9', title: 'Combo Toàn Diện VIP 2K9', retailPriceVnd: 649_000, duoPriceVnd: null, rollingDays: 365, seasonAnchorMs: ANCHOR_2027_07_31_VN_MS, maxPauses: 2, maxFreezeDays: 90, aiTier: 'self_paced_plus', decomposedScopes: ['sgk_12_step4', 'tn_7plus', 'vact_20', 'plus_utility'] },
  plus14: { index: 13, productCode: 'plus14', title: 'Gói Tiện Ích Học Sinh Plus 14 Ngày', retailPriceVnd: 39_000, duoPriceVnd: null, rollingDays: 14, seasonAnchorMs: null, maxPauses: 0, maxFreezeDays: 0, aiTier: 'exam_pro', decomposedScopes: ['plus_utility'] },
  plus150: { index: 14, productCode: 'plus150', title: 'Gói Tiện Ích Học Sinh Plus 150 Ngày', retailPriceVnd: 119_000, duoPriceVnd: null, rollingDays: 150, seasonAnchorMs: null, maxPauses: 1, maxFreezeDays: 30, aiTier: 'self_paced_plus', decomposedScopes: ['plus_utility'] },
  plus300: { index: 15, productCode: 'plus300', title: 'Gói Tiện Ích Học Sinh Plus 300 Ngày', retailPriceVnd: 199_000, duoPriceVnd: null, rollingDays: 300, seasonAnchorMs: null, maxPauses: 2, maxFreezeDays: 90, aiTier: 'self_paced_plus', decomposedScopes: ['plus_utility'] },
  teacher_offline_class: { index: 16, productCode: 'teacher_offline_class', title: 'Quyền Lớp Học Thêm Giáo Viên', retailPriceVnd: 0, duoPriceVnd: null, rollingDays: 90, seasonAnchorMs: null, maxPauses: 1, maxFreezeDays: 30, aiTier: 'free', decomposedScopes: ['class_grant'] },
  financial_aid: { index: 17, productCode: 'financial_aid', title: 'Học Bổng Hỗ Trợ Học Sinh Hoàn Cảnh Khó Khăn', retailPriceVnd: 0, duoPriceVnd: null, rollingDays: 150, seasonAnchorMs: ANCHOR_2027_07_15_VN_MS, maxPauses: 2, maxFreezeDays: 90, aiTier: 'self_paced_plus', decomposedScopes: ['financial_aid_plus'] },
};

export function toDateVnMobile(nowMs: number): string {
  const shifted = new Date(nowMs + VN_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function computeMobileProductExpiresAtMs(
  productCode: string,
  paidAtMs: number,
  existingSameSourceExpiresAtMs = 0,
): number {
  const spec = MOBILE_COMMERCIAL_CATALOG_17_V99[productCode];
  if (!spec) throw new Error(`Unknown productCode: ${productCode}`);
  const baseMs = existingSameSourceExpiresAtMs > paidAtMs ? existingSameSourceExpiresAtMs : paidAtMs;
  const rollingEndMs = baseMs + spec.rollingDays * DAY_MS;
  if (spec.seasonAnchorMs !== null && existingSameSourceExpiresAtMs <= paidAtMs) {
    return Math.max(rollingEndMs, spec.seasonAnchorMs);
  }
  return rollingEndMs;
}

function rankTier(tier: MobileAiQuotaTierV99): number {
  switch (tier) {
    case 'free':
      return 0;
    case 'exam_only':
      return 1;
    case 'exam_pro':
      return 2;
    case 'self_paced_plus':
      return 3;
  }
}

export interface MobileEntitlementItemV99 {
  readonly id: number;
  readonly scopeId: string;
  readonly aiTier: MobileAiQuotaTierV99;
  readonly status: 'active' | 'on_leave' | 'expired' | 'revoked';
  readonly expiresAtMs: number;
}

/** Đại số quyền trên Mobile: UNION phạm vi nội dung, MAX hạn mức AI (không cộng dồn), STRICT-DENY khi tài khoản bị đóng băng. */
export function evaluateMobileEntitlementsV99(
  rows: readonly MobileEntitlementItemV99[],
  accountStatus: 'active' | 'suspended' | 'pending_deletion' | 'shredded',
  nowMs: number,
): {
  openScopes: ReadonlySet<string>;
  effectiveAiTier: MobileAiQuotaTierV99;
  dailyCaps: MobileDailyCapsV99;
  isFrozen: boolean;
} {
  if (accountStatus !== 'active') {
    return {
      openScopes: new Set(),
      effectiveAiTier: 'free',
      dailyCaps: {
        selfExams: 0,
        explanations: 0,
        aiTurns: 0,
        quickAsk: 0,
        deepTutorQuestions: 0,
        essayAiGrades: 0,
        casioTrials: 0,
      },
      isFrozen: true,
    };
  }
  const openScopes = new Set<string>();
  let best: MobileAiQuotaTierV99 = 'free';
  for (const r of rows) {
    if (r.status === 'active' && r.expiresAtMs > nowMs) {
      openScopes.add(r.scopeId);
      if (rankTier(r.aiTier) > rankTier(best)) best = r.aiTier;
    }
  }
  return {
    openScopes,
    effectiveAiTier: best,
    dailyCaps: MOBILE_TIER_DAILY_CAPS_V99[best],
    isFrozen: false,
  };
}

export interface ErrorLikeV99 {
  readonly status?: number;
  readonly code?: string;
  readonly message?: string;
}

/** 503 SEALED_WAITING_KEYS sau khi máy chủ reboot chờ KMS nạp khóa RAM tmpfs: TUYỆT ĐỐI KHÔNG xóa phiên SecureStore của học sinh/giáo viên! */
export function isHostSealedWaitingKeysError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as ErrorLikeV99;
  return (
    e.code === 'SEALED_WAITING_KEYS' ||
    (e.status === 503 && String(e.message ?? '').includes('SEALED_WAITING_KEYS'))
  );
}

/** 401 SESSION_EPOCH_REVOKED khi đổi mật khẩu, bị thu hồi thiết bị hoặc Admin khóa tài khoản -> xóa ngay SecureStore. */
export function isSessionEpochRevokedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as ErrorLikeV99;
  return e.code === 'SESSION_EPOCH_REVOKED' || e.status === 401;
}

/**
 * Chỉ các mã 403 đóng băng tài khoản thật sự (ACCOUNT_FROZEN / TEACHER_PENDING_OTP) mới buộc thoát phiên trên Mobile.
 * Các mã 403 phạm vi nội dung (GLOBAL_CONTEST_ANSWER_LOCKED, ENTITLEMENT_OR_ROLE_DENIED, CROSS_TEACHER_FORBIDDEN) KHÔNG được đăng xuất oan!
 */
export function isAccountFrozenV99Error(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as ErrorLikeV99;
  if (e.code === 'ACCOUNT_FROZEN' || e.code === 'TEACHER_PENDING_OTP') return true;
  const msg = String(e.message ?? '').toLowerCase();
  return (
    e.status === 403 &&
    (msg.includes('tài khoản đang bị tạm khóa') ||
      msg.includes('tài khoản giáo viên đã bị khóa') ||
      msg.includes('chờ xóa 72 giờ'))
  );
}

/** P3 GLOBAL_CONTEST_LOCK: câu hỏi đang nằm trong phòng thi mở — khóa lời giải & AI trên mọi tài khoản. */
export function isGlobalContestLockedError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as ErrorLikeV99;
  return e.code === 'GLOBAL_CONTEST_ANSWER_LOCKED';
}

/** KEY-10 Signed Video Stream: token quá 10 phút hoặc gói vừa bị thu hồi (entitlement_ver++). */
export function isVideoEntitlementMismatchError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as ErrorLikeV99;
  return e.code === 'ENTITLEMENT_VER_MISMATCH' || e.code === 'VIDEO_TOKEN_EXPIRED';
}

/** Cổng P1 trên Mobile: tước bỏ tuyệt đối mọi query nhạy cảm (ownerToken, sessionToken) khỏi URL trước khi mở hoặc fetch. */
export function sanitizeOutboundUrlNoQueryTokens(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.delete('ownerToken');
    parsed.searchParams.delete('sessionToken');
    return parsed.toString();
  } catch {
    return rawUrl.replace(/([?&])(ownerToken|sessionToken)=[^&]*(&|$)/g, (_m, p1, _k, p3) =>
      p3 === '&' ? p1 : '',
    );
  }
}

export function maskEmailForTeacherMobileView(email: string | null | undefined): string | null {
  if (!email) return null;
  const t = email.trim();
  const at = t.indexOf('@');
  if (at <= 0) return '***';
  return `${t[0]}***${t.slice(at)}`;
}

export function blindAttemptCodeMobileTA(attemptId: number): string {
  return `#ATT-${String(Math.abs(Math.trunc(attemptId))).padStart(4, '0')}`;
}

export function validateGuestClaimPinMobile(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}

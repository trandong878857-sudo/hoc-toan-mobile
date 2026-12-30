// ==============================================================================
// v10.4-W3 (HS-10 / P0-8): Khóa cứng ẩn 100% giá tiền VNĐ, nút mua gói & mã VietQR/SePay trên Mobile APK
// ==============================================================================
export const MOBILE_HIDE_COMMERCE = true;
export const MOBILE_COMMERCE_NOTICE =
  'Ứng dụng di động chỉ dành cho học tập và luyện đề — không hiển thị học phí hay giao dịch thanh toán trong ứng dụng.';

import { sanitizeOutboundUrlNoQueryTokens } from './securityContractV99';
import { applyMobileLibraryPrefsToResponse, getMobileBankVideoFilter } from './todaySyncApi';
// Client gọi API server Học Toán Online: một endpoint duy nhất POST /actions.
import AsyncStorage from '@react-native-async-storage/async-storage';
// Body {action, args, actionCallId}, header x-request-id. Retry tối đa 3 lần
// chỉ khi retrySafe; không retry 400/401/403/404/409/413/415/422; backoff cấp
// số nhân nền 1s, trần tổng delay 10s (kể cả retryAfterMs); mỗi attempt
// timeout 15s. Lỗi mạng/502/503/504 chỉ tự retry khi caller bật
// retryOnNetworkError (action chỉ đọc) — action gửi OTP/đăng nhập/đăng xuất
// KHÔNG tự retry vì server chưa khử trùng lặp theo actionCallId, retry có
// thể gửi trùng email hoặc hủy mã cũ. Kiểu dữ liệu GĐ 1 theo rn-api-inventory.md.
const API_BASE = 'https://hocgihocdi.online';

export class ApiError extends Error {
  status: number;
  code?: string;
  retrySafe: boolean;
  retryAfterMs?: number;

  constructor(
    message: string,
    opts: { status: number; code?: string; retrySafe?: boolean; retryAfterMs?: number },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = opts.status;
    this.code = opts.code;
    this.retrySafe = opts.retrySafe ?? false;
    this.retryAfterMs = opts.retryAfterMs;
  }
}

function newActionCallId(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${Math.random()
    .toString(36)
    .slice(2, 10)}`;
}

const NO_RETRY_STATUS = new Set([400, 401, 403, 404, 409, 413, 415, 422]);
const RETRYABLE_PROXY_STATUS = new Set([502, 503, 504]);
const REQUEST_TIMEOUT_MS = 15_000;
const AI_REQUEST_TIMEOUT_MS = 30_000;
const MAX_RETRY_DELAY_MS = 10_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

type ErrorBody = {
  data?: unknown;
  error?: string;
  code?: string;
  retrySafe?: boolean;
  retryAfterMs?: number;
};

export type CallActionOptions = {
  retryOnNetworkError?: boolean;
  signal?: AbortSignal;
};

// Phiên nhân sự trên bản APK mới xác thực qua Authorization: Bearer
// (không gửi Cookie). Học sinh dùng args.sessionToken / args.accessCode.
let ownerCookieToken: string | null = null;
export function setOwnerCookieToken(token: string | null): void {
  ownerCookieToken = token;
}

/**
 * K1 (2.C): Chuyển thông báo lỗi hạ tầng có thuật ngữ kỹ thuật (CSRF, Origin, Referer,
 * Sec-Fetch-Site, X-Requested-With, X-Request-Id...) sang tiếng Việt thân thiện cho học sinh.
 */
export function sanitizeMobileInfraErrorMessage(rawMessage: string | null | undefined, code?: string): string {
  const trimmed = String(rawMessage ?? '').trim();
  const upperCode = String(code ?? '').trim().toUpperCase();
  if (
    upperCode.startsWith('CSRF_') ||
    /\b(csrf|origin|referer|sec-fetch-site|x-requested-with|x-request-id)\b/i.test(trimmed)
  ) {
    return 'Phiên kết nối cần làm mới. Hãy thử lại hoặc đăng nhập lại để tiếp tục học.';
  }
  if (upperCode === 'AMBIGUOUS_CREDENTIALS' || upperCode === 'MALFORMED_CREDENTIAL') {
    return 'Phiên đăng nhập chưa đồng bộ. Hãy đăng xuất rồi đăng nhập lại.';
  }
  return trimmed || 'Không thể kết nối máy chủ lúc này. Hãy thử lại.';
}

// Kiểm tra lỗi phiên đăng nhập hết hạn / không hợp lệ theo cả HTTP 401 lẫn thông điệp lỗi
// (đảm bảo tương thích kể cả khi máy chủ cũ trả HTTP 400/500 kèm chuỗi thông báo tiếng Việt).
export function isSessionExpiredMessage(message: string | null | undefined): boolean {
  const lower = String(message ?? '').toLowerCase();
  if (!lower) return false;
  return (
    lower.includes('phiên đăng nhập đã hết hạn') ||
    lower.includes('phiên đăng nhập đã bị thu hồi') ||
    lower.includes('phiên không hợp lệ') ||
    lower.includes('phiên hết hạn') ||
    lower.includes('phiên giáo viên đã hết hạn') ||
    lower.includes('phiên giáo viên đã bị thu hồi') ||
    lower.includes('mã học sinh không đúng') ||
    lower.includes('chưa đăng nhập') ||
    lower.includes('hãy đăng nhập trước') ||
    lower.includes('không tìm thấy hồ sơ học sinh cho phiên đăng nhập này')
  );
}

export function isSessionExpiredError(err: unknown): boolean {
  if (err instanceof ApiError) {
    if (err.status === 401) return true;
    return isSessionExpiredMessage(err.message);
  }
  if (err instanceof Error) {
    return isSessionExpiredMessage(err.message);
  }
  return false;
}

const AUTH_FLOW_ACTIONS = new Set([
  'loginStudentWithPassword',
  'registerStudent',
  'requestEmailLoginCode',
  'verifyEmailLoginCode',
  'requestPasswordReset',
  'resetPasswordWithCode',
  'studentLogout',
  'loginTeacherWithPassword',
  'requestTeacherLoginCode',
  'verifyTeacherLoginCode',
  'registerTeacher',
  'teacherLogout',
]);

let sessionExpiredHandler: ((err: ApiError) => void) | null = null;
export function registerSessionExpiredHandler(fn: ((err: ApiError) => void) | null): void {
  sessionExpiredHandler = fn;
}

export type StudentCredsInput = {
  sessionToken?: string;
  accessCode?: string;
  token?: string;
};

/**
 * Chuẩn hóa thông tin xác thực học sinh cho mọi action phía học sinh:
 * - Token phiên email/mật khẩu (>= 20 ký tự) -> `{ sessionToken }`
 * - Mã học sinh ngắn (< 20 ký tự) -> `{ accessCode }`
 * Không bao giờ truyền nhầm khóa `{ token }` hoặc gửi chuỗi rỗng.
 */
export function buildStudentCreds(
  input: string | StudentCredsInput | null | undefined,
): { sessionToken?: string; accessCode?: string } {
  if (!input) return {};
  if (typeof input === 'string') {
    const trimmed = input.trim();
    if (!trimmed) return {};
    return trimmed.length >= 20 ? { sessionToken: trimmed } : { accessCode: trimmed };
  }
  const rawSession = input.sessionToken?.trim();
  if (rawSession) {
    return rawSession.length >= 20 ? { sessionToken: rawSession } : { accessCode: rawSession };
  }
  const rawCode = input.accessCode?.trim();
  if (rawCode) {
    return rawCode.length >= 20 ? { sessionToken: rawCode } : { accessCode: rawCode };
  }
  const rawToken = input.token?.trim();
  if (rawToken) {
    return rawToken.length >= 20 ? { sessionToken: rawToken } : { accessCode: rawToken };
  }
  return {};
}

export async function callAction<T>(
  action: string,
  args: Record<string, unknown> = {},
  opts?: CallActionOptions,
): Promise<T> {
  const actionCallId = newActionCallId();
  const canRetryNetwork = opts?.retryOnNetworkError ?? false;
  const teacherArgToken =
    !ownerCookieToken &&
    typeof args.teacherToken === 'string' &&
    /^[0-9a-f]{64}$/i.test(args.teacherToken.trim())
      ? args.teacherToken.trim()
      : null;
  const staffBearerToken = ownerCookieToken || teacherArgToken;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), /scan|paper|socratic|ai|diagnos|hint|quick|tutor/i.test(action) ? AI_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS);
    const onExternalAbort = () => controller.abort();
    opts?.signal?.addEventListener('abort', onExternalAbort);
    if (opts?.signal?.aborted) controller.abort();
    try {
      const res = await fetch(`${API_BASE}/actions`, {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'content-type': 'application/json',
          'x-request-id': actionCallId,
          'x-hghd-client': 'mobile',
          ...(staffBearerToken ? { authorization: `Bearer ${staffBearerToken}` } : {}),
        },
        body: JSON.stringify({ action, args, actionCallId }),
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => null)) as ErrorBody | null;
      if (!res.ok || body?.error) {
        const status = res.status || 500;
        const rawErrMsg = body?.error ?? `Lỗi máy chủ (${status}). Hãy thử lại.`;
        const errMsg = sanitizeMobileInfraErrorMessage(rawErrMsg, body?.code);
        const expired = status === 401 || isSessionExpiredMessage(rawErrMsg);
        const apiErr = new ApiError(errMsg, {
          status: expired ? 401 : status,
          code: body?.code,
          retrySafe:
            expired || NO_RETRY_STATUS.has(status)
              ? false
              : (body?.retrySafe ?? (canRetryNetwork && RETRYABLE_PROXY_STATUS.has(status))),
          retryAfterMs: body?.retryAfterMs,
        });
        if (expired && !AUTH_FLOW_ACTIONS.has(action)) {
          sessionExpiredHandler?.(apiErr);
        }
        throw apiErr;
      }
      if (body === null || !('data' in body)) {
        throw new ApiError('Phản hồi máy chủ không hợp lệ. Hãy kiểm tra lại kết nối mạng.', {
          status: res.status,
          retrySafe: false,
        });
      }
      return body.data as T;
    } catch (err) {
      if (opts?.signal?.aborted) throw err;
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      const apiErr =
        err instanceof ApiError
          ? err
          : new ApiError(
              isTimeout
                ? 'Kết nối quá thời gian chờ. Hãy thử lại.'
                : 'Không có mạng. Hãy kiểm tra kết nối rồi thử lại.',
              { status: 0, retrySafe: canRetryNetwork },
            );
      const serverWait = Math.max(0, apiErr.retryAfterMs ?? 0);
      if (!apiErr.retrySafe || attempt === 3 || serverWait > MAX_RETRY_DELAY_MS) {
        throw apiErr;
      }
      const base = Math.min(1000 * 2 ** (attempt - 1), MAX_RETRY_DELAY_MS);
      const jitter = Math.floor(Math.random() * 250);
      await sleep(Math.min(base + serverWait + jitter, MAX_RETRY_DELAY_MS));
    } finally {
      clearTimeout(timer);
      opts?.signal?.removeEventListener('abort', onExternalAbort);
    }
  }
  throw new ApiError('Không gọi được máy chủ. Hãy thử lại.', { status: 0 });
}

/** Chuyển đường dẫn tương đối `/media/...` thành URL đầy đủ. */
export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  const driveMatch =
    /drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,60})/.exec(trimmed) ||
    /[?&]id=([A-Za-z0-9_-]{20,60})/.exec(trimmed);
  if (driveMatch && trimmed.includes('drive.google.com')) {
    return `${API_BASE}/api/media/drive-mp4/${driveMatch[1]}`;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${API_BASE}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

// ============================================================================
// 1. AUTH HỌC SINH & VÀO LỚP (rn-api-inventory.md §1)
// ============================================================================

export type StudentSummary = {
  id: number;
  name: string;
  className?: string | null;
  email: string | null;
  hasPassword: boolean;
  grade?: string | null;
  province?: string | null;
  schoolName?: string | null;
};

export type LoginResult = { sessionToken: string; student: StudentSummary };

export type LoginMethod = 'email_code' | 'access_code' | 'password';
export type DeviceType = 'phone' | 'tablet' | 'computer' | 'unknown';

export async function loginStudentWithPassword(
  email: string,
  password: string,
): Promise<LoginResult> {
  return callAction<LoginResult>('loginStudentWithPassword', { email, password });
}

export async function registerStudent(input: {
  name: string;
  email: string;
  password: string;
  grade: '10' | '11' | '12';
  province?: string;
  schoolName?: string;
}): Promise<LoginResult> {
  return callAction<LoginResult>('registerStudent', {
    name: input.name.trim(),
    email: input.email.trim(),
    password: input.password,
    grade: input.grade,
    province: input.province?.trim() || undefined,
    schoolName: input.schoolName?.trim() || undefined,
  });
}

export async function requestEmailLoginCode(
  email: string,
): Promise<{ ok: boolean; expiresAt: string; delivery: 'queued' | 'unavailable' }> {
  return callAction('requestEmailLoginCode', { email });
}

export async function verifyEmailLoginCode(email: string, code: string): Promise<LoginResult> {
  return callAction<LoginResult>('verifyEmailLoginCode', { email, code });
}

export async function requestPasswordReset(
  email: string,
): Promise<{ ok: boolean; expiresAt: string; delivery: 'queued' | 'unavailable' }> {
  return callAction('requestPasswordReset', { email, audience: 'student' });
}

export async function resetPasswordWithCode(
  email: string,
  code: string,
  newPassword: string,
): Promise<{
  sessionToken: string;
  account: { kind: 'teacher' | 'student'; id: number; name: string; email: string | null };
}> {
  return callAction('resetPasswordWithCode', { email, code, newPassword, audience: 'student' });
}

export async function setStudentPassword(
  sessionToken: string,
  newPassword: string,
): Promise<{ ok: boolean }> {
  return callAction('setStudentPassword', { sessionToken, newPassword });
}

export async function studentLogout(sessionToken: string): Promise<{ ok: boolean }> {
  return callAction<{ ok: boolean }>('studentLogout', { sessionToken });
}

export async function deleteStudentAccount(
  sessionToken: string,
  currentPassword?: string,
): Promise<{ ok: boolean }> {
  return callAction<{ ok: boolean }>('deleteStudentAccount', {
    sessionToken,
    currentPassword: currentPassword || undefined,
  });
}

export async function logStudentLogin(
  sessionToken: string,
  method: LoginMethod,
  device?: {
    deviceType?: DeviceType;
    deviceLabel?: string;
    userAgent?: string;
    timezone?: string;
    locationHint?: string;
  },
): Promise<{ ok: boolean }> {
  return callAction('logStudentLogin', { sessionToken, method, device });
}

export type ClassLookupResult = {
  found: boolean;
  course: { id: number; title: string; grade: string; teacherName: string } | null;
};

export async function getClassByCode(
  classCode: string,
  signal?: AbortSignal,
): Promise<ClassLookupResult> {
  return callAction('getClassByCode', { classCode }, { retryOnNetworkError: true, signal });
}

export async function requestClassJoin(
  sessionToken: string,
  classCode: string,
): Promise<{ status: 'pending' | 'approved'; courseTitle: string; teacherName: string }> {
  return callAction('requestClassJoin', { sessionToken, classCode });
}

export type MyClassItem = {
  courseId: number;
  title: string;
  grade: string;
  classCode: string;
  teacherName: string;
  status: 'pending' | 'approved';
  joinedAt: string;
};

export async function listMyClasses(
  sessionToken: string,
  signal?: AbortSignal,
): Promise<{ classes: MyClassItem[] }> {
  return callAction('listMyClasses', { sessionToken }, { retryOnNetworkError: true, signal });
}

// ============================================================================
// 2. HỒ SƠ & TỔNG QUAN (rn-api-inventory.md §6)
// ============================================================================

export type StudentGrade = '10' | '11' | '12';
export type StudentPurpose = 'midterm' | 'final' | 'exam' | 'reference';
export type ExamInterest = 'tn' | 'vact' | 'dgnl' | 'hsca' | 'sat';

export type StudentProfile = {
  grade: string;
  latestMathScore: number | null;
  province: string;
  schoolName: string;
  purpose: string;
  examInterests: string[];
  profileCompleted: boolean;
  // Khảo sát đầu vào Step 2 (migration 0059) — server cũ có thể thiếu.
  recentMathScore?: number | null;
  recentMathScoreLabel?: string;
  academicTier?: string;
  academicTierLabel?: string;
  strongDomains?: string[];
  weakDomains?: string[];
  intakeCompleted?: boolean;
  intakeAiNote?: string;
  // Hồ sơ cam kết 3 tab (migration 0066)
  commitmentCompleted?: boolean;
  targetMathScore?: number | null;
  currentAlgebraCode?: string;
  currentGeometryCode?: string;
  progressAnchoredAt?: string | null;
  upcomingExamKind?: string;
  upcomingExamDate?: string;
  examDateConfirmedTerm?: string;
  // Kiến trúc 4 tầng & Chế độ luyện đề thuần (migration 0077)
  effectiveTier?: EffectiveStudentTier;
  learningMode?: StudentLearningMode;
  entitlements?: StudentEntitlements;
};

export type EffectiveStudentTier =
  | 'free'
  | 'exam_only'
  | 'exam_pro'
  | 'self_paced_plus'
  | 'class_full';

export type StudentLearningMode = 'exam_only' | 'roadmap';

export type StudentEntitlements = {
  skipMandatoryCommitment: boolean;
  skipMandatoryExamDate: boolean;
  hideBlueprintPrompt: boolean;
  showTodayTab: boolean;
  showVideoTab: boolean;
  showAskTab: boolean;
  showClassTab: boolean;
  allowSimilarBankDrill: boolean;
  allowAiSimilarGen: boolean;
};

export type StudentDashboardResponse = {
  student: StudentSummary & { province: string; schoolName: string };
  profile: StudentProfile;
  enrolled: boolean;
  // Lưu ý: score & maxScore là hundredths (chia 100 khi hiển thị bằng formatHundredths).
  scores: {
    id: number;
    testName: string;
    score: number;
    maxScore: number;
    takenOn: string;
    weakTopic: string;
  }[];
  attempts: {
    id: number;
    lessonId: number;
    lessonTitle: string;
    courseTitle: string;
    score: number;
    total: number;
    createdAt: string;
  }[];
  weakTopics: { topic: string; wrong: number; total: number }[];
  recommendations: {
    courseId: number;
    courseTitle: string;
    lessonId: number;
    lessonTitle: string;
    topic: string;
  }[];
  analyses: unknown[];
};

export async function getStudentDashboardBySession(
  sessionToken: string,
  signal?: AbortSignal,
): Promise<StudentDashboardResponse> {
  return callAction<StudentDashboardResponse>(
    'getStudentDashboardBySession',
    { sessionToken },
    { retryOnNetworkError: true, signal },
  );
}

export async function saveStudentProfile(
  sessionToken: string,
  input: {
    grade: StudentGrade;
    latestMathScore: number | null;
    province?: string;
    schoolName?: string;
    purpose: StudentPurpose;
    examInterests?: ExamInterest[];
  },
): Promise<{ ok: boolean; profile: StudentProfile }> {
  return callAction('saveStudentProfile', { sessionToken, ...input });
}

export async function updateMySchoolProfile(
  sessionToken: string,
  province: string,
  schoolName: string,
): Promise<{ ok: boolean; province: string; schoolName: string }> {
  return callAction('updateMySchoolProfile', { sessionToken, province, schoolName });
}

// ============================================================================
// 3. KHÓA HỌC / BÀI HỌC / QUIZ / MÃ KÍCH HOẠT (rn-api-inventory.md §2, §4.1, §5)
// ============================================================================

export type WorkspaceCourse = {
  id: number;
  title: string;
  grade: string;
  description: string;
  // KHÔNG hiển thị priceVnd trên bản app native (Apple 3.1.1).
  priceVnd: number;
  status: 'draft' | 'published';
  lessonCount: number;
  questionCount: number;
  hasVideo: boolean;
  updatedAt: string;
  classCode: string | null;
  autoApprove: boolean;
  teacherName: string;
  productKind?: 'tripwire_pack' | 'exam_pack' | 'course_2tier';
  targetSegment?: string;
  hasFourStepContent?: boolean;
};

export type WorkspaceResponse = {
  isOwner: boolean;
  teacher: { id: number; name: string; email: string; status: string } | null;
  courses: WorkspaceCourse[];
  pendingOrders: number;
  paymentInstructions: string;
};

export async function getWorkspace(signal?: AbortSignal): Promise<WorkspaceResponse> {
  return callAction<WorkspaceResponse>('getWorkspace', {}, { retryOnNetworkError: true, signal });
}

export type CourseLessonQuestion = {
  id: number;
  prompt: string;
  options: string[];
  topic: string;
  position: number;
};

export type CourseLesson = {
  id: number;
  title: string;
  summary: string;
  durationMinutes: number;
  // URL ký hết hạn sau 3600s; null khi khóa đang locked hoặc không có video.
  videoUrl: string | null;
  position: number;
  hasVideo: boolean;
  questions: CourseLessonQuestion[];
};

export type CourseDetailResponse = {
  course: {
    id: number;
    title: string;
    grade: string;
    description: string;
    priceVnd: number;
    status: 'draft' | 'published';
  };
  locked: boolean;
  enrolled: boolean;
  requiresActivation: boolean;
  paymentInstructions: string;
  bankConfigured: boolean;
  hasFourStepContent?: boolean;
  lessons: CourseLesson[];
  quizAttempts: { lessonId: number; score: number; total: number; createdAt: string }[];
};

export async function getCourse(
  id: number,
  sessionToken: string,
  signal?: AbortSignal,
): Promise<CourseDetailResponse> {
  return callAction<CourseDetailResponse>(
    'getCourse',
    { id, sessionToken },
    { retryOnNetworkError: true, signal },
  );
}

export type AdaptiveResultInfo = {
  questionSource: 'bank' | 'library' | 'lesson';
  selectedOption: string | null;
  isRapidGuess: boolean;
  knowledgeCodes: string[];
  distractorReason: {
    option: string;
    reason: string;
    misconception: string;
  } | null;
  diagnosis?: {
    questionType: 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';
    title: string;
    reason: string;
    summary?: string;
    misconception: string;
    hint: string;
    errorCode: string;
    wrongStatements: Array<{
      index: number;
      letter: string;
      submitted: string;
      expected: string;
      reason: string;
    }>;
  } | null;
  prerequisiteLabel?: string;
  formulaSummaryTex: string;
  drill: {
    questionId: number;
    promptTex: string;
    options: string[];
    difficultyLevel: number;
  }[];
};

export type SubmitQuizResult = {
  score: number;
  total: number;
  saved: boolean;
  results: {
    questionId: number;
    selectedIndex: number;
    correctIndex: number;
    correct: boolean;
    explanation: string;
    adaptive?: AdaptiveResultInfo;
  }[];
};

export async function submitQuiz(
  sessionToken: string,
  lessonId: number,
  answers: number[],
  timeSpentMsPerQuestion?: number[],
): Promise<SubmitQuizResult> {
  return callAction<SubmitQuizResult>('submitQuiz', {
    sessionToken,
    lessonId,
    answers,
    ...(timeSpentMsPerQuestion ? { timeSpentMsPerQuestion } : {}),
  });
}

export async function listMyEnrollments(
  sessionToken: string,
  signal?: AbortSignal,
): Promise<{ courseIds: number[] }> {
  return callAction('listMyEnrollments', { sessionToken }, { retryOnNetworkError: true, signal });
}

export async function redeemActivationCode(
  sessionToken: string,
  courseId: number,
  code: string,
): Promise<{ ok: true; courseTitle: string }> {
  return callAction('redeemActivationCode', { sessionToken, courseId, code });
}

// ============================================================================
// 4. THƯ VIỆN ĐỀ & HÌNH TIKZ (rn-api-inventory.md §3)
// ============================================================================

export type ExamQuestionType = 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';

export type ExamLibrarySummary = {
  id: number;
  title: string;
  examType: string;
  school: string;
  province: string;
  schoolYear: string;
  status: 'draft' | 'published';
  visibility?: 'public' | 'pending_public' | 'private';
  questionCount: number;
  subjects: string[];
  isFork: boolean;
  createdAt: string;
  updatedAt: string;
  grade: '10' | '11' | '12' | null;
  levels: number[];
  attemptCount: number;
  // Lưu ý: bestScore đã là thang 10 (dùng formatTenScale, KHÔNG chia 100).
  bestScore: number | null;
  lessonSummary: string | null;
  // Xếp hạng đề (examRanking) + gợi ý/mở khóa mềm — server cũ có thể thiếu.
  difficulty?: number;
  difficultyLabel?: string;
  lengthLabel?: string;
  rankScore?: number;
  group?: 'standard' | 'outline' | 'specialized';
  statusLabel?: 'Đã đạt' | 'Nên làm lại' | null;
  alreadyPassed?: boolean;
  needsRetry?: boolean;
  recommendedForYou?: boolean;
  readinessCheck?: { suggestWarmup: boolean; warmupHint: string; locked: false };
  allowJumpToAdvanced?: boolean;
  outlineProgress?: {
    completedCount: number;
    totalCount: number;
    attemptedCount: number;
    progress: number;
    chunkSize: number;
    totalChunks: number;
    nextChunkIndex: number;
    unlockedChunkIndex: number;
    allowJumpToAdvanced: true;
  } | null;
};

export type DailyRecommendationCard = {
  slot: 'warmup' | 'level' | 'standard';
  kind: string;
  title: string;
  reason: string;
  examId: number;
  examTitle: string;
  chunkSize: 5 | 10 | null;
  questionCount: number;
  difficultyLabel: string;
  lengthLabel: string;
  rankScore: number;
  statusLabel: 'Đã đạt' | 'Nên làm lại' | null;
};

export type ExamLibraryListResponse = {
  canManage: boolean;
  isOwner?: boolean;
  exams: ExamLibrarySummary[];
  dailyRecommendations?: DailyRecommendationCard[];
  targetDifficultyTier?: string | null;
  totalExams?: number;
  hasMore?: boolean;
  facets: {
    provinces: string[];
    schools: { province: string; school: string }[];
    schoolYears: string[];
    examTypes: string[];
  };
  allProvinces: string[];
  catalogSchools: { province: string; school: string }[];
  myProvince: string;
  mySchool: string;
  levelInfo: {
    band: string;
    bandScore: number | null;
    bandSource: 'profile' | 'proxy';
    capLevel: number;
    unlockedMaxLevel: number;
    leveledUp: { from: number; to: number; correctRate: number; total: number } | null;
  } | null;
};

export async function listExamLibrary(
  sessionToken: string,
  signal?: AbortSignal,
): Promise<ExamLibraryListResponse> {
  // Tải 1 lần để lọc cục bộ ở client. limit lớn vì server mặc định
  // phân trang học sinh 12 đề/trang (không gửi limit chỉ nhận 12 đề).
  /* MOBILE_LIB_PREFS_PIPE */
  const raw = await callAction<ExamLibraryListResponse>(
    'listExamLibrary',
    { sessionToken, limit: 1000, offset: 0 },
    { retryOnNetworkError: true, signal },
  );
  return applyMobileLibraryPrefsToResponse(raw);
}

/** Danh sách công khai cho khách chưa đăng nhập: chỉ trả các đề đã xuất bản và được Admin duyệt Công khai. */
export async function listPublicExamLibrary(
  signal?: AbortSignal,
): Promise<ExamLibraryListResponse> {
  return callAction<ExamLibraryListResponse>(
    'listExamLibrary',
    { limit: 1000, offset: 0, includePastTerms: true },
    { retryOnNetworkError: true, signal },
  );
}

export type ExamLibraryQuestion = {
  id: number;
  position: number;
  questionType: ExamQuestionType;
  level: number;
  promptTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  notes: string;
  section: string;
  sharedStemTex: string;
  bankQuestionId: number | null;
};

export type ExamLibraryItemResponse = {
  canManage: boolean;
  isOwner?: boolean;
  exam: {
    id: number;
    title: string;
    examType: string;
    school: string;
    province: string;
    schoolYear: string;
    status: string;
    visibility?: 'public' | 'pending_public' | 'private';
    shareCode: string | null;
    isFork: boolean;
    createdAt: string;
    updatedAt: string;
  } | null;
  subjects: string[];
  questions: ExamLibraryQuestion[];
};

export async function getExamLibraryItem(
  id: number,
  sessionToken: string,
  signal?: AbortSignal,
): Promise<ExamLibraryItemResponse> {
  return callAction<ExamLibraryItemResponse>(
    'getExamLibraryItem',
    { id, sessionToken },
    { retryOnNetworkError: true, signal },
  );
}

export async function getTikzImage(
  code: string,
  signal?: AbortSignal,
): Promise<{ url: string | null }> {
  return callAction('getTikzImage', { code }, { retryOnNetworkError: true, signal });
}

export async function getOrCreateSelfServiceExamLink(
  libraryExamId: number,
): Promise<{ linkId: number; token: string }> {
  return callAction('getOrCreateSelfServiceExamLink', { libraryExamId });
}

// ============================================================================
// 5. VIDEO, NHIỆM VỤ, LÀM TIẾP & GỢI Ý LUYỆN (rn-api-inventory.md §2.2, §2.3)
// ============================================================================

export type MobileCasioVideoItem = {
  id: number;
  code: string;
  topic: string;
  badge: string;
  title: string;
  video580Url: string | null;
  video880Url: string | null;
  showOnStorefront?: boolean;
  sortOrder?: number;
};

export type SolutionVideoListResponseV37 = {
  videos: SolutionVideo[];
  casioVideos?: MobileCasioVideoItem[];
  totalVideoCount?: number;
  casioClipCount?: number;
};

export type SolutionVideo = {
  id: number;
  title: string;
  kind: 'solution' | 'lesson' | 'exam_prep' | 'vact' | 'hsca' | 'sat';
  track: string;
  summary: string;
  questionTex: string;
  lessonId: number | null;
  grade: string | null;
  lessonTitle: string | null;
  visibility: 'public' | 'private';
  bankQuestionId: number | null;
  // URL ký hết hạn sau 3600s hoặc URL YouTube/Vimeo ngoài.
  url: string | null;
  likeCount: number;
  createdAt: string;
};

export type CasioAccessTier = 'storefront' | 'free_member' | 'plus';

export type CasioSkillItem = {
  id: number;
  code: string;
  topic: string;
  badge: string;
  title: string;
  grade?: number | null;
  chapterNumber?: number | null;
  accessTier?: CasioAccessTier;
  locked?: boolean;
  lockReason?: 'login_required' | 'plus_required' | null;
  unlockedToday?: boolean;
  previewStepTex?: string;
  anchorQuestionId: number | null;
  promptTex: string;
  steps580Tex: string;
  steps880Tex: string;
  keys580: string[];
  keys880: string[];
  expectedTex: string;
  tipTex: string;
  videoId: number | null;
  videoTitle: string | null;
  videoUrl: string | null;
  calculatorsJson?: string;
  certaintyLevel?: 'exact' | 'heuristic_warning';
  disclaimerShort?: string;
  disclaimerTex?: string;
  showOnStorefront: boolean;
  sortOrder: number;
  createdByTeacherId: number | null;
  linkedQuestionCount: number;
  updatedAt: string;
};

export type CasioTwinVideoItem = {
  id: number;
  code: string;
  topic: string;
  badge: string;
  title: string;
  promptTex: string;
  expectedTex: string;
  tipTex: string;
  steps580Tex: string;
  steps880Tex: string;
  keys580: string[];
  keys880: string[];
  video580Url: string | null;
  video880Url: string | null;
  showOnStorefront: boolean;
  sortOrder: number;
  updatedAt: string;
};

export type CourseLessonVideoItem = {
  id: number;
  courseId: number;
  courseTitle: string;
  grade: string;
  title: string;
  summary: string;
  url: string;
  updatedAt: string;
};

export type UnifiedVideoLibraryResponse = {
  videos: SolutionVideo[];
  casioVideos?: CasioTwinVideoItem[];
  courseLessonVideos?: CourseLessonVideoItem[];
  totalVideoCount?: number;
  casioClipCount?: number;
};

export type CasioSkillsCatalogResponse = {
  skills: CasioSkillItem[];
  isOwner: boolean;
  viewerTeacherId: number | null;
  viewerRole?: 'guest' | 'student_free' | 'student_plus' | 'teacher' | 'owner';
  remainingFreeUnlocksToday?: number;
  freeCasioPlusUnlocksPerDay?: number;
  lockAdvancedCasio?: boolean;
};

export async function listCasioSkills(
  opts?: {
    storefrontOnly?: boolean;
    grade?: number;
    codes?: string[];
    teacherToken?: string;
    sessionToken?: string;
    accessCode?: string;
  },
  signal?: AbortSignal,
): Promise<CasioSkillsCatalogResponse> {
  const { sessionToken, accessCode, ...rest } = opts ?? {};
  const payload =
    sessionToken || accessCode
      ? { ...rest, ...buildStudentCreds({ sessionToken, accessCode }) }
      : rest;
  return callAction('listCasioSkills', payload, { retryOnNetworkError: true, signal });
}

export async function unlockCasioSkillForToday(input: {
  sessionToken?: string;
  accessCode?: string;
  code: string;
}): Promise<{
  unlocked: boolean;
  alreadyUnlocked: boolean;
  used: number;
  limit: number;
  remaining: number;
  code: string;
}> {
  const { sessionToken, accessCode, code } = input;
  return callAction('unlockCasioSkillForToday', {
    code,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export async function listSolutionVideos(
  signal?: AbortSignal,
): Promise<UnifiedVideoLibraryResponse> {
  return callAction('listSolutionVideos', {}, { retryOnNetworkError: true, signal });
}

export type VideoCatalogItemMobile = {
  cardKey: string;
  cardKind: 'solution_video' | 'course_lesson' | 'casio_twin';
  id: number;
  title: string;
  kind: 'solution' | 'lesson' | 'casio' | 'exam_prep' | 'vact' | 'hsca' | 'sat';
  grade: '10' | '11' | '12' | 'unassigned';
  gradeLabel: string;
  chapterTitle: string;
  lessonId: number | null;
  lessonTitle: string | null;
  courseId: number | null;
  courseTitle: string | null;
  examTrack: string;
  track: string;
  durationSec: number | null;
  visibility: 'public' | 'private';
  accessBadge: string;
  locked: boolean;
  streamUrl: string | null;
  summary: string;
  questionTex: string;
  bankQuestionId: number | null;
  questionCode: string | null;
  likeCount: number;
  watched: boolean;
  completed: boolean;
  saved: boolean;
  liked: boolean;
  ownerId: number;
  canEdit: boolean;
  createdAt: string;
};

export type VideoCatalogQueryResponseMobile = {
  items: VideoCatalogItemMobile[];
  totalFiltered: number;
  totalCardsInScope: number;
  totalClipsInScope: number;
  publicCardCount: number;
  publicClipCount: number;
  privateCardCount: number;
  isStaffFullCatalog: boolean;
  page: number;
  limit: number;
  totalPages: number;
  hasMore: boolean;
};

export function toSolutionVideoFromCatalogItem(item: VideoCatalogItemMobile): SolutionVideo {
  return {
    id: item.id,
    title: item.title,
    kind: item.kind === 'casio' ? 'solution' : item.kind,
    track: item.track || item.gradeLabel || '',
    summary: item.summary ?? '',
    questionTex: item.questionTex ?? '',
    lessonId: item.lessonId,
    grade: item.grade === 'unassigned' ? null : item.grade,
    lessonTitle: item.lessonTitle,
    visibility: item.visibility,
    bankQuestionId: item.bankQuestionId,
    url: item.streamUrl,
    likeCount: item.likeCount ?? 0,
    createdAt: item.createdAt,
  };
}

export async function queryVideoCatalogMobile(
  input: {
    page?: number;
    limit?: number;
    videoId?: number;
    kind?: 'all' | 'solution' | 'lesson' | 'casio' | 'exam_prep' | 'vact' | 'hsca' | 'sat';
    grade?: 'all' | '10' | '11' | '12' | 'unassigned';
    visibilityScope?: 'all' | 'public' | 'private';
    q?: string;
    sortBy?: 'newest' | 'oldest' | 'title_asc' | 'title_desc' | 'duration_asc' | 'duration_desc' | 'syllabus_order';
    teacherToken?: string;
    sessionToken?: string;
    accessCode?: string;
  } = {},
  signal?: AbortSignal,
): Promise<VideoCatalogQueryResponseMobile> {
  const { sessionToken, accessCode, ...rest } = input;
  const payload =
    sessionToken || accessCode
      ? { ...rest, ...buildStudentCreds({ sessionToken, accessCode }) }
      : rest;
  return callAction<VideoCatalogQueryResponseMobile>('queryVideoCatalog', payload, {
    retryOnNetworkError: true,
    signal,
  });
}


export type VideoMark = { videoId: number; liked: boolean; saved: boolean };

export async function getMyVideoMarks(
  sessionToken: string,
  signal?: AbortSignal,
): Promise<{ marks: VideoMark[] }> {
  return callAction('getMyVideoMarks', { sessionToken }, { retryOnNetworkError: true, signal });
}

export async function setVideoMark(
  sessionToken: string,
  videoId: number,
  patch: { liked?: boolean; saved?: boolean },
): Promise<VideoMark & { likeCount: number }> {
  return callAction('setVideoMark', { sessionToken, videoId, ...patch });
}

export async function recordVideoProgress(
  sessionToken: string,
  videoId: number,
  completed = false,
): Promise<{ ok: boolean; tasksCompleted: number }> {
  // Lưu ý: mỗi lần gọi tăng watchCount thêm 1 — chỉ gọi 1 lần khi bắt đầu xem,
  // và gọi lại với completed: true khi học sinh bấm "Đã xem xong".
  return callAction('recordVideoProgress', { sessionToken, videoId, completed });
}

export type StudentTaskAssignment = {
  assignmentId: number;
  taskId: number;
  title: string;
  instructions: string;
  kind: 'video' | 'exam' | 'lesson_quiz' | 'custom';
  targetLabel: string;
  videoId: number | null;
  examId: number | null;
  lessonId: number | null;
  courseId: number | null;
  examPublished: boolean | null;
  dueOn: string | null;
  status: 'pending' | 'completed';
  completedAt: string | null;
  createdAt: string;
};

export type StudentMissionsResponse = {
  tasks: StudentTaskAssignment[];
  videoProgress: {
    videoId: number;
    title: string;
    kind: string;
    track: string;
    lessonTitle: string | null;
    watchCount: number;
    completed: boolean;
    lastWatchedAt: string;
  }[];
  loginCount: number;
  lastLoginAt: string | null;
  recentLogins: {
    id: number;
    method: LoginMethod;
    deviceType: DeviceType;
    deviceLabel: string;
    timezone: string;
    locationHint: string;
    createdAt: string;
  }[];
  // CẢNH BÁO: đếm cả video riêng tư — KHÔNG hiển thị trực tiếp cho học sinh.
  totalVideos: number;
};

export async function getStudentMissions(
  sessionToken: string,
  signal?: AbortSignal,
): Promise<StudentMissionsResponse> {
  return callAction('getStudentMissions', { sessionToken }, { retryOnNetworkError: true, signal });
}

export async function studentCompleteTask(
  sessionToken: string,
  assignmentId: number,
): Promise<{ ok: boolean }> {
  return callAction('studentCompleteTask', { sessionToken, assignmentId });
}

export type InProgressAttempt = {
  attemptId: number;
  token: string;
  title: string;
  kind: 'generated' | 'library';
  deadlineAt: string;
  startedAt: string;
  answered: number;
  total: number;
};

export async function getMyInProgressAttempts(
  sessionToken: string,
  signal?: AbortSignal,
): Promise<{ attempts: InProgressAttempt[] }> {
  return callAction(
    'getMyInProgressAttempts',
    { sessionToken },
    { retryOnNetworkError: true, signal },
  );
}

export type PracticeSuggestionResponse = {
  band: string;
  bandScore: number | null;
  bandSource: 'profile' | 'proxy';
  weakLessons: {
    lesson: string;
    wrong: number;
    total: number;
    wrongRate: number;
    weakestLevel: number | null;
  }[];
  draft: {
    examId: number;
    title: string;
    lesson: string;
    questionCount: number;
    levels: number[];
    assigned: boolean;
    createdAt: string;
  } | null;
};

export async function getMyPracticeSuggestion(
  sessionToken: string,
  signal?: AbortSignal,
): Promise<PracticeSuggestionResponse> {
  return callAction(
    'getMyPracticeSuggestion',
    { sessionToken },
    { retryOnNetworkError: true, signal },
  );
}

// ============================================================================
// 6. CÀI ĐẶT THÔNG BÁO ĐẨY (rn-api-inventory.md §7)
// ============================================================================

export type PushSettings = {
  reminderEnabled: boolean;
  reminderTime: string; // HH:MM
  examReminders: boolean;
  announcements: boolean;
  hasToken: boolean;
};

export async function getPushSettings(
  sessionToken: string,
  signal?: AbortSignal,
): Promise<PushSettings> {
  return callAction('getPushSettings', { sessionToken }, { retryOnNetworkError: true, signal });
}

export async function updatePushSettings(
  sessionToken: string,
  patch: Partial<Omit<PushSettings, 'hasToken'>>,
): Promise<{ ok: boolean } & Omit<PushSettings, 'hasToken'>> {
  return callAction('updatePushSettings', { sessionToken, ...patch });
}

export async function registerPushToken(
  sessionToken: string,
  token: string,
  platform: 'android' | 'ios' | 'web',
): Promise<{ ok: boolean }> {
  return callAction('registerPushToken', { sessionToken, token, platform });
}

export async function unregisterPushToken(
  sessionToken: string,
  token: string,
): Promise<{ ok: boolean; removed: boolean }> {
  return callAction('unregisterPushToken', { sessionToken, token });
}

// ============================================================================
// 7. THI QUA LINK (rn-api-inventory.md §4.2) — điểm hundredths, server chấm
// ============================================================================

export type ExamFormulaGateMode = 'off' | 'recommended' | 'required';
export type FormulaCardTier = 'core' | 'fast_trick' | 'param_m';

export type PublicExamInfo = {
  found: boolean;
  enabled: boolean;
  examTitle: string;
  grade: string;
  durationMinutes: number;
  questionCount: number;
  hasPassword: boolean;
  resultVisibility: 'immediate' | 'after_close' | 'never';
  showAnswers: boolean;
  hideWrongAnswers: boolean;
  maxTabSwitches: number | null;
  accessMode: 'open' | 'registered';
  formulaGateMode?: ExamFormulaGateMode;
  questionSource?: 'bank' | 'library';
  openAt: number | null;
  closeAt: number | null;
  windowOpen: boolean;
};

export async function getPublicExamByToken(
  token: string,
  signal?: AbortSignal,
): Promise<PublicExamInfo> {
  return callAction('getPublicExamByToken', { token }, { retryOnNetworkError: true, signal });
}

export type PreExamFormulaDrillCard = {
  slug: string;
  knowledgeCode: string;
  grade: string;
  tier: FormulaCardTier;
  title: string;
  quizPromptTex: string;
  shuffledOptions: string[];
};

export type PreExamFormulaDrillResponse = {
  mode: string;
  formulaGateMode: ExamFormulaGateMode;
  cards: PreExamFormulaDrillCard[];
};

export type FormulaRow = {
  label: string;
  tex: string;
};

export type SubmitFormulaDrillAnswerResponse = {
  correct: boolean;
  correctOptionTex: string;
  title: string;
  formulaTex: string;
  formulaRows?: FormulaRow[];
  tipTex: string;
  tier: FormulaCardTier;
  halfLifeDays: number;
};

export type FormulaHandbookCard = {
  slug: string;
  knowledgeCode: string;
  grade: string;
  tier: FormulaCardTier;
  sourceBook: 'LD' | 'TTY' | 'BOTH';
  title: string;
  formulaTex: string;
  formulaRows?: FormulaRow[];
  tipTex: string;
  quizPromptTex: string;
  shuffledOptions: string[];
  pEffective: number;
  halfLifeDays: number;
  lastPracticedAt: number | null;
  status: 'mastered' | 'fading' | 'need_review';
  locked?: boolean;
};

export type FormulaHandbookResponse = {
  cards: FormulaHandbookCard[];
};

export async function getPreExamFormulaDrill(
  input: {
    token?: string;
    examId?: number;
    libraryExamId?: number;
    limit?: number;
    sessionToken?: string;
    accessCode?: string;
  },
  signal?: AbortSignal,
): Promise<PreExamFormulaDrillResponse> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<PreExamFormulaDrillResponse>(
    'getPreExamFormulaDrill',
    { ...rest, ...buildStudentCreds({ sessionToken, accessCode }) },
    { retryOnNetworkError: true, signal },
  );
}

export async function submitFormulaDrillAnswer(input: {
  slug: string;
  selectedOptionTex: string;
  timeSpentMs?: number;
  sessionToken?: string;
  accessCode?: string;
}): Promise<SubmitFormulaDrillAnswerResponse> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<SubmitFormulaDrillAnswerResponse>('submitFormulaDrillAnswer', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export async function listFormulaHandbook(
  input: {
    grade?: string;
    tier?: FormulaCardTier;
    search?: string;
    showAllArchive?: boolean;
    sessionToken?: string;
    accessCode?: string;
  },
  signal?: AbortSignal,
): Promise<FormulaHandbookResponse> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<FormulaHandbookResponse>(
    'listFormulaHandbook',
    { ...rest, ...buildStudentCreds({ sessionToken, accessCode }) },
    { retryOnNetworkError: true, signal },
  );
}

// ===== Thông báo lớp & 3-Tab Precision Hub (migration 0066) =====
export type StudentAnnouncement = {
  id: number;
  courseId: number;
  courseTitle: string;
  title: string;
  body: string;
  createdAt: string;
};

export async function listMyAnnouncements(
  sessionToken: string,
  signal?: AbortSignal,
): Promise<{ announcements: StudentAnnouncement[] }> {
  return callAction<{ announcements: StudentAnnouncement[] }>(
    'listMyAnnouncements',
    buildStudentCreds(sessionToken),
    { retryOnNetworkError: true, signal },
  );
}

export type UpcomingExamInfo = {
  examKind: 'GK1' | 'HK1' | 'GK2' | 'HK2';
  examDate: string;
  daysToExam: number;
  label: string;
  schoolNote: string;
};

export type SaveStudentCommitmentProfileInput = {
  sessionToken?: string;
  accessCode?: string;
  grade: StudentGrade;
  province: string;
  schoolName: string;
  recentMathScore: number;
  targetMathScore: number;
  currentAlgebraCode?: string;
  currentGeometryCode?: string;
  upcomingExamKind?: 'GK1' | 'HK1' | 'GK2' | 'HK2';
  upcomingExamDate?: string;
  examInterests?: ExamInterest[];
};

export type SaveStudentCommitmentProfileResponse = {
  ok: boolean;
  profile: StudentProfile;
  upcomingExam: UpcomingExamInfo;
};

export async function saveStudentCommitmentProfile(
  input: SaveStudentCommitmentProfileInput,
): Promise<SaveStudentCommitmentProfileResponse> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<SaveStudentCommitmentProfileResponse>('saveStudentCommitmentProfile', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export type ClassroomBlueprint = {
  id: number;
  schoolName: string;
  grade: string;
  examKind: string;
  examDate: string;
  durationMinutes: number;
  knowledgeCodes: string[];
  mcCount: number;
  tfCount: number;
  saCount: number;
  essayCount: number;
  essayNote: string;
  confirmCount: number;
};

export type ParseClassroomBlueprintResponse = {
  blueprint: ClassroomBlueprint;
  summaryLine: string;
};

export async function parseClassroomBlueprintWithAi(input: {
  sessionToken?: string;
  accessCode?: string;
  imageDataUrl?: string;
  textNote?: string;
  examKind?: 'KTTX' | 'GK1' | 'HK1' | 'GK2' | 'HK2' | 'THPT';
  examDate?: string;
}): Promise<ParseClassroomBlueprintResponse> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<ParseClassroomBlueprintResponse>('parseClassroomBlueprintWithAi', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export type StudentTodayHubResponse = {
  studentSummary: {
    grade: string;
    province: string;
    schoolName: string;
    recentMathScore: number | null;
    targetMathScore: number | null;
    commitmentCompleted: boolean;
    currentAlgebraCode: string;
    currentGeometryCode: string;
    nextAlgebraTitle: string;
    nextGeometryTitle: string;
    upcomingExamKind: string;
    upcomingExamDate: string;
    upcomingExamLabel: string;
    daysToExam: number;
    schoolNote: string;
  };
  phase: 'ahead' | 'kttx' | 'sprint';
  blueprintSource: 'tier1_blueprint' | 'tier2_past_exam' | 'tier3_class_pace';
  blueprintSummary: string;
  urgentClassTask: {
    assignmentId: number;
    taskId: number;
    title: string;
    instructions: string;
    kind: 'video' | 'exam' | 'lesson_quiz' | 'custom';
    dueOn: string | null;
    examId: number | null;
    videoId: number | null;
    lessonId: number | null;
  } | null;
  aiBanner: {
    headline: string;
    subline: string;
  };
  step1Formulas: {
    slug: string;
    knowledgeCode: string;
    grade: string;
    tier: FormulaCardTier;
    title: string;
    formulaTex: string;
    formulaRows?: FormulaRow[];
    tipTex: string;
    pEffective: number;
    status: 'mastered' | 'fading' | 'need_review';
    locked: boolean;
  }[];
  step2PastSchoolExam: {
    libraryExamId: number;
    title: string;
    examType: string;
    school: string;
    province: string;
    schoolYear: string;
    questionCount: number;
    difficultyLabel: string;
  } | null;
  step2PrimaryExam: {
    sourceKind: 'library' | 'generated';
    examId: number;
    shareToken: string | null;
    title: string;
    subtitle: string;
    questionCount: number;
    durationMinutes: number;
    difficultyLabel: string;
    generatedPersonal: boolean;
  } | null;
  microDrill3Min: {
    weakType: 'multiple_choice' | 'true_false' | 'short_answer';
    weakTypeLabel: string;
    reason: string;
    questions: {
      bankQuestionId: number;
      questionType: 'multiple_choice' | 'true_false' | 'short_answer';
      level: number;
      lesson: string;
      knowledgeCode: string;
      promptTex: string;
      options: string[];
    }[];
  };
};

export async function getStudentTodayHub(
  input: { sessionToken?: string; accessCode?: string },
  signal?: AbortSignal,
): Promise<StudentTodayHubResponse> {
  return callAction<StudentTodayHubResponse>(
    'getStudentTodayHub',
    buildStudentCreds(input),
    { retryOnNetworkError: true, signal },
  );
}

export type StudentReviewHubResponse = {
  studentGrade: '10' | '11' | '12';
  schoolName: string;
  province: string;
  upcomingTerm: 'GK1' | 'HK1' | 'GK2' | 'HK2';
  pastSchoolExamsByTerm: {
    term: 'GK1' | 'HK1' | 'GK2' | 'HK2' | 'THPT' | 'VACT';
    label: string;
    isUpcoming: boolean;
    exams: {
      libraryExamId: number;
      title: string;
      examType: string;
      school: string;
      province: string;
      schoolYear: string;
      questionCount: number;
      difficultyLabel: string;
      isMySchool: boolean;
      isMyProvince: boolean;
    }[];
  }[];
  chapters: {
    chapterNumber: number;
    title: string;
    lessonCodes: string[];
    masteryPercent: number | null;
    status: 'strong' | 'learning' | 'weak' | 'not_started';
    formulas: {
      slug: string;
      knowledgeCode: string;
      tier: FormulaCardTier;
      title: string;
      formulaTex: string;
      formulaRows?: FormulaRow[];
      tipTex: string;
      pEffective: number;
      locked: boolean;
    }[];
    videos: {
      id: number;
      title: string;
      kind: 'solution' | 'lesson' | 'exam_prep' | 'vact' | 'hsca' | 'sat';
      summary: string;
      lessonTitle: string | null;
      url: string | null;
      likeCount: number;
      liked: boolean;
      saved: boolean;
      watched: boolean;
      completed: boolean;
    }[];
    practiceExams: {
      libraryExamId: number;
      title: string;
      examType: string;
      schoolYear: string;
      questionCount: number;
      difficultyLabel: string;
    }[];
    casioSkills?: {
      id: number;
      code: string;
      topic: string;
      badge: string;
      title: string;
      grade: number | null;
      chapterNumber: number | null;
      accessTier: CasioAccessTier;
      locked: boolean;
      lockReason: 'login_required' | 'plus_required' | null;
      unlockedToday: boolean;
      previewStepTex: string;
      promptTex: string;
      steps580Tex: string;
      steps880Tex: string;
      keys580: string[];
      keys880: string[];
      expectedTex: string;
      tipTex: string;
      videoUrl: string | null;
      calculatorsJson: string;
      certaintyLevel: 'exact' | 'heuristic_warning';
      disclaimerShort: string;
      disclaimerTex: string;
    }[];
    bankQuestionCount?: number;
  }[];
  casioHub?: {
    remainingFreeUnlocksToday: number;
    freeCasioPlusUnlocksPerDay: number;
    lockAdvancedCasio: boolean;
    isPlus: boolean;
  };
};

export async function getStudentReviewHub(
  input: { sessionToken?: string; accessCode?: string },
  signal?: AbortSignal,
): Promise<StudentReviewHubResponse> {
  return callAction<StudentReviewHubResponse>(
    'getStudentReviewHub',
    buildStudentCreds(input),
    { retryOnNetworkError: true, signal },
  );
}

export type StartChapterFocusedPracticeResult = {
  shareToken: string;
  examId: number;
  title: string;
  grade: '10' | '11' | '12';
  chapterNumber: number;
  chapterTitle: string;
  questionCount: number;
  durationMinutes: number;
  lessonCodes: string[];
};

export async function startChapterFocusedPractice(input: {
  sessionToken?: string;
  accessCode?: string;
  grade: '10' | '11' | '12';
  chapterNo: number;
  count?: 5 | 15;
}): Promise<StartChapterFocusedPracticeResult> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<StartChapterFocusedPracticeResult>('startChapterFocusedPractice', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
    count: input.count ?? 5,
  });
}

// ===== Thu phí Học sinh Plus =====
export type StudentPlusPackage = {
  id: string;
  label: string;
  days: number;
  amountVnd: number;
  badge: string;
  enabled: boolean;
};

export type StudentPlusSettings = {
  billingEnabled: boolean;
  autoFreeForEnrolled: boolean;
  freeExamsPerDay: number;
  freeExplanationsPerDay: number;
  freeAiTurnsPerDay: number;
  lockAdvancedFormulas: boolean;
  lockAdvancedCasio?: boolean;
  freeCasioPlusUnlocksPerDay?: number;
  plusAiTurnsPerDay: number;
  plusEssayAiGradesPerDay: number;
  stepTutorEnabled: boolean;
  stepTutorMinLevel: number;
  freeDeepQuestionsPerDay: number;
  plusDeepQuestionsPerDay: number;
  maxTurnsPerDeepQuestion: number;
  freeQuickAskDailyLimit?: number;
  plusQuickAskDailyLimit?: number;
  packages: StudentPlusPackage[];
  updatedAt: number;
};

export type StudentPlusStatus = {
  billingEnabled: boolean;
  isPlus: boolean;
  source: 'free_global' | 'enrolled_class' | 'subscription' | 'none';
  expiresAt: number | null;
  quotasToday: {
    dateVn: string;
    selfExamsStarted: number;
    unlockedExplanationsCount: number;
    unlockedExplanationKeys: string[];
    aiTurnsUsed: number;
    essayAiGradesUsed: number;
    deepQuestionsCount?: number;
    deepQuestionKeys?: string[];
    quickAskUsed?: number;
    quickAskOffTopicCount?: number;
    quickAskLockedUntil?: number | null;
  };
  limits: {
    freeExamsPerDay: number;
    freeExplanationsPerDay: number;
    freeAiTurnsPerDay: number;
    lockAdvancedFormulas: boolean;
    plusAiTurnsPerDay: number;
    plusEssayAiGradesPerDay: number;
    stepTutorEnabled?: boolean;
    stepTutorMinLevel?: number;
    freeDeepQuestionsPerDay?: number;
    plusDeepQuestionsPerDay?: number;
    maxTurnsPerDeepQuestion?: number;
    freeQuickAskDailyLimit?: number;
    plusQuickAskDailyLimit?: number;
  };
  packages: StudentPlusPackage[];
};

export type CreateStudentPlusOrderResult = {
  orderCode: string;
  packageId: string;
  packageLabel: string;
  durationDays: number;
  amountVnd: number;
  status: 'pending' | 'paid' | 'expired';
  qrPayload: string | null;
  sepayPgCheckout: {
    checkoutUrl: string;
    fields: Record<string, string | number>;
    env: 'sandbox' | 'production';
  } | null;
  bankName: string;
  bankBin: string;
  accountNumber: string;
  accountHolder: string;
  sepayConfigured: boolean;
  expiresAt: string;
};

export type StudentPlusOrderStatusResult = {
  found: boolean;
  status?: 'pending' | 'paid' | 'expired';
  packageLabel?: string;
  durationDays?: number;
  amountVnd?: number;
  paidAt?: number | null;
  expiresAt?: number | null;
  subscriptionExpiresAt?: number | null;
  isPlus?: boolean;
};

export type UnlockQuestionExplanationResult = {
  unlocked: boolean;
  questionKey: string;
  explanationTex: string;
  alreadyUnlocked: boolean;
  usedToday: number;
  limitPerDay: number;
  isPlus: boolean;
};

export type StudentPlusAdminOverview = {
  settings: StudentPlusSettings;
  orders: {
    id: number;
    orderCode: string;
    studentId: number;
    studentEmail: string;
    studentName: string;
    packageId: string;
    packageLabel: string;
    durationDays: number;
    amountVnd: number;
    receivedVnd: number;
    status: 'pending' | 'paid' | 'expired';
    paidVia: string | null;
    sepayTxId: string | null;
    expiresAt: number;
    paidAt: number | null;
    createdAt: number;
  }[];
  subscriptions: {
    studentId: number;
    studentName: string;
    studentEmail: string;
    expiresAt: number;
    active: boolean;
    totalDaysPurchased: number;
    updatedAt: number;
  }[];
  stats: {
    paidOrdersCount: number;
    pendingOrdersCount: number;
    paidRevenueVnd: number;
    activeSubscriptionsCount: number;
  };
};

export async function getStudentPlusStatus(
  input: { sessionToken?: string; accessCode?: string },
  signal?: AbortSignal,
): Promise<StudentPlusStatus> {
  return callAction<StudentPlusStatus>(
    'getStudentPlusStatus',
    buildStudentCreds(input),
    { retryOnNetworkError: true, signal },
  );
}

export type ValidatePromoCodeResult = {
  valid: boolean;
  reason?: string;
  code?: string;
  label?: string;
  originalAmountVnd: number;
  discountAmountVnd: number;
  finalAmountVnd: number;
};

export async function validatePromoCode(input: {
  code: string;
  scope: 'student_plus' | 'course' | 'shuffle';
  packageId?: string;
  courseId?: number;
  buyerEmail?: string;
}): Promise<ValidatePromoCodeResult> {
  return callAction<ValidatePromoCodeResult>('validatePromoCode', input);
}

export async function createStudentPlusOrder(input: {
  sessionToken?: string;
  accessCode?: string;
  packageId: string;
  promoCode?: string;
}): Promise<CreateStudentPlusOrderResult> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<CreateStudentPlusOrderResult>('createStudentPlusOrder', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export async function getStudentPlusOrderStatus(
  input: { sessionToken?: string; accessCode?: string; orderCode: string; checkSepayNow?: boolean },
  signal?: AbortSignal,
): Promise<StudentPlusOrderStatusResult> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<StudentPlusOrderStatusResult>(
    'getStudentPlusOrderStatus',
    { ...rest, ...buildStudentCreds({ sessionToken, accessCode }) },
    { retryOnNetworkError: true, signal },
  );
}

export async function unlockQuestionExplanation(input: {
  sessionToken?: string;
  accessCode?: string;
  questionKey: string;
}): Promise<UnlockQuestionExplanationResult> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<UnlockQuestionExplanationResult>('unlockQuestionExplanation', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export async function getStudentPlusAdminOverview(
  creds: TeacherCreds,
  signal?: AbortSignal,
): Promise<StudentPlusAdminOverview> {
  return callAction<StudentPlusAdminOverview>(
    'getStudentPlusAdminOverview',
    { ...creds },
    { retryOnNetworkError: true, signal },
  );
}

export async function updateStudentPlusSettings(
  creds: TeacherCreds,
  patch: Partial<Omit<StudentPlusAdminOverview['settings'], 'updatedAt'>>,
): Promise<{ settings: StudentPlusAdminOverview['settings'] }> {
  return callAction('updateStudentPlusSettings', { ...creds, ...patch });
}

export async function adminGrantStudentPlusDays(
  creds: TeacherCreds,
  input: { studentId?: number; email?: string; deltaDays: number },
): Promise<{
  ok: boolean;
  studentId: number;
  studentName: string;
  studentEmail: string;
  expiresAt: number;
  totalDaysPurchased: number;
}> {
  return callAction('adminGrantStudentPlusDays', { ...creds, ...input });
}

export async function adminMarkStudentPlusOrderPaid(
  creds: TeacherCreds,
  orderCode: string,
): Promise<{ ok: boolean; daysAdded: number; expiresAt: number }> {
  return callAction('adminMarkStudentPlusOrderPaid', { ...creds, orderCode });
}

// ===== Trợ giảng Hỏi sâu bước chưa hiểu =====
export type StepTutorTargetKind = 'bank' | 'library' | 'lesson' | 'video';

export type AskSolutionStepTutorResult = {
  sessionId: number;
  onTopic: boolean;
  locatedStep: string;
  replyTex: string;
  checkQuestion: string;
  turn: number;
  maxTurns: number;
  understood: boolean;
  offTopicStrikes: number;
  lockedUntil: number | null;
  deepUsedToday: number;
  deepLimitPerDay: number;
};

export async function askSolutionStepTutor(input: {
  sessionToken?: string;
  accessCode?: string;
  targetKind: StepTutorTargetKind;
  targetId: number;
  isLessonVideo?: boolean;
  questionText: string;
  focusedStepTex?: string;
  videoTimestampSec?: number;
  frameDataUrl?: string;
  sessionId?: number;
}): Promise<AskSolutionStepTutorResult> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<AskSolutionStepTutorResult>('askSolutionStepTutor', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export async function markStepTutorUnderstood(input: {
  sessionToken?: string;
  accessCode?: string;
  sessionId: number;
}): Promise<{ ok: boolean; sessionId: number }> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<{ ok: boolean; sessionId: number }>('markStepTutorUnderstood', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export type AttemptQuestion = {
  questionId: number;
  questionType: ExamQuestionType;
  level: number;
  promptTex: string;
  options: string[];
  sharedStemTex: string;
};

export type StartAttemptResult = {
  alreadySubmitted: boolean;
  attemptId: number | null;
  deadlineAt: number | null;
  questions: AttemptQuestion[];
  savedAnswers: Record<string, string>;
  tabSwitchCount: number;
  resumed: boolean;
  guestToken: string | null;
  guestName: string | null;
  guestClass: string | null;
};

export async function startExamAttempt(input: {
  token: string;
  sessionToken?: string;
  accessCode?: string;
  guestName?: string;
  guestClass?: string;
  guestToken?: string;
  password?: string;
}): Promise<StartAttemptResult> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<StartAttemptResult>('startExamAttempt', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export async function saveExamAnswer(input: {
  attemptId: number;
  questionId: number;
  selectedValue: string;
  sessionToken?: string;
  guestToken?: string;
}): Promise<{ ok: boolean; finalized: boolean }> {
  return callAction('saveExamAnswer', { ...input });
}

export async function recordTabSwitch(input: {
  attemptId: number;
  sessionToken?: string;
  guestToken?: string;
}): Promise<{ tabSwitchCount: number; autoSubmitted: boolean }> {
  return callAction('recordTabSwitch', { ...input });
}

export type AttemptResultItem = {
  solutionVideo?: { videoId: number; title: string; streamUrl: string; inheritedFromOriginal?: boolean } | null;
  questionId: number;
  correct: boolean | null;
  pointsHundredths?: number;
  maxPointsHundredths?: number;
  answerTex: string;
  explanationTex: string;
  explanationLocked?: boolean;
  questionKey?: string;
  isEssay?: boolean;
  essayGraded?: boolean;
  essayComment?: string;
  casioSkillCodes?: string[];
  adaptive?: AdaptiveResultInfo;
};

export type SubmitAttemptResult = {
  submitted: boolean;
  autoSubmitted: boolean;
  score: number | null;
  total: number | null;
  results: AttemptResultItem[];
  scoreHidden: boolean;
  visibleAfter: number | null;
  essayStatus?: 'none' | 'pending_essay' | 'graded';
  objectiveScore?: number | null;
  objectiveTotal?: number | null;
  essayScore?: number | null;
  essayTotal?: number | null;
};

export async function uploadAttemptEssayPhoto(input: {
  attemptId: number;
  questionId: number;
  imageBase64: string;
  mimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  sessionToken?: string;
  guestToken?: string;
}): Promise<{ key: string; url: string }> {
  return callAction('uploadAttemptEssayPhoto', { ...input });
}

export async function submitExamAttempt(input: {
  attemptId: number;
  sessionToken?: string;
  guestToken?: string;
  questionTimesMs?: Record<string, number>;
}): Promise<SubmitAttemptResult> {
  return callAction<SubmitAttemptResult>('submitExamAttempt', { ...input });
}

export async function getExamAttemptResult(input: {
  attemptId: number;
  sessionToken?: string;
  guestToken?: string;
}): Promise<{
  status: 'in_progress' | 'submitted' | 'auto_submitted';
  submittedAt: number | null;
  tabSwitchCount: number;
  score: number | null;
  total: number | null;
  results: AttemptResultItem[];
  scoreHidden: boolean;
  visibleAfter: number | null;
  essayStatus?: 'none' | 'pending_essay' | 'graded';
  objectiveScore?: number | null;
  objectiveTotal?: number | null;
  essayScore?: number | null;
  essayTotal?: number | null;
}> {
  return callAction('getExamAttemptResult', { ...input }, { retryOnNetworkError: true });
}

export async function getPublicLibraryStats(signal?: AbortSignal): Promise<{
  examCount: number;
  questionCount: number;
  bankQuestionCount: number;
  fullyExplainedExamCount: number;
  explainedQuestionCount: number;
  byType: { examType: string; examCount: number }[];
}> {
  return callAction('getPublicLibraryStats', {}, { retryOnNetworkError: true, signal });
}

export async function listPublishedExams(
  sessionToken?: string,
  signal?: AbortSignal,
): Promise<{
  exams: {
    id: number;
    title: string;
    grade: string;
    durationMinutes: number;
    versionCode: string;
    questionCount: number;
  }[];
}> {
  return callAction(
    'listPublishedExams',
    sessionToken ? { sessionToken } : {},
    { retryOnNetworkError: true, signal },
  );
}

// ============================================================================
// 8. GIÁO VIÊN — xác thực (chủ sở hữu qua cookie, GV ngoài qua teacherToken)
// ============================================================================

export type TeacherSummary = {
  id: number;
  name: string;
  email: string;
  phone: string;
  subject: string;
  province?: string;
  school: string;
  status: 'pending' | 'approved' | 'suspended';
  hasPassword: boolean;
};

export type TeacherLoginResult = { sessionToken: string; teacher: TeacherSummary };

function extractSetCookieHex64(res: Response, cookieName: string): string | null {
  const hdrs = res.headers as unknown as { get: (k: string) => string | null; getSetCookie?: () => string[] };
  const parts: string[] = [];
  if (typeof hdrs.getSetCookie === 'function') {
    try {
      const list = hdrs.getSetCookie();
      if (Array.isArray(list)) parts.push(...list);
    } catch {
      // ignore
    }
  }
  const combined = hdrs.get('set-cookie');
  if (combined) parts.push(combined);
  const re = new RegExp(`${cookieName}=([0-9a-f]{64})`, 'i');
  for (const raw of parts) {
    const m = re.exec(raw);
    if (m?.[1]) return m[1].toLowerCase();
  }
  return null;
}

export type StaffLoginResult =
  | { kind: 'owner'; token: string; teacher: null }
  | { kind: 'teacher'; token: string; teacher: TeacherSummary };

/** Cổng đăng nhập nhân sự hợp nhất (v10.5-W2): POST /api/auth/staff-login cho cả Owner và Giáo viên ngoài. */
export async function staffLoginWithPassword(
  email: string,
  password: string,
): Promise<StaffLoginResult> {
  const res = await fetch(`${API_BASE}/api/auth/staff-login`, {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'content-type': 'application/json',
      'x-request-id': newActionCallId(),
      'x-hghd-client': 'mobile',
    },
    body: JSON.stringify({ email: email.trim(), password }),
  });
  const body = (await res.json().catch(() => null)) as {
    ok?: boolean;
    role?: 'owner' | 'teacher';
    teacher?: TeacherSummary;
    error?: string;
    code?: string;
  } | null;
  if (!res.ok || !body?.ok) {
    throw new ApiError(
      sanitizeMobileInfraErrorMessage(body?.error ?? 'Email hoặc mật khẩu chưa đúng.', body?.code),
      {
        status: res.status || 401,
        code: body?.code,
      },
    );
  }
  if (body.role === 'owner') {
    const token = extractSetCookieHex64(res, 'ht-owner-session');
    if (!token) {
      throw new ApiError('Máy chủ không trả phiên Chủ sở hữu. Hãy thử lại.', { status: res.status });
    }
    return { kind: 'owner', token, teacher: null };
  }
  const teacherToken = extractSetCookieHex64(res, 'ht-teacher-session');
  if (!teacherToken || !body.teacher) {
    throw new ApiError('Máy chủ không trả phiên Giáo viên. Hãy thử lại.', { status: res.status });
  }
  return { kind: 'teacher', token: teacherToken, teacher: body.teacher };
}

/** Gửi mã OTP 6 số đăng nhập Giáo viên qua cổng hợp nhất POST /api/auth/staff-request-code (v10.5-W2). */
export async function staffRequestLoginCode(
  email: string,
): Promise<{ ok: boolean; expiresAt: string; delivery: 'queued' | 'unavailable' }> {
  const res = await fetch(`${API_BASE}/api/auth/staff-request-code`, {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'content-type': 'application/json',
      'x-request-id': newActionCallId(),
      'x-hghd-client': 'mobile',
    },
    body: JSON.stringify({ email: email.trim() }),
  });
  const body = (await res.json().catch(() => null)) as {
    ok?: boolean;
    expiresInSec?: number;
    delivery?: 'queued' | 'unavailable';
    error?: string;
    code?: string;
  } | null;
  if (!res.ok || !body?.ok) {
    throw new ApiError(
      sanitizeMobileInfraErrorMessage(body?.error ?? 'Không gửi được mã xác thực. Hãy thử lại.', body?.code),
      {
        status: res.status || 400,
        code: body?.code,
      },
    );
  }
  const ttlSec = typeof body.expiresInSec === 'number' ? body.expiresInSec : 1200;
  return {
    ok: true,
    expiresAt: new Date(Date.now() + ttlSec * 1000).toISOString(),
    delivery: body.delivery === 'unavailable' ? 'unavailable' : 'queued',
  };
}

/** Xác thực mã OTP 6 số Giáo viên qua cổng hợp nhất POST /api/auth/staff-verify-code (v10.5-W2). */
export async function staffVerifyLoginCode(
  email: string,
  code: string,
): Promise<TeacherLoginResult> {
  const res = await fetch(`${API_BASE}/api/auth/staff-verify-code`, {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'content-type': 'application/json',
      'x-request-id': newActionCallId(),
      'x-hghd-client': 'mobile',
    },
    body: JSON.stringify({ email: email.trim(), code: code.trim() }),
  });
  const body = (await res.json().catch(() => null)) as {
    ok?: boolean;
    role?: string;
    teacher?: TeacherSummary;
    error?: string;
    code?: string;
  } | null;
  if (!res.ok || !body?.ok || !body.teacher) {
    throw new ApiError(
      sanitizeMobileInfraErrorMessage(body?.error ?? 'Mã xác thực chưa đúng hoặc đã hết hạn.', body?.code),
      {
        status: res.status || 401,
        code: body?.code,
      },
    );
  }
  const sessionToken = extractSetCookieHex64(res, 'ht-teacher-session');
  if (!sessionToken) {
    throw new ApiError('Máy chủ không trả phiên Giáo viên. Hãy thử lại.', { status: res.status });
  }
  return { sessionToken, teacher: body.teacher };
}

/** Đăng xuất nhân sự (Owner & Giáo viên) qua cổng hợp nhất POST /api/auth/staff-logout bằng Bearer (không gửi Cookie). */
export async function staffLogout(teacherToken?: string): Promise<void> {
  const tokens = Array.from(
    new Set([ownerCookieToken, teacherToken].map((t) => (t ?? '').trim()).filter(Boolean)),
  );
  if (tokens.length === 0) {
    await fetch(`${API_BASE}/api/auth/staff-logout`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'content-type': 'application/json',
        'x-request-id': newActionCallId(),
        'x-hghd-client': 'mobile',
      },
      body: '{}',
    }).catch(() => undefined);
    return;
  }
  for (const tok of tokens) {
    await fetch(`${API_BASE}/api/auth/staff-logout`, {
      method: 'POST',
      credentials: 'omit',
      headers: {
        'content-type': 'application/json',
        'x-request-id': newActionCallId(),
        'x-hghd-client': 'mobile',
        authorization: `Bearer ${tok}`,
      },
      body: '{}',
    }).catch(() => undefined);
  }
}

export async function getOwnerLoginEmail(signal?: AbortSignal): Promise<{ email: string | null }> {
  void signal;
  // v10.5-W2: getOwnerLoginEmail bị vô hiệu hóa để không lộ email Owner; giữ export tương thích trả null.
  return { email: null };
}

/** Đăng nhập chủ sở hữu (legacy fallback): POST /owner/login, lấy token từ set-cookie. */
export async function ownerLogin(password: string): Promise<string> {
  const res = await fetch(`${API_BASE}/owner/login`, {
    method: 'POST',
    credentials: 'omit',
    headers: {
      'content-type': 'application/json',
      'x-request-id': newActionCallId(),
      'x-hghd-client': 'mobile',
    },
    body: JSON.stringify({ password }),
  });
  const body = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
  if (!res.ok) {
    throw new ApiError(
      sanitizeMobileInfraErrorMessage(body?.error ?? 'Đăng nhập chưa được. Hãy thử lại.', body?.code),
      { status: res.status, code: body?.code },
    );
  }
  const token = extractSetCookieHex64(res, 'ht-owner-session');
  if (!token) {
    throw new ApiError('Máy chủ không trả phiên đăng nhập. Hãy thử lại.', { status: res.status });
  }
  return token;
}

export async function ownerLogout(): Promise<void> {
  await staffLogout();
}

export async function loginTeacherWithPassword(
  email: string,
  password: string,
): Promise<TeacherLoginResult> {
  const res = await staffLoginWithPassword(email, password);
  if (res.kind !== 'teacher') {
    throw new ApiError('Tài khoản này là Chủ sở hữu — hãy dùng staffLoginWithPassword.', { status: 400 });
  }
  return { sessionToken: res.token, teacher: res.teacher };
}

export async function requestTeacherLoginCode(
  email: string,
): Promise<{ ok: boolean; expiresAt: string; delivery: 'queued' | 'unavailable' }> {
  return staffRequestLoginCode(email);
}

export async function verifyTeacherLoginCode(
  email: string,
  code: string,
): Promise<TeacherLoginResult> {
  return staffVerifyLoginCode(email, code);
}

export async function registerTeacher(input: {
  name: string;
  email: string;
  password: string;
  phone?: string;
  subject?: string;
  province?: string;
  school?: string;
}): Promise<{ teacherId: number; expiresAt: string; delivery: 'queued' | 'unavailable' }> {
  return callAction('registerTeacher', { ...input });
}

export async function updateTeacherProfile(
  teacherToken: string | undefined,
  input: {
    name: string;
    email: string;
    phone: string;
    subject: string;
    province: string;
    school: string;
  },
): Promise<{
  ok: boolean;
  teacher: {
    name: string;
    email: string;
    phone: string;
    subject: string;
    province: string;
    school: string;
  };
}> {
  return callAction('updateTeacherProfile', { ...input, ...(teacherToken ? { teacherToken } : {}) });
}

export async function getTeacherSession(
  teacherToken: string,
  signal?: AbortSignal,
): Promise<{ teacher: (TeacherSummary & { rejectReason: string }) | null }> {
  return callAction('getTeacherSession', { teacherToken }, { retryOnNetworkError: true, signal });
}

export async function teacherLogout(teacherToken: string): Promise<{ ok: boolean }> {
  await staffLogout(teacherToken);
  return { ok: true };
}

export async function setTeacherPassword(
  teacherToken: string | undefined,
  newPassword: string,
): Promise<{ ok: boolean }> {
  return callAction('setTeacherPassword', { teacherToken, newPassword });
}

export async function deleteTeacherAccount(
  teacherToken?: string,
  currentPassword?: string,
): Promise<{
  ok: boolean;
  blocked: boolean;
  courses: number;
  libraryExams: number;
  pendingOrders: number;
}> {
  return callAction('deleteTeacherAccount', {
    ...(teacherToken ? { teacherToken } : {}),
    currentPassword: currentPassword || undefined,
  });
}

// ============================================================================
// 9. GIÁO VIÊN — khóa học, lớp, học sinh
// ============================================================================

export type TeacherCreds = { teacherToken?: string };

export async function getWorkspaceTeacher(
  teacherToken: string | undefined,
  signal?: AbortSignal,
): Promise<WorkspaceResponse> {
  return callAction<WorkspaceResponse>(
    'getWorkspace',
    teacherToken ? { teacherToken } : {},
    { retryOnNetworkError: true, signal },
  );
}

export async function saveCourse(
  creds: TeacherCreds,
  input: {
    id?: number;
    title: string;
    grade: string;
    description?: string;
    priceVnd: number;
    status: 'draft' | 'published';
  },
): Promise<{ id: number }> {
  return callAction('saveCourse', { ...creds, ...input });
}

export async function deleteCourse(creds: TeacherCreds, id: number): Promise<{ ok: boolean }> {
  return callAction('deleteCourse', { ...creds, id });
}

export async function ensureClassCode(
  creds: TeacherCreds,
  courseId: number,
): Promise<{ classCode: string }> {
  return callAction('ensureClassCode', { ...creds, courseId });
}

export async function getCourseTeacher(
  id: number,
  teacherToken: string | undefined,
  signal?: AbortSignal,
): Promise<CourseDetailResponse> {
  return callAction<CourseDetailResponse>(
    'getCourse',
    { id, ...(teacherToken ? { teacherToken } : {}) },
    { retryOnNetworkError: true, signal },
  );
}

export async function addLesson(
  creds: TeacherCreds,
  input: {
    courseId: number;
    title: string;
    summary?: string;
    durationMinutes: number;
    videoUrl?: string;
  },
): Promise<{ id: number }> {
  return callAction('addLesson', { ...creds, ...input });
}

export async function deleteLesson(creds: TeacherCreds, id: number): Promise<{ ok: boolean }> {
  return callAction('deleteLesson', { ...creds, id });
}

export async function addQuestion(
  creds: TeacherCreds,
  input: {
    lessonId: number;
    prompt: string;
    options: string[];
    correctIndex: number;
    explanation: string;
    topic: string;
  },
): Promise<{ id: number }> {
  return callAction('addQuestion', { ...creds, ...input });
}

export type ClassMember = {
  membershipId: number;
  studentId: number;
  name: string;
  email: string | null;
  className: string;
  status: 'pending' | 'approved';
  joinedAt: string;
};

export async function listClassMembers(
  creds: TeacherCreds,
  courseId: number,
  signal?: AbortSignal,
): Promise<{ members: ClassMember[] }> {
  return callAction(
    'listClassMembers',
    { ...creds, courseId },
    { retryOnNetworkError: true, signal },
  );
}

export async function setClassMemberStatus(
  creds: TeacherCreds,
  membershipId: number,
  action: 'approve' | 'remove',
): Promise<{ ok: boolean }> {
  return callAction('setClassMemberStatus', { ...creds, membershipId, action });
}

export async function setClassAutoApprove(
  creds: TeacherCreds,
  courseId: number,
  autoApprove: boolean,
): Promise<{ ok: boolean }> {
  return callAction('setClassAutoApprove', { ...creds, courseId, autoApprove });
}

export async function inviteStudentToClass(
  creds: TeacherCreds,
  input: { courseId: number; email: string; name: string },
): Promise<{ ok: boolean; studentId: number; delivery: 'queued' | 'unavailable' }> {
  return callAction('inviteStudentToClass', { ...creds, ...input });
}

export type StudentInsight = {
  id: number;
  name: string;
  className: string;
  email: string | null;
  province: string;
  schoolName: string;
  grade: string;
  latestMathScore: number | null;
  scores: {
    id: number;
    testName: string;
    score: number;
    maxScore: number;
    takenOn: string;
    weakTopic: string;
  }[];
  attempts: {
    id: number;
    lessonTitle: string;
    courseTitle: string;
    score: number;
    total: number;
    createdAt: string;
  }[];
  weakTopics: { topic: string; wrong: number; total: number }[];
  overallPercent: number | null;
  weakTopicCount: number;
  careNeeded: boolean;
  loginCount: number;
  lastLoginAt: string | null;
  tasks: StudentTaskAssignment[];
  videoProgress: {
    videoId: number;
    title: string;
    watchCount: number;
    completed: boolean;
    lastWatchedAt: string;
  }[];
};

export type StudentInsightsResponse = {
  students: StudentInsight[];
  taskTargets: {
    videos: { id: number; title: string }[];
    exams: { id: number; title: string }[];
    lessonQuizzes: {
      lessonId: number;
      lessonTitle: string;
      courseId: number;
      courseTitle: string;
    }[];
  };
  registeredClasses: string[];
};

export async function listStudentInsights(
  creds: TeacherCreds,
  signal?: AbortSignal,
): Promise<StudentInsightsResponse> {
  return callAction<StudentInsightsResponse>(
    'listStudentInsights',
    { ...creds },
    { retryOnNetworkError: true, signal },
  );
}

export async function createStudent(
  creds: TeacherCreds,
  input: {
    name: string;
    className: string;
    email?: string;
    grade?: '10' | '11' | '12';
    latestMathScore?: number | null;
  },
): Promise<{ id: number }> {
  return callAction('createStudent', { ...creds, ...input });
}

export async function updateStudent(
  creds: TeacherCreds,
  input: {
    id: number;
    name?: string;
    className?: string;
    email?: string;
    grade?: '10' | '11' | '12' | '';
    latestMathScore?: number | null;
  },
): Promise<{ ok: boolean }> {
  return callAction('updateStudent', { ...creds, ...input });
}

export async function deleteStudent(creds: TeacherCreds, id: number): Promise<{ ok: boolean }> {
  return callAction('deleteStudent', { ...creds, id });
}

export async function recordExamScore(
  creds: TeacherCreds,
  input: {
    studentId: number;
    testName: string;
    score: number;
    maxScore: number;
    weakTopic: string;
    takenOn: string;
  },
): Promise<{ id: number }> {
  return callAction('recordExamScore', { ...creds, ...input });
}

export async function announceToClass(
  creds: TeacherCreds,
  input: { courseId: number; title: string; body: string },
): Promise<{ ok: boolean; fcmConfigured: boolean; sent: number; recipients: number }> {
  return callAction('announceToClass', { ...creds, ...input });
}

export async function assignLearningTask(
  creds: TeacherCreds,
  input: {
    title: string;
    instructions?: string;
    kind: 'video' | 'exam' | 'lesson_quiz' | 'custom';
    videoId?: number | null;
    examId?: number | null;
    lessonId?: number | null;
    dueOn?: string | null;
    studentIds?: number[];
    assignToAll?: boolean;
  },
): Promise<{ id: number; assigned: number }> {
  return callAction('assignLearningTask', { ...creds, ...input });
}

// ============================================================================
// 10. GIÁO VIÊN — đề, link thi, ngân hàng, thư viện
// ============================================================================

export type ExamShareLinkConfig = {
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  monitorTabSwitch?: boolean;
  maxTabSwitches?: number | null;
  openAt?: number | string | null;
  closeAt?: number | string | null;
  durationMinutes?: number | null;
  password?: string;
  resultVisibility?: 'immediate' | 'after_close' | 'never';
  showAnswers?: boolean;
  hideWrongAnswers?: boolean;
  accessMode?: 'open' | 'registered';
};

export type ExamShareLink = {
  linkId: number;
  examId: number | null;
  libraryExamId: number | null;
  examTitle: string;
  token: string;
  enabled: boolean;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  monitorTabSwitch: boolean;
  maxTabSwitches: number | null;
  openAt: number | null;
  closeAt: number | null;
  durationMinutes: number | null;
  hasPassword: boolean;
  resultVisibility: 'immediate' | 'after_close' | 'never';
  showAnswers: boolean;
  hideWrongAnswers: boolean;
  accessMode: 'open' | 'registered';
  started: number;
  submitted: number;
  createdAt: number;
};

export async function createExamShareLink(
  creds: TeacherCreds,
  input: { examId?: number; libraryExamId?: number; config: ExamShareLinkConfig },
): Promise<{ linkId: number; token: string }> {
  return callAction('createExamShareLink', { ...creds, ...input });
}

export async function listExamShareLinks(
  creds: TeacherCreds,
  input: { examId?: number; libraryExamId?: number },
  signal?: AbortSignal,
): Promise<{ links: ExamShareLink[] }> {
  return callAction(
    'listExamShareLinks',
    { ...creds, ...input },
    { retryOnNetworkError: true, signal },
  );
}

export async function updateExamShareLink(
  creds: TeacherCreds,
  linkId: number,
  config: ExamShareLinkConfig,
): Promise<{ ok: boolean }> {
  return callAction('updateExamShareLink', { ...creds, linkId, config });
}

export async function setExamShareLinkEnabled(
  creds: TeacherCreds,
  linkId: number,
  enabled: boolean,
): Promise<{ ok: boolean }> {
  return callAction('setExamShareLinkEnabled', { ...creds, linkId, enabled });
}

export async function deleteExamShareLink(
  creds: TeacherCreds,
  linkId: number,
): Promise<{ ok: boolean }> {
  return callAction('deleteExamShareLink', { ...creds, linkId });
}

export type ExamLinkResult = {
  attemptId: number;
  studentId: number | null;
  studentName: string;
  studentEmail: string | null;
  studentClass: string | null;
  isGuest: boolean;
  status: 'in_progress' | 'submitted' | 'auto_submitted';
  score: number | null;
  total: number | null;
  tabSwitchCount: number;
  startedAt: number;
  submittedAt: number | null;
  essayStatus?: 'none' | 'pending_essay' | 'graded';
  objectiveScore?: number | null;
  objectiveTotal?: number | null;
  essayScore?: number | null;
  essayTotal?: number | null;
};

export type AttemptEssayDetail = {
  attemptId: number;
  studentName: string;
  studentClass: string | null;
  essayStatus: 'none' | 'pending_essay' | 'graded';
  objectiveScore: number | null;
  objectiveTotal: number | null;
  totalScore: number | null;
  totalMax: number | null;
  essays: {
    questionId: number;
    position: number;
    promptTex: string;
    explanationTex: string;
    maxPointsHundredths: number;
    awardedPointsHundredths: number | null;
    graded: boolean;
    comment: string;
    studentText: string;
    photos: { key: string; url: string }[];
  }[];
};

export async function getExamAttemptEssayDetail(
  creds: TeacherCreds,
  attemptId: number,
  signal?: AbortSignal,
): Promise<AttemptEssayDetail> {
  return callAction('getExamAttemptEssayDetail', { ...creds, attemptId }, { retryOnNetworkError: true, signal });
}

export async function aiGradeEssayAnswer(
  creds: TeacherCreds,
  input: { attemptId: number; questionId: number },
): Promise<{ suggestedPointsHundredths: number; maxPointsHundredths: number; comment: string }> {
  return callAction('aiGradeEssayAnswer', { ...creds, ...input });
}

export async function saveTeacherEssayGrades(
  creds: TeacherCreds,
  input: {
    attemptId: number;
    grades: { questionId: number; pointsHundredths: number; comment: string }[];
  },
): Promise<{
  ok: true;
  score: number;
  total: number;
  objectiveScore: number | null;
  objectiveTotal: number | null;
  essayScore: number;
  essayTotal: number;
}> {
  return callAction('saveTeacherEssayGrades', { ...creds, ...input });
}

export async function appendEssayQuestionToGeneratedExam(
  creds: TeacherCreds,
  input: { examId: number; promptTex: string; explanationTex: string; level?: number; lesson?: string },
): Promise<{ bankQuestionId: number; position: number }> {
  return callAction('appendEssayQuestionToGeneratedExam', { ...creds, ...input });
}

export async function saveExamLibraryQuestion(
  creds: TeacherCreds,
  input: {
    id?: number;
    examId: number;
    questionType: ExamQuestionType;
    level: number;
    promptTex: string;
    options: string[];
    answerTex?: string;
    explanationTex?: string;
    notes?: string;
    section?: string;
  },
): Promise<{ id: number }> {
  return callAction('saveExamLibraryQuestion', { ...creds, ...input });
}

export async function getExamLinkResults(
  creds: TeacherCreds,
  linkId: number,
  signal?: AbortSignal,
): Promise<{ results: ExamLinkResult[] }> {
  return callAction(
    'getExamLinkResults',
    { ...creds, linkId },
    { retryOnNetworkError: true, signal },
  );
}

export type BankQuestion = {
  id: number;
  grade: string;
  lesson: string;
  questionType: ExamQuestionType;
  level: number;
  promptTex: string;
  options: string[];
  answerTex: string;
  explanationTex: string;
  tags: string;
  status: 'approved' | 'draft';
  visibility: 'public' | 'private';
  sharedStemTex: string;
  attempts: number;
  correctRate: number | null;
  hasSolutionVideo?: boolean;
  solutionVideoId?: number | null;
  solutionVideoTitle?: string | null;
  solutionVideoUrl?: string | null;
  updatedAt: string;
};

export type ExamMatrixRowSummary = {
  id: number;
  lesson: string;
  questionType: ExamQuestionType;
  level: number;
  quantity: number;
};

export type ExamMatrixSummary = {
  id: number;
  ownerId?: number;
  title: string;
  grade: string;
  durationMinutes: number;
  shuffleQuestions: boolean;
  shuffleOptions: boolean;
  sectionPoints?: Partial<Record<ExamQuestionType, number>>;
  rows: ExamMatrixRowSummary[];
};

export type GeneratedExamSummary = {
  id: number;
  title: string;
  grade: string;
  durationMinutes: number;
  versionCode: string;
  published: boolean;
  questionCount: number;
  shareCode: string | null;
  createdAt: string;
};

export type QuestionBankResponse = {
  questions: BankQuestion[];
  questionTotal: number;
  limit: number;
  offset: number;
  summary: {
    total: number;
    approved: number;
    draft: number;
    byType: { questionType: ExamQuestionType; count: number }[];
    byLevel: { level: number; count: number }[];
    groups: {
      grade: string;
      chapter: string;
      lesson: string;
      count: number;
      approvedCount: number;
      draftCount: number;
    }[];
  };
  matrices?: ExamMatrixSummary[];
  exams: GeneratedExamSummary[];
  lessons: { id: number; grade: string; chapter: string; title: string; questionCount: number }[];
};

export async function listQuestionBank(
  creds: TeacherCreds,
  input: {
    search?: string;
    questionType?: ExamQuestionType;
    level?: number;
    grade?: string;
    lesson?: string;
    status?: 'approved' | 'draft';
    hasSolutionVideo?: 'all' | 'with' | 'without';
    examTrack?: 'all' | 'sgk' | 'tn_thpt' | 'vact' | 'hsca' | 'sat';
    id?: number;
    limit?: number;
    offset?: number;
    pageOnly?: boolean;
  },
  signal?: AbortSignal,
): Promise<QuestionBankResponse> {
  return callAction<QuestionBankResponse>(
    'listQuestionBank',
    { hasSolutionVideo: getMobileBankVideoFilter(), ...creds, ...input },
    { retryOnNetworkError: true, signal },
  );
}

export type GenerateExamShortage = {
  lesson: string;
  questionType: ExamQuestionType;
  level: number;
  required: number;
  available: number;
};

export async function generateExamFromMatrix(
  creds: TeacherCreds,
  input: {
    matrixId: number;
    publish?: boolean;
    versionCount?: number;
    firstCode?: number;
  },
): Promise<{
  ok: boolean;
  blockedReason: string;
  id: number;
  ids: number[];
  codes: string[];
  shortages: GenerateExamShortage[];
}> {
  return callAction('generateExam', { ...creds, ...input });
}

export async function saveBankQuestion(
  creds: TeacherCreds,
  input: {
    id?: number;
    grade: string;
    lesson: string;
    questionType: ExamQuestionType;
    level: number;
    promptTex: string;
    options: string[];
    answerTex: string;
    explanationTex: string;
    tags: string;
    status?: 'approved' | 'draft';
    visibility?: 'public' | 'private';
    sharedStemTex?: string;
  },
): Promise<{ id: number }> {
  return callAction('saveBankQuestion', { ...creds, ...input });
}

export async function deleteBankQuestion(
  creds: TeacherCreds,
  id: number,
): Promise<{ ok: boolean }> {
  return callAction('deleteBankQuestion', { ...creds, id });
}

export async function setExamPublished(
  creds: TeacherCreds,
  id: number,
  published: boolean,
): Promise<{ ok: boolean }> {
  return callAction('setExamPublished', { ...creds, id, published });
}

export async function deleteGeneratedExam(
  creds: TeacherCreds,
  id: number,
): Promise<{ ok: boolean }> {
  return callAction('deleteGeneratedExam', { ...creds, id });
}

export async function bulkUpdateGeneratedExams(
  creds: TeacherCreds,
  input: { ids: number[]; operation: 'publish' | 'unpublish' | 'delete' },
): Promise<{
  ok: true;
  succeededIds: number[];
  skipped: { id: number; versionCode: string; reason: string }[];
}> {
  return callAction('bulkUpdateGeneratedExams', { ...creds, ...input });
}

export async function setExamShareCode(
  creds: TeacherCreds,
  input: { examKind: 'library' | 'generated'; examId: number; regenerate?: boolean; clear?: boolean },
): Promise<{ shareCode: string | null }> {
  return callAction('setExamShareCode', { ...creds, ...input });
}

export async function shuffleExamVersions(
  creds: TeacherCreds,
  input: {
    examId: number;
    count: number;
    firstCode?: number;
    shuffleQuestions?: boolean;
    shuffleOptions?: boolean;
  },
): Promise<{ codes: string[] }> {
  return callAction('shuffleExamVersions', { ...creds, ...input });
}

export async function exportExamPdf(
  creds: TeacherCreds,
  id: number,
  includeAnswers = false,
): Promise<{ filename: string; pdfBase64: string; pageCount: number }> {
  return callAction('exportExamPdf', { ...creds, id, includeAnswers });
}

export async function exportExamWord(
  creds: TeacherCreds,
  id: number,
  opts: { includeAnswers?: boolean; format?: 'mathtype' | 'omml' | 'tex' } = {},
): Promise<{ filename: string; docxBase64: string; mathtypeCount: number }> {
  return callAction('exportExamWord', {
    ...creds,
    id,
    includeAnswers: opts.includeAnswers ?? false,
    format: opts.format ?? 'mathtype',
  });
}

export async function exportExamTex(
  creds: TeacherCreds,
  id: number,
  includeAnswers = false,
): Promise<{ filename: string; tex: string }> {
  return callAction('exportExamTex', { ...creds, id, includeAnswers });
}

export async function getExamAnswerKey(
  creds: TeacherCreds,
  id: number,
  signal?: AbortSignal,
): Promise<{
  versionCode: string;
  title: string;
  answers: {
    position: number;
    questionType: ExamQuestionType;
    level: number;
    lesson: string;
    answer: string;
  }[];
}> {
  return callAction('getExamAnswerKey', { ...creds, id }, { retryOnNetworkError: true, signal });
}

export async function listExamLibraryTeacher(
  teacherToken: string | undefined,
  signal?: AbortSignal,
): Promise<ExamLibraryListResponse> {
  const raw = await callAction<ExamLibraryListResponse>(
    'listExamLibrary',
    teacherToken ? { teacherToken, limit: 1000, offset: 0 } : { limit: 1000, offset: 0 },
    { retryOnNetworkError: true, signal },
  );
  return applyMobileLibraryPrefsToResponse(raw);
}

export async function getExamLibraryItemTeacher(
  id: number,
  teacherToken: string | undefined,
  signal?: AbortSignal,
): Promise<ExamLibraryItemResponse> {
  return callAction<ExamLibraryItemResponse>(
    'getExamLibraryItem',
    { id, ...(teacherToken ? { teacherToken } : {}) },
    { retryOnNetworkError: true, signal },
  );
}

export async function setExamLibraryPublished(
  creds: TeacherCreds,
  id: number,
  published: boolean,
): Promise<{ ok: boolean }> {
  return callAction('setExamLibraryPublished', { ...creds, id, published });
}

export type LibraryBulkStatusAction =
  | 'approve'
  | 'public'
  | 'pending_public'
  | 'request_public'
  | 'private'
  | 'delete';

export async function bulkUpdateLibraryExams(
  creds: TeacherCreds,
  input: {
    action: LibraryBulkStatusAction;
    ids: number[];
  },
): Promise<{ ok: true; changed: number; skipped: number; total: number }> {
  return callAction('bulkUpdateLibraryExams', {
    ...creds,
    action: input.action,
    ids: input.ids,
  });
}

export async function deleteExamLibraryItem(
  creds: TeacherCreds,
  id: number,
): Promise<{ ok: boolean }> {
  return callAction('deleteExamLibraryItem', { ...creds, id });
}

export async function updateExamLibraryMeta(
  creds: TeacherCreds,
  input: {
    id: number;
    title: string;
    examType: string;
    school?: string;
    province?: string;
    schoolYear: string;
    lessonSummaryOverride?: string;
  },
): Promise<{ ok: boolean }> {
  return callAction('updateExamLibraryMeta', { ...creds, ...input });
}

export async function previewExamByShareCode(
  creds: TeacherCreds,
  code: string,
): Promise<{
  kind: 'library' | 'generated';
  examId: number;
  title: string;
  ownerName: string;
  label: string;
  questionCount: number;
}> {
  return callAction('previewExamByShareCode', { ...creds, code });
}

export async function forkExamByShareCode(
  creds: TeacherCreds,
  code: string,
): Promise<{ libraryExamId: number; questionCount: number }> {
  return callAction('forkExamByShareCode', { ...creds, code });
}

// ============================================================================
// 11. GIÁO VIÊN — video, mã kích hoạt, đơn, gợi ý luyện, quản trị
// ============================================================================

export async function listSolutionVideosTeacher(
  teacherToken: string | undefined,
  signal?: AbortSignal,
): Promise<UnifiedVideoLibraryResponse> {
  return callAction(
    'listSolutionVideos',
    teacherToken ? { teacherToken } : {},
    { retryOnNetworkError: true, signal },
  );
}

export const MOBILE_VIDEO_CHUNK_BYTES = 1_500_000;
export const MOBILE_MAX_VIDEO_BYTES = 90 * 1024 * 1024;
const BASE64_CHUNK_CHARS = (MOBILE_VIDEO_CHUNK_BYTES / 3) * 4; // 2_000_000 (chính xác 1,5 MB mỗi mảnh)

export async function uploadTeacherVideoFromUri(
  creds: TeacherCreds,
  file: { uri: string; fileName?: string | null; mimeType?: string | null },
  onProgress?: (percent: number) => void,
): Promise<string> {
  const name = (file.fileName ?? 'video.mp4').trim() || 'video.mp4';
  const lower = name.toLowerCase();
  const mime = (file.mimeType || (lower.endsWith('.webm') ? 'video/webm' : 'video/mp4')).toLowerCase();
  if (mime === 'video/quicktime' || lower.endsWith('.mov') || lower.endsWith('.qt')) {
    throw new Error(
      'Chỉ nhận video MP4 hoặc WebM — tệp MOV không phát ổn định trên trình duyệt. Hãy chọn tệp MP4 hoặc dán link video.',
    );
  }
  const response = await fetch(file.uri);
  const blob = await response.blob();
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const comma = str.indexOf(',');
      resolve(comma >= 0 ? str.slice(comma + 1) : str);
    };
    reader.onerror = () => reject(new Error('Không đọc được tệp video đã chọn.'));
    reader.readAsDataURL(blob);
  });
  if (!base64) throw new Error('Tệp video trống hoặc không đọc được.');
  const pad = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  const totalSize = Math.floor((base64.length * 3) / 4) - pad;
  if (totalSize <= 0) throw new Error('Tệp video không hợp lệ.');
  if (totalSize > MOBILE_MAX_VIDEO_BYTES) {
    throw new Error('Video vượt quá 90 MB. Với video dài hơn, hãy tải lên YouTube/Vimeo rồi dán đường link.');
  }

  const chunkCount = Math.max(1, Math.ceil(totalSize / MOBILE_VIDEO_CHUNK_BYTES));
  const { uploadId } = await callAction<{ uploadId: string }>('beginVideoUpload', {
    ...creds,
    mimeType: mime === 'video/webm' ? 'video/webm' : 'video/mp4',
    fileName: name,
    totalSize,
    chunkCount,
  });

  try {
    for (let index = 0; index < chunkCount; index += 1) {
      const startChar = index * BASE64_CHUNK_CHARS;
      const chunkB64 = base64.slice(startChar, startChar + BASE64_CHUNK_CHARS);
      await callAction<{ received: number }>('uploadVideoChunk', {
        ...creds,
        uploadId,
        index,
        dataBase64: chunkB64,
      });
      onProgress?.(Math.min(99, Math.round(((index + 1) / chunkCount) * 100)));
    }
    await callAction<{ blobKey: string; sizeBytes: number }>('completeVideoUpload', {
      ...creds,
      uploadId,
    });
    onProgress?.(100);
    return uploadId;
  } catch (err) {
    try {
      await callAction('cancelVideoUpload', { ...creds, uploadId });
    } catch {
      // phiên tạm tự hết hạn
    }
    throw err instanceof Error
      ? err
      : new Error('Tải video bị gián đoạn giữa chừng. Hãy kiểm tra mạng và thử lại.');
  }
}

export async function saveSolutionVideo(
  creds: TeacherCreds,
  input: {
    id?: number;
    title: string;
    kind?: 'solution' | 'lesson' | 'exam_prep' | 'vact' | 'hsca' | 'sat';
    track?: string;
    summary?: string;
    questionTex?: string;
    visibility?: 'public' | 'private';
    bankQuestionId?: number | null;
    bankLessonId?: number | null;
    videoUrl?: string;
    videoUploadId?: string;
  },
): Promise<{ id: number }> {
  return callAction('saveSolutionVideo', { ...creds, ...input });
}

export async function deleteSolutionVideo(
  creds: TeacherCreds,
  id: number,
): Promise<{ ok: boolean }> {
  return callAction('deleteSolutionVideo', { ...creds, id });
}

export async function createActivationCodes(
  creds: TeacherCreds,
  courseId: number,
  count: number,
): Promise<{ codes: string[] }> {
  return callAction('createActivationCodes', { ...creds, courseId, count });
}

export async function listActivationCodes(
  creds: TeacherCreds,
  courseId: number,
  signal?: AbortSignal,
): Promise<{
  codes: {
    id: number;
    code: string;
    status: 'unused' | 'used' | 'disabled';
    usedByName: string | null;
    usedAt: string | null;
    createdAt: string;
  }[];
  enrolledCount: number;
}> {
  return callAction(
    'listActivationCodes',
    { ...creds, courseId },
    { retryOnNetworkError: true, signal },
  );
}

export async function setActivationCodeDisabled(
  creds: TeacherCreds,
  id: number,
  disabled: boolean,
): Promise<{ ok: boolean }> {
  return callAction('setActivationCodeDisabled', { ...creds, id, disabled });
}

export type TeacherOrder = {
  id: number;
  courseId: number;
  courseTitle: string;
  learnerName: string;
  learnerEmail: string;
  amountVnd: number;
  status: 'pending' | 'paid';
  createdAt: string;
  orderCode: string | null;
  expiresAt: string | null;
  claimedPaidAt: string | null;
  paidVia: 'manual' | 'sepay';
  activationCode: string | null;
};

export async function listOrders(
  creds: TeacherCreds,
  signal?: AbortSignal,
): Promise<{ orders: TeacherOrder[] }> {
  return callAction('listOrders', { ...creds }, { retryOnNetworkError: true, signal });
}

export async function markOrderPaid(
  creds: TeacherCreds,
  id: number,
): Promise<{ ok: boolean; activationCode: string | null }> {
  return callAction('markOrderPaid', { ...creds, id });
}

export async function listPracticeSuggestions(
  creds: TeacherCreds,
  signal?: AbortSignal,
): Promise<{
  suggestions: {
    examId: number;
    title: string;
    studentId: number;
    studentName: string;
    className: string;
    lesson: string;
    wrongRate: number | null;
    questionCount: number;
    assigned: boolean;
    createdAt: string;
  }[];
}> {
  return callAction(
    'listPracticeSuggestions',
    { ...creds },
    { retryOnNetworkError: true, signal },
  );
}

export async function buildPracticeExamForStudent(
  creds: TeacherCreds,
  studentId: number,
): Promise<{ ok: boolean; reason?: string; examId: number | null; title: string; message: string }> {
  return callAction('buildPracticeExamForStudent', { ...creds, studentId });
}

export async function analyzeStudentWeakness(
  creds: TeacherCreds,
  studentId: number,
): Promise<{
  band: string;
  weakLessons: { lesson: string; wrong: number; total: number; wrongRate: number }[];
  computedAt: number;
}> {
  return callAction('analyzeStudentWeakness', { ...creds, studentId });
}

export type TeacherAdminItem = {
  id: number;
  name: string;
  email: string;
  phone: string;
  subject: string;
  school: string;
  status: 'pending' | 'approved' | 'suspended';
  rejectReason: string;
  classCount: number;
  studentCount: number;
  createdAt: string;
};

export async function listTeachers(
  status?: 'pending' | 'approved' | 'suspended',
  signal?: AbortSignal,
): Promise<{ teachers: TeacherAdminItem[] }> {
  return callAction(
    'listTeachers',
    status ? { status } : {},
    { retryOnNetworkError: true, signal },
  );
}

export async function setTeacherStatus(input: {
  teacherId: number;
  action: 'approve' | 'reject' | 'suspend' | 'reopen';
  reason?: string;
}): Promise<{ ok: boolean; status: string }> {
  return callAction('setTeacherStatus', { ...input });
}

export async function getBankSettings(
  creds: TeacherCreds,
  signal?: AbortSignal,
): Promise<{
  bankName: string;
  bankBin: string;
  accountNumber: string;
  accountHolder: string;
  paymentInstructions: string;
  sepayConfigured: boolean;
  webhookUrl: string;
  banks: { bin: string; name: string }[];
}> {
  return callAction('getBankSettings', { ...creds }, { retryOnNetworkError: true, signal });
}

export async function savePaymentInstructions(
  creds: TeacherCreds,
  input: {
    paymentInstructions: string;
    bankName?: string;
    bankBin?: string;
    accountNumber?: string;
    accountHolder?: string;
  },
): Promise<{ ok: boolean }> {
  return callAction('savePaymentInstructions', { ...creds, ...input });
}

// ---- Hệ học tập thích ứng (adaptive learning) ----

export type AdaptiveMasteryResponse = {
  studentId: number;
  mastery: {
    knowledgeCode: string;
    title: string;
    pMastery: number;
    pEffective: number;
    halfLifeDays: number;
    streakCorrect: number;
    streakWrong: number;
    lastPracticedAt: number | null;
  }[];
  prediction: {
    expected: number;
    low: number;
    high: number;
    coverage: number;
    topicCount: number;
    priorities: {
      code: string;
      title: string;
      pEffective: number;
      potentialGain: number;
    }[];
    weeklyPlan: {
      targetScore: number;
      currentExpected: number;
      gap: number;
      weeks: number;
      sessionsPerWeek: number;
      focusByWeek: string[][];
      note: string;
    };
  } | null;
};

export async function adaptiveGetMastery(
  input: {
    sessionToken: string;
    targetScore?: number;
    targetDateMs?: number;
  },
  signal?: AbortSignal,
): Promise<AdaptiveMasteryResponse> {
  return callAction<AdaptiveMasteryResponse>(
    'adaptiveGetMastery',
    input,
    { retryOnNetworkError: true, signal },
  );
}

export type AdaptiveDrillResult = {
  correct: boolean;
  correctIndex: number;
  answerTex: string;
  explanationTex: string;
  isRapidGuess: boolean;
};

export async function adaptiveSubmitDrill(input: {
  sessionToken: string;
  questionId: number;
  variantId?: number;
  selectedIndex: number;
  timeSpentMs?: number;
}): Promise<AdaptiveDrillResult> {
  const { sessionToken, ...rest } = input;
  return callAction<AdaptiveDrillResult>('adaptiveSubmitDrill', {
    ...rest,
    ...buildStudentCreds(sessionToken),
  });
}

export type SelfPracticeSimilarItem = {
  source: 'bank' | 'ai_variant';
  questionId: number;
  variantId?: number;
  promptTex: string;
  options: string[];
  questionType: string;
  difficultyLevel: number;
  grade: string;
  lesson: string;
};

export type SelfPracticeSimilarResponse = {
  items: SelfPracticeSimilarItem[];
  bankCount: number;
  aiVariantCount: number;
  allowAiSimilarGen: boolean;
  effectiveTier: EffectiveStudentTier;
  upgradeRequiredForAi?: boolean;
  notice?: string;
};

export async function getSelfPracticeSimilarQuestions(input: {
  sessionToken: string;
  sourceKind: 'bank' | 'library' | 'lesson';
  questionId: number;
  count?: number;
  mode?: 'bank_first' | 'ai_variant';
  excludeVariantIds?: number[];
}): Promise<SelfPracticeSimilarResponse> {
  const { sessionToken, ...rest } = input;
  return callAction<SelfPracticeSimilarResponse>('getSelfPracticeSimilarQuestions', {
    ...rest,
    ...buildStudentCreds(sessionToken),
  });
}

export async function setStudentLearningMode(input: {
  sessionToken: string;
  mode: StudentLearningMode;
}): Promise<{
  ok: boolean;
  learningMode: StudentLearningMode;
  effectiveTier: EffectiveStudentTier;
  entitlements: StudentEntitlements;
}> {
  return callAction('setStudentLearningMode', {
    mode: input.mode,
    ...buildStudentCreds(input.sessionToken),
  });
}

export type TierUpgradePreviewResponse = {
  allowed: boolean;
  reason?: string;
  requiresClassCode?: boolean;
  currentTier: EffectiveStudentTier;
  targetTier: EffectiveStudentTier;
  targetPackageId: string;
  targetPackageLabel: string;
  targetAmountVnd: number;
  targetDays: number;
  creditVnd: number;
  payableVnd: number;
  creditRule: 'none' | 'full_48h' | 'pro_rata' | 'exam_pack_unused';
  sprintWarning: boolean;
  sprintWarningMessage?: string;
  schoolYear: string;
};

export async function previewTierUpgrade(input: {
  sessionToken: string;
  targetPackageId: string;
}): Promise<TierUpgradePreviewResponse> {
  return callAction<TierUpgradePreviewResponse>('previewTierUpgrade', {
    targetPackageId: input.targetPackageId,
    ...buildStudentCreds(input.sessionToken),
  });
}

export type AdaptiveSocraticTurnResponse = {
  sessionId: number;
  reply: string;
  turn: number;
  maxTurns: number;
  resolved: boolean;
  canContinue: boolean;
};

export async function adaptiveSocraticTurn(input: {
  sessionToken: string;
  questionSource: 'bank' | 'library' | 'lesson';
  questionId: number;
  sessionId?: number;
  selectedOption?: string;
  studentReply?: string;
}): Promise<AdaptiveSocraticTurnResponse> {
  return callAction<AdaptiveSocraticTurnResponse>('adaptiveSocraticTurn', input);
}

export type AdaptivePaperScanResponse = {
  summary: string;
  questions: {
    questionText: string;
    selectedOption: string;
    correctOption: string;
    isCorrect: boolean;
    knowledgeCode: string;
    confidence: number;
    errorType: string;
    feedback: string;
  }[];
  masteryUpdated: number;
};

export async function adaptiveAnalyzePaperScan(input: {
  sessionToken: string;
  imageBase64: string;
  mimeType: 'image/jpeg' | 'image/png';
  knowledgeCodeHint?: string;
}): Promise<AdaptivePaperScanResponse> {
  return callAction<AdaptivePaperScanResponse>('adaptiveAnalyzePaperScan', input);
}

// ---- Khảo sát năng lực đầu vào Step 2 (intake, migration 0059) ----

export type IntakeDomain = { code: string; label: string; knowledgeCodes: string[] };

export type StudentIntakeConfigResponse = {
  grade: string;
  domains: IntakeDomain[];
  domainsByGrade: Record<string, IntakeDomain[]>;
  profile: StudentProfile;
};

export async function getStudentIntakeConfig(
  sessionToken: string,
  grade?: StudentGrade,
  signal?: AbortSignal,
): Promise<StudentIntakeConfigResponse> {
  return callAction<StudentIntakeConfigResponse>(
    'getStudentIntakeConfig',
    { sessionToken, ...(grade ? { grade } : {}) },
    { retryOnNetworkError: true, signal },
  );
}

export type SaveStudentIntakeResponse = {
  ok: boolean;
  academicTier: string;
  academicTierLabel: string;
  baseP: number;
  insertedPriors: number;
  skippedPriors: number;
  intakeAiNote: string;
  profile: StudentProfile;
};

export async function saveStudentIntake(input: {
  sessionToken: string;
  grade: StudentGrade;
  recentMathScore: number | null;
  recentMathScoreLabel?: string;
  strongDomains: string[];
  weakDomains: string[];
  province?: string;
  schoolName?: string;
  purpose?: StudentPurpose;
  examInterests?: ExamInterest[];
}): Promise<SaveStudentIntakeResponse> {
  return callAction<SaveStudentIntakeResponse>('saveStudentIntake', input);
}

// ===== Đồng bộ Trộn đề Word (.docx) & LaTeX (.tex) + Ví lượt VietQR SePay + Quản trị Admin =====
export interface ShuffleCreditPackage {
  id: string;
  label: string;
  credits: number;
  amountVnd: number;
}

export interface ShuffleStatusInfo {
  available: boolean;
  texAvailable: boolean;
  isOwner: boolean;
  billingEnabled: boolean;
  sepayConfigured: boolean;
  sepayAutoEnabled?: boolean;
  courseSalesEnabled?: boolean;
  bankConfigured: boolean;
  credits: number;
  totalPurchased: number;
  maxVersionsAllowed: number;
  freeCreditsOnSignup: number;
  packages: ShuffleCreditPackage[];
}

export interface ShuffleAnalyzeQuestion {
  index: number;
  stem: string;
  options: string[];
  statements: string[];
  answer: string | null;
  answer_source?: 'detected' | 'ai_suggested' | null;
  ai_hint?: string | null;
}

export interface ShuffleAnalyzePart {
  part: string;
  kind: string;
  title?: string;
  count: number;
  questions: ShuffleAnalyzeQuestion[];
}

export interface ShuffleAnalyzeResponse {
  source: string;
  size: number;
  source_format?: 'docx' | 'tex';
  detected_exam_code?: string | null;
  needs_ai_normalize?: boolean;
  total_questions: number;
  total_formulas?: number;
  total_images?: number;
  warnings?: string[];
  parts: ShuffleAnalyzePart[];
  normalized_tex?: string;
  ai_solved_count?: number;
  ai_solved_keys?: Record<string, number[]>;
  ai_mode_used?: 'solve_missing' | 'full_normalize';
  ai_remaining_quota?: number | null;
}

export interface ShuffleVersionResult {
  exam_code: string | null;
  seed: number;
  total_questions: number;
  files: {
    exam?: string;
    answer_key?: string | null;
    exam_tex?: string;
    exam_docx?: string;
    answer_key_tex?: string;
    answer_key_docx?: string;
    mapping_csv: string;
  };
  parts: {
    part: string;
    kind: string;
    title?: string;
    count: number;
    questions: {
      index: number;
      orig_index: number;
      stem?: string;
      answer: string;
      perm: number[];
    }[];
  }[];
}

export interface ShuffleRunResponse {
  job_id: string;
  source_format?: 'docx' | 'tex';
  status: string;
  seed: number;
  count: number;
  unlocked?: boolean;
  creditsRemaining?: number;
  zip: string | null;
  results: ShuffleVersionResult[];
}

export interface SepayPgCheckout {
  checkoutUrl: string;
  fields: Record<string, string | number>;
  env: 'sandbox' | 'production';
}

export interface SepayPgPublicStatus {
  env: 'sandbox' | 'production';
  merchantId: string;
  secretKeyMasked: string;
  hasSecretKey: boolean;
  configured: boolean;
  source: 'admin' | 'file' | 'env' | 'none';
  checkoutUrl: string | null;
  ipnPath: string;
}

export interface ShuffleActiveOrder {
  orderCode: string;
  packageId: string;
  packageLabel: string;
  credits: number;
  amountVnd: number;
  qrPayload: string | null;
  sepayPgCheckout?: SepayPgCheckout | null;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  sepayConfigured: boolean;
}

export interface ShuffleAdminOverview {
  settings: {
    billingEnabled: boolean;
    sepayAutoEnabled: boolean;
    courseSalesEnabled: boolean;
    freeCreditsOnSignup: number;
    freeMaxVersions: number;
    paidMaxVersions: number;
    maxFreeAccountsPerIp30d: number;
    packages: ShuffleCreditPackage[];
  };
  sepayPg?: SepayPgPublicStatus;
  orders: {
    id: number;
    orderCode: string;
    teacherEmail: string;
    credits: number;
    amountVnd: number;
    status: string;
    paidVia: string | null;
    createdAt: number;
  }[];
  sepayLogs?: {
    id: number;
    sepayTransactionId: string;
    receivedAt: number;
    status: string;
    note: string;
  }[];
  teachers: {
    id: number;
    name: string;
    email: string;
    status: string;
    credits: number;
    totalPurchased: number;
  }[];
}

let cachedDeviceFp: string | null = null;
async function getMobileDeviceFp(): Promise<string> {
  if (cachedDeviceFp) return cachedDeviceFp;
  try {
    const saved = await AsyncStorage.getItem('ht-shuffle-dfp');
    if (saved) {
      cachedDeviceFp = saved;
      return saved;
    }
    const gen = Array.from({ length: 24 }, () => Math.floor(Math.random() * 16).toString(16)).join('');
    await AsyncStorage.setItem('ht-shuffle-dfp', gen);
    cachedDeviceFp = gen;
    return gen;
  } catch {
    return 'mobile-client';
  }
}

async function callShuffleEndpoint<T>(
  path: string,
  creds: TeacherCreds,
  opts: { method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const method = opts.method ?? 'GET';
  const bearerToken = (creds.teacherToken || ownerCookieToken || '').trim();
  const headers: Record<string, string> = {
    'x-device-fp': await getMobileDeviceFp(),
    'x-request-id': newActionCallId(),
    'x-hghd-client': 'mobile',
  };
  if (bearerToken) {
    headers.authorization = `Bearer ${bearerToken}`;
  }
  const hasJsonBody = opts.body !== undefined || method === 'POST';
  if (hasJsonBody) {
    headers['content-type'] = 'application/json';
  }
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    credentials: 'omit',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : method === 'POST' ? '{}' : undefined,
    signal: opts.signal,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok && res.status !== 402) {
    const rawErr = typeof data.error === 'string' ? data.error : `Lỗi kết nối máy trộn (${res.status})`;
    const code = typeof data.code === 'string' ? data.code : undefined;
    throw new Error(sanitizeMobileInfraErrorMessage(rawErr, code));
  }
  return data as T;
}

export function buildShuffleAuthHeaders(creds: TeacherCreds): Record<string, string> {
  const headers: Record<string, string> = {
    'x-request-id': newActionCallId(),
    'x-hghd-client': 'mobile',
  };
  const bearerToken = (ownerCookieToken || creds.teacherToken || '').trim();
  if (bearerToken) {
    headers.authorization = `Bearer ${bearerToken}`;
  }
  return headers;
}

export function buildShuffleFileUrl(rawPath: string, _creds: TeacherCreds, docxJobId?: string): string {
  let path = rawPath;
  if (docxJobId && !rawPath.startsWith('/api/docx-shuffle/')) {
    const segs = rawPath.split('/');
    const fName = segs[segs.length - 1] || rawPath;
    path = `/api/docx-shuffle/jobs/${encodeURIComponent(docxJobId)}/files/${encodeURIComponent(fName)}`;
  }
  // Hợp đồng v9.9 P1: tuyệt đối KHÔNG gắn ?ownerToken= hoặc ?teacherToken= lên query URL!
  return sanitizeOutboundUrlNoQueryTokens(`${API_BASE}${path}`);
}

/**
 * Xin vé tải tệp ngắn hạn (120s, khóa đúng 1 đường dẫn file trộn) bằng header/cookie phiên hợp lệ,
 * giúp Linking.openURL tải tệp an toàn mà không bao giờ đặt session token lên URL.
 */
export async function buildAuthenticatedShuffleDownloadUrl(
  rawPathOrUrl: string,
  creds: TeacherCreds,
  docxJobId?: string,
): Promise<string> {
  const cleanUrl = rawPathOrUrl.startsWith('http://') || rawPathOrUrl.startsWith('https://')
    ? sanitizeOutboundUrlNoQueryTokens(rawPathOrUrl)
    : buildShuffleFileUrl(rawPathOrUrl, creds, docxJobId);
  let targetPath = cleanUrl;
  try {
    targetPath = new URL(cleanUrl).pathname;
  } catch {
    if (!targetPath.startsWith('/')) targetPath = `/${targetPath}`;
  }
  const ticketRes = await callShuffleEndpoint<{ ok?: boolean; ticket?: string; expiresInSec?: number }>(
    '/api/docx-shuffle/download-ticket',
    creds,
    { method: 'POST', body: { path: targetPath } },
  );
  if (!ticketRes?.ticket) {
    throw new Error('Không tạo được vé tải tệp an toàn. Hãy thử lại.');
  }
  const sep = cleanUrl.includes('?') ? '&' : '?';
  return `${cleanUrl}${sep}dlTicket=${encodeURIComponent(ticketRes.ticket)}`;
}

export function getShuffleStatus(creds: TeacherCreds, signal?: AbortSignal): Promise<ShuffleStatusInfo> {
  return callShuffleEndpoint<ShuffleStatusInfo>('/api/docx-shuffle/status', creds, { signal });
}

export function analyzeTexShuffle(
  creds: TeacherCreds,
  input: { texSource: string; fileName: string },
): Promise<ShuffleAnalyzeResponse> {
  return callShuffleEndpoint<ShuffleAnalyzeResponse>('/api/docx-shuffle/tex/analyze', creds, {
    method: 'POST',
    body: input,
  });
}

export function aiPreprocessTexShuffle(
  creds: TeacherCreds,
  texSource: string,
  fileName: string,
  mode: 'auto' | 'solve_missing' | 'full_normalize' = 'auto',
): Promise<ShuffleAnalyzeResponse> {
  return callShuffleEndpoint<ShuffleAnalyzeResponse>('/api/docx-shuffle/tex/ai-preprocess', creds, {
    method: 'POST',
    body: { texSource, fileName, mode },
  });
}

export function runTexShuffle(creds: TeacherCreds, input: Record<string, unknown>): Promise<ShuffleRunResponse> {
  return callShuffleEndpoint<ShuffleRunResponse>('/api/docx-shuffle/tex/shuffle', creds, {
    method: 'POST',
    body: input,
  });
}

export function analyzeDocxBase64Shuffle(
  creds: TeacherCreds,
  input: { fileName: string; fileBase64: string },
): Promise<ShuffleAnalyzeResponse> {
  return callShuffleEndpoint<ShuffleAnalyzeResponse>('/api/docx-shuffle/analyze-base64', creds, {
    method: 'POST',
    body: input,
  });
}

export function runDocxBase64Shuffle(creds: TeacherCreds, input: Record<string, unknown>): Promise<ShuffleRunResponse> {
  return callShuffleEndpoint<ShuffleRunResponse>('/api/docx-shuffle/shuffle-base64', creds, {
    method: 'POST',
    body: input,
  });
}

export function unlockShuffleJob(
  creds: TeacherCreds,
  kind: 'docx' | 'tex',
  jobId: string,
): Promise<{ unlocked: boolean; needPayment?: boolean; creditsRemaining?: number }> {
  return callShuffleEndpoint(`/api/docx-shuffle/jobs/${kind}/${encodeURIComponent(jobId)}/unlock`, creds, {
    method: 'POST',
  });
}

export function createShuffleOrder(creds: TeacherCreds, packageId: string): Promise<ShuffleActiveOrder> {
  return callShuffleEndpoint<ShuffleActiveOrder>('/api/docx-shuffle/orders/create', creds, {
    method: 'POST',
    body: { packageId },
  });
}

export function getShuffleOrderStatus(
  creds: TeacherCreds,
  orderCode: string,
): Promise<{ found: boolean; status?: string; walletCredits?: number }> {
  return callShuffleEndpoint(`/api/docx-shuffle/orders/${encodeURIComponent(orderCode)}`, creds);
}

export function getShuffleAdminOverview(creds: TeacherCreds, signal?: AbortSignal): Promise<ShuffleAdminOverview> {
  return callShuffleEndpoint<ShuffleAdminOverview>('/api/docx-shuffle/admin/overview', creds, { signal });
}

export function saveShuffleAdminSettings(creds: TeacherCreds, settings: Record<string, unknown>): Promise<unknown> {
  return callShuffleEndpoint('/api/docx-shuffle/admin/settings', creds, { method: 'POST', body: settings });
}

export function adminGrantShuffleCredits(
  creds: TeacherCreds,
  input: { email?: string; teacherId?: number; delta: number },
): Promise<{ teacherId: number; email: string; credits: number }> {
  return callShuffleEndpoint('/api/docx-shuffle/admin/grant-credits', creds, { method: 'POST', body: input });
}

export function adminMarkShuffleOrderPaid(
  creds: TeacherCreds,
  orderCode: string,
): Promise<{ ok: boolean; creditsAdded: number }> {
  return callShuffleEndpoint('/api/docx-shuffle/admin/mark-paid', creds, { method: 'POST', body: { orderCode } });
}

// ============================================================================
// PHÂN HỆ TAB "💬 HỎI LIỀN" ĐA PHƯƠNG THỨC (migration 0068)
// ============================================================================
export type QuickAskQuota = {
  allowed: boolean;
  reason?: 'LOCKED_OFF_TOPIC' | 'NEED_PLUS_UPGRADE' | 'PLUS_DAILY_CAP';
  isPlus: boolean;
  billingEnabled: boolean;
  used: number;
  limit: number;
  remaining: number;
  offTopicCount: number;
  lockedUntil: number | null;
  lockRemainingSec: number;
};

export type QuickAskThread = {
  id: number;
  title: string;
  contextKind: 'general' | 'bank' | 'library' | 'lesson';
  contextId: number | null;
  updatedAt: number;
};

export type QuickAskMessage = {
  id: number;
  role: 'student' | 'tutor';
  textContent: string;
  imageUrl: string | null;
  hasAudio: boolean;
  audioDurationSec: number | null;
  formulaSummaryTex: string;
  isMathTopic: boolean;
  multiProblemNoted: boolean;
  createdAt: number;
};

export type QuickAskStateResponse = {
  quota: QuickAskQuota;
  threads: QuickAskThread[];
  activeThreadId: number | null;
  messages: QuickAskMessage[];
};

export type AskQuickMathTutorResult = {
  ok: boolean;
  threadId: number | null;
  needPlusUpgrade: boolean;
  lockedOffTopic: boolean;
  isMathTopic: boolean;
  multiProblemDetected: boolean;
  studentMessageId: number | null;
  tutorMessageId: number | null;
  studentImageUrl: string | null;
  transcriptSummary: string;
  replyTex: string;
  formulaSummaryTex: string;
  quota: QuickAskQuota;
};

export async function getQuickAskState(input: {
  sessionToken?: string;
  accessCode?: string;
  threadId?: number;
}): Promise<QuickAskStateResponse> {
  return callAction<QuickAskStateResponse>('getQuickAskState', {
    ...buildStudentCreds({ sessionToken: input.sessionToken, accessCode: input.accessCode }),
    ...(input.threadId ? { threadId: input.threadId } : {}),
  });
}

export async function createQuickAskThread(input: {
  sessionToken?: string;
  accessCode?: string;
  title?: string;
  contextKind?: 'general' | 'bank' | 'library' | 'lesson';
  contextId?: number;
}): Promise<{ threadId: number; title: string }> {
  return callAction('createQuickAskThread', {
    ...buildStudentCreds({ sessionToken: input.sessionToken, accessCode: input.accessCode }),
    ...(input.title ? { title: input.title } : {}),
    contextKind: input.contextKind ?? 'general',
    ...(input.contextId ? { contextId: input.contextId } : {}),
  });
}

export async function deleteQuickAskThread(input: {
  sessionToken?: string;
  accessCode?: string;
  threadId: number;
}): Promise<{ ok: true }> {
  return callAction('deleteQuickAskThread', {
    ...buildStudentCreds({ sessionToken: input.sessionToken, accessCode: input.accessCode }),
    threadId: input.threadId,
  });
}

export async function askQuickMathTutor(input: {
  sessionToken?: string;
  accessCode?: string;
  threadId?: number;
  text?: string;
  imageBase64?: string;
  imageMimeType?: 'image/jpeg' | 'image/png' | 'image/webp';
  audioBase64?: string;
  audioMimeType?: 'audio/webm' | 'audio/mp4' | 'audio/ogg' | 'audio/mpeg' | 'audio/wav';
  audioDurationSec?: number;
  contextKind?: 'general' | 'bank' | 'library' | 'lesson';
  contextId?: number;
  contextLabel?: string;
  askMode?: 'concept' | 'step_by_step' | 'hard_trap' | 'check_one_question';
}): Promise<AskQuickMathTutorResult> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<AskQuickMathTutorResult>('askQuickMathTutor', {
    ...rest,
    text: input.text ?? '',
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

// ===== Cấu hình công khai Chế độ Thương mại & Máy tính Casio ảo =====

export type PublicComplianceConfig = {
  commerceMode: 'live' | 'review' | 'hidden';
  enableStudentPlusSales: boolean;
  enableTeacherPlanSales: boolean;
  enableCourseSales: boolean;
  enableCasioEmulator: boolean;
  forceCasioInReview: boolean;
  casioVisible: boolean;
  updatedAt: number;
};

export async function getPublicComplianceConfig(
  signal?: AbortSignal,
): Promise<PublicComplianceConfig> {
  return callAction<PublicComplianceConfig>(
    'getPublicComplianceConfig',
    {},
    { retryOnNetworkError: true, signal },
  );
}

// ===== Chia sẻ Khung nội dung 3 tầng (/s/:loai/:slug) =====

export type SharedFrameType = 'casio' | 'cau-hoi' | 'kien-thuc';

export type SharedFormulaCardPreview = {
  slug: string;
  title: string;
  tier: 'core' | 'fast_trick' | 'param_m';
  formulaTex: string;
  tipTex: string;
};

export type SharedFrameFound = {
  found: true;
  type: SharedFrameType;
  slug: string;
  canonicalPath: string;
  tier: 'public' | 'login' | 'paid';
  unlocked: boolean;
  requiredTier?: 'login' | 'paid';
  viewerRole: 'guest' | 'student_free' | 'student_plus' | 'teacher' | 'owner';
  title: string;
  grade: string;
  topicName: string;
  badge: string;
  stem: string;
  sharedStemTex?: string;
  questionType?: 'multiple_choice' | 'true_false' | 'short_answer' | 'essay';
  choices: string[];
  activeCalc: '580' | '880';
  certaintyLevel?: 'exact' | 'heuristic_warning';
  teaserLine?: string;
  correctAnswer?: string;
  solution?: string;
  steps580?: string;
  steps880?: string;
  keys580?: string[];
  keys880?: string[];
  warningNote?: string;
  videoUrl580?: string;
  videoUrl880?: string;
  casioSkillCode?: string;
  formulaCards?: SharedFormulaCardPreview[];
};

export type SharedFrameResponse =
  | SharedFrameFound
  | {
      found: false;
      reason: string;
    };

export async function getSharedFrame(
  input: {
    type: SharedFrameType;
    slug: string;
    calc?: '580' | '880';
    sessionToken?: string | null;
    teacherToken?: string | null;
  },
  signal?: AbortSignal,
): Promise<SharedFrameResponse> {
  const payload: Record<string, unknown> = {
    type: input.type,
    slug: input.slug,
  };
  if (input.calc === '580' || input.calc === '880') payload.calc = input.calc;
  if (input.teacherToken) {
    payload.teacherToken = input.teacherToken;
  } else if (input.sessionToken) {
    Object.assign(payload, buildStudentCreds({ sessionToken: input.sessionToken }));
  }
  return callAction<SharedFrameResponse>('getSharedFrame', payload, {
    retryOnNetworkError: true,
    signal,
  });
}

export async function getQuestionShareSlug(input: {
  questionId: number;
  calc?: '580' | '880';
}): Promise<{ shareable: boolean; slug: string | null; path: string | null }> {
  return callAction('getQuestionShareSlug', {
    questionId: input.questionId,
    ...(input.calc ? { calc: input.calc } : {}),
  });
}

// ===== Đợt 3/4: Xác nhận ngày thi 1 lần, Lịch thi động theo trường & Báo lỗi / Góp ý =====

export type FeedbackCategory =
  | 'wrong_answer'
  | 'tex_display'
  | 'video_issue'
  | 'feature_idea'
  | 'other';

export type FeedbackTargetKind =
  | 'bank_question'
  | 'library_question'
  | 'casio_skill'
  | 'solution_video'
  | 'app';

export async function submitStudentFeedback(input: {
  sessionToken?: string;
  accessCode?: string;
  category: FeedbackCategory;
  targetKind?: FeedbackTargetKind;
  targetId?: number | null;
  pageUrl?: string;
  message: string;
}): Promise<{ ok: true; id: number }> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction('submitStudentFeedback', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export async function confirmStudentExamDate(input: {
  sessionToken?: string;
  accessCode?: string;
  upcomingExamKind: 'GK1' | 'HK1' | 'GK2' | 'HK2';
  upcomingExamDate: string;
  termKey: string;
}): Promise<{ ok: true; profile: Record<string, unknown> }> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction('confirmStudentExamDate', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export type SchoolExamScheduleItem = {
  id: number;
  schoolName: string;
  schoolKey: string;
  grade: 'all' | '10' | '11' | '12';
  examKind: 'GK1' | 'HK1' | 'GK2' | 'HK2';
  examDate: string;
  note: string;
  updatedAt: number;
};

export async function listSchoolExamSchedules(
  signal?: AbortSignal,
): Promise<{ schedules: SchoolExamScheduleItem[] }> {
  return callAction('listSchoolExamSchedules', {}, { retryOnNetworkError: true, signal });
}

// ===== Đợt 4/4: Tab Video kiểu TikTok — Feed cá nhân hóa, Tim/Lưu & Bình luận =====

export type FeedVideoItem = {
  key: string;
  targetKind: 'casio_skill' | 'solution_video' | 'course_lesson';
  targetId: number;
  slug: string;
  category: 'calculator' | 'lesson';
  title: string;
  subtitle: string;
  grade: string;
  reasonTag: string;
  videoUrl: string | null;
  video580Url: string | null;
  video880Url: string | null;
  steps580Tex: string;
  steps880Tex: string;
  keys580: string[];
  keys880: string[];
  promptTex: string;
  expectedTex: string;
  tipTex: string;
  locked: boolean;
  lockReason: 'login_required' | 'plus_required' | null;
  accessTier: 'storefront' | 'free_member' | 'plus';
  unlockedToday: boolean;
  liked: boolean;
  saved: boolean;
  likeCount: number;
  commentCount: number;
  watched: boolean;
  sharePath: string;
};

export type StudentVideoFeedResponse = {
  items: FeedVideoItem[];
  nextCursor: number | null;
  totalCount: number;
  remainingFreeUnlocksToday: number;
  isPlus: boolean;
};

export type VideoCommentItem = {
  id: number;
  targetKind: 'casio_skill' | 'solution_video';
  targetId: number;
  targetSummary: string;
  authorRole: 'student' | 'teacher' | 'admin';
  authorId: number;
  authorName: string;
  content: string;
  createdAt: number;
  canDelete: boolean;
};

export async function getStudentVideoFeed(
  input: {
    sessionToken?: string;
    accessCode?: string;
    category: 'calculator' | 'lesson';
    savedOnly?: boolean;
    cursor?: number;
    limit?: number;
  },
  signal?: AbortSignal,
): Promise<StudentVideoFeedResponse> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction<StudentVideoFeedResponse>(
    'getStudentVideoFeed',
    { ...rest, ...buildStudentCreds({ sessionToken, accessCode }) },
    { retryOnNetworkError: true, signal },
  );
}

export async function toggleStudentFeedVideoMark(input: {
  sessionToken?: string;
  accessCode?: string;
  targetKind: 'casio_skill' | 'solution_video' | 'course_lesson';
  targetId: number;
  liked?: boolean;
  saved?: boolean;
  markWatched?: boolean;
}): Promise<{ ok: true; liked: boolean; saved: boolean; likeCount: number }> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction('toggleStudentFeedVideoMark', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export async function listVideoComments(
  input: {
    sessionToken?: string;
    accessCode?: string;
    targetKind: 'casio_skill' | 'solution_video';
    targetId: number;
    limit?: number;
  },
  signal?: AbortSignal,
): Promise<{ totalCount: number; comments: VideoCommentItem[] }> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction(
    'listVideoComments',
    { ...rest, ...buildStudentCreds({ sessionToken, accessCode }) },
    { retryOnNetworkError: true, signal },
  );
}

export async function postVideoComment(input: {
  sessionToken?: string;
  accessCode?: string;
  targetKind: 'casio_skill' | 'solution_video';
  targetId: number;
  content: string;
}): Promise<{ ok: true; comment: Omit<VideoCommentItem, 'targetSummary' | 'canDelete'> }> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction('postVideoComment', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

export async function deleteVideoComment(input: {
  sessionToken?: string;
  accessCode?: string;
  commentId: number;
}): Promise<{ ok: true }> {
  const { sessionToken, accessCode, ...rest } = input;
  return callAction('deleteVideoComment', {
    ...rest,
    ...buildStudentCreds({ sessionToken, accessCode }),
  });
}

// ===== [HOCGIHOCDI_LESSON_PLAYER_4STEPS_MOBILE_V1] Phòng học 4 bước (Lesson Study Player) =====

export async function getLessonStudyRoom(input: Record<string, unknown>): Promise<any> {
  return callAction('getLessonStudyRoom', input, { retryOnNetworkError: true });
}

export async function recordLessonStudyMedia(input: Record<string, unknown>): Promise<any> {
  return callAction('recordLessonStudyMedia', input);
}

export async function submitLessonQuickCheck(input: Record<string, unknown>): Promise<any> {
  return callAction('submitLessonQuickCheck', input);
}

export async function submitLessonExerciseAttempt(input: Record<string, unknown>): Promise<any> {
  return callAction('submitLessonExerciseAttempt', input);
}

export async function getLessonTwinExercise(input: Record<string, unknown>): Promise<any> {
  return callAction('getLessonTwinExercise', input, { retryOnNetworkError: true });
}





// ===== V3.7: API Quản trị Đơn hàng, Đèn LED SePay & Gmail dành cho Chủ sở hữu trên Mobile =====
export type MobileOwnerPaymentEmailOverviewV37 = {
  payment?: {
    webhookAuthMode?: 'smart' | 'strict' | 'none';
    webhookSecretConfigured?: boolean;
    webhookSecretMasked?: string;
    sepayApiTokenConfigured?: boolean;
    sepayApiTokenMasked?: string;
    pgEnabled?: boolean;
  };
  email?: {
    enabled?: boolean;
    provider?: string;
    anyConfigured?: boolean;
    gmailUser?: string;
    gmailAppPasswordConfigured?: boolean;
    gmailAppPasswordMasked?: string;
  };
  checkoutUi?: {
    showAccountHolderOnCheckout?: boolean;
    customAccountHolderLabel?: string;
    showCardPaymentOption?: boolean;
  };
  forensicLogs?: Array<{
    id: number;
    received_at: number;
    auth_scheme: string;
    auth_valid: number;
    order_code: string;
    amount_in: number;
    content: string;
    process_result: string;
  }>;
};

async function callOwnerCmsEndpointMobileV37<T>(
  cmsPath: string,
  creds: TeacherCreds,
  opts: { method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal } = {},
): Promise<T> {
  const method = opts.method ?? 'GET';
  const bearerToken = (ownerCookieToken || creds.teacherToken || '').trim();
  const headers: Record<string, string> = {
    'x-request-id': newActionCallId(),
    'x-hghd-client': 'mobile',
  };
  if (bearerToken) {
    headers.authorization = `Bearer ${bearerToken}`;
  }
  if (opts.body !== undefined || method === 'POST') {
    headers['content-type'] = 'application/json';
  }
  const res = await fetch(`${API_BASE}${cmsPath}`, {
    method,
    credentials: 'omit',
    headers,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : method === 'POST' ? '{}' : undefined,
    signal: opts.signal,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const rawErr = typeof data.error === 'string' ? data.error : `Lỗi máy chủ (${res.status})`;
    const code = typeof data.code === 'string' ? data.code : undefined;
    throw new Error(sanitizeMobileInfraErrorMessage(rawErr, code));
  }
  return data as T;
}

export function pruneDraftOrdersOwnerMobile(
  creds: TeacherCreds,
): Promise<{ ok: boolean; deletedCount: number }> {
  return callOwnerCmsEndpointMobileV37('/api/docx-shuffle/admin/cms/prune-draft-orders', creds, {
    method: 'POST',
    body: {},
  });
}

export function getPaymentEmailOverviewOwnerMobile(
  creds: TeacherCreds,
  signal?: AbortSignal,
): Promise<MobileOwnerPaymentEmailOverviewV37> {
  return callOwnerCmsEndpointMobileV37('/api/docx-shuffle/admin/cms/payment-email-overview', creds, {
    signal,
  });
}

export function savePaymentConfigOwnerMobile(
  creds: TeacherCreds,
  patch: Record<string, unknown>,
): Promise<{ ok: boolean }> {
  return callOwnerCmsEndpointMobileV37('/api/docx-shuffle/admin/cms/save-payment-config', creds, {
    method: 'POST',
    body: patch,
  });
}

export function saveEmailConfigOwnerMobile(
  creds: TeacherCreds,
  patch: Record<string, unknown>,
): Promise<{ ok: boolean }> {
  return callOwnerCmsEndpointMobileV37('/api/docx-shuffle/admin/cms/save-email-config', creds, {
    method: 'POST',
    body: patch,
  });
}

export function sendTestEmailOwnerMobile(
  creds: TeacherCreds,
  toEmail: string,
): Promise<{ ok: boolean; error?: string; provider?: string }> {
  return callOwnerCmsEndpointMobileV37('/api/docx-shuffle/admin/cms/test-email', creds, {
    method: 'POST',
    body: { toEmail },
  });
}

export function saveCheckoutUiConfigOwnerMobile(
  creds: TeacherCreds,
  checkoutUiPatch: Record<string, unknown>,
): Promise<{ ok: boolean }> {
  return callOwnerCmsEndpointMobileV37('/api/docx-shuffle/admin/cms/save-ui-config', creds, {
    method: 'POST',
    body: { checkoutUi: checkoutUiPatch },
  });
}

// ============================================================================
// HỢP ĐỒNG THI CÔNG KỸ THUẬT v9.9 — MOBILE RPC WRAPPERS (ANDROID APK / IOS IPA)
// ============================================================================

export * from './securityContractV99';

export function revokeAllMySessionsMobile(input: {
  sessionToken?: string;
  teacherToken?: string;
}): Promise<{ ok: boolean; newSessionEpoch: number }> {
  return callAction('revokeAllMySessions', input);
}

export function pauseEntitlementLeaveMobile(
  sessionToken: string,
  entitlementId: number,
): Promise<{ ok: boolean; frozenRemainingMs: number; autoResumeAtMs: number }> {
  return callAction('pauseEntitlementLeave', { sessionToken, entitlementId });
}

export function resumeEntitlementLeaveMobile(
  sessionToken: string,
  entitlementId: number,
): Promise<{ ok: boolean; newExpiresAtMs: number; freezeUsedMs: number }> {
  return callAction('resumeEntitlementLeave', { sessionToken, entitlementId });
}

export function requestGradeChangeMobile(
  sessionToken: string,
  targetGrade: '10' | '11' | '12',
  reason = '',
): Promise<{ appliedImmediately: boolean; lockedAfter24h: boolean }> {
  return callAction('requestGradeChange', { sessionToken, targetGrade, reason });
}

export function manageCourseTeachersMobile(
  creds: TeacherCreds,
  input: {
    courseId: number;
    targetTeacherId: number;
    role: 'co_teacher' | 'ta';
    canPublishOpenLink?: boolean;
    status?: 'active' | 'revoked';
  },
): Promise<{ ok: boolean }> {
  return callAction('manageCourseTeachers', {
    ...input,
    ...(creds.teacherToken ? { teacherToken: creds.teacherToken } : {}),
  });
}

export function initiateOwnershipTransferMobile(
  creds: TeacherCreds,
  input: { resourceKind: 'course' | 'library_exam'; resourceId: number; toTeacherId: number },
): Promise<{ transferId: number; expiresAtMs: number }> {
  return callAction('initiateOwnershipTransfer', {
    ...input,
    ...(creds.teacherToken ? { teacherToken: creds.teacherToken } : {}),
  });
}

export function acceptOwnershipTransferMobile(
  creds: TeacherCreds,
  transferId: number,
): Promise<{ ok: boolean }> {
  return callAction('acceptOwnershipTransfer', {
    transferId,
    ...(creds.teacherToken ? { teacherToken: creds.teacherToken } : {}),
  });
}

export function listApprovalTicketsMobile(
  creds: TeacherCreds,
  status?: 'pending' | 'approved' | 'consumed' | 'rejected',
): Promise<{ tickets: Array<Record<string, unknown>> }> {
  return callAction(
    'listApprovalTickets',
    {
      ...(status ? { status } : {}),
      ...(creds.teacherToken ? { teacherToken: creds.teacherToken } : {}),
    },
    { retryOnNetworkError: true },
  );
}

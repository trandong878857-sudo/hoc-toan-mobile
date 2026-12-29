// Đồng bộ toàn bộ API Giai đoạn 3 (Showroom 10+10, Đếm ngược 5 kỳ thi 2027, Phễu Email 2K9)
// và 13 mục Góp ý Trải nghiệm Đợt 2 sang ứng dụng gốc hoc-toan-mobile (Android & iOS).
import { useEffect, useState } from 'react';
import { Share } from 'react-native';
import {
  buildStudentCreds,
  callAction,
  resolveMediaUrl,
  type ExamLibraryListResponse,
  type ExamLibrarySummary,
  type QuestionBankResponse,
  type TeacherCreds,
} from './api';

export type MobileExamCountdownItem = {
  id: string;
  code: 'SAT_SPRING' | 'VACT_1' | 'VACT_2' | 'HSCA' | 'THPT';
  shortName: string;
  title: string;
  examDateIso: string | null;
  examDateText: string;
  registrationWindowText: string;
  portalLabel: string;
  portalUrl: string;
  tentative?: boolean;
};

export const EXAM_COUNTDOWN_2027_MOBILE: MobileExamCountdownItem[] = [
  {
    id: 'sat-spring-2027',
    code: 'SAT_SPRING',
    shortName: 'Digital SAT',
    title: 'Digital SAT Đợt Xuân (College Board)',
    examDateIso: '2027-03-06',
    examDateText: 'Thứ Bảy, 06/03/2027',
    registrationWindowText: 'Hạn đăng ký dự kiến: 19/02/2027',
    portalLabel: 'satsuite.collegeboard.org',
    portalUrl: 'https://satsuite.collegeboard.org/sat/dates-deadlines',
  },
  {
    id: 'vact-1-2027',
    code: 'VACT_1',
    shortName: 'V-ACT Đợt 1',
    title: 'ĐGNL ĐHQG TP.HCM — Đợt 1',
    examDateIso: '2027-03-28',
    examDateText: 'Chủ nhật, 28/03/2027',
    registrationWindowText: 'Mở cổng đăng ký dự kiến: cuối T1 – T2/2027',
    portalLabel: 'thinangluc.vnuhcm.edu.vn',
    portalUrl: 'https://thinangluc.vnuhcm.edu.vn',
  },
  {
    id: 'hsca-2027',
    code: 'HSCA',
    shortName: 'H-SCA ĐHSP',
    title: 'ĐGNL Chuyên biệt ĐH Sư phạm TP.HCM',
    examDateIso: null,
    examDateText: 'Dự kiến Tháng 4 – Tháng 5/2027',
    registrationWindowText: 'Nhận thông báo ngay khi trường mở cổng',
    portalLabel: 'dgnl.hcmue.edu.vn',
    portalUrl: 'https://dgnl.hcmue.edu.vn',
    tentative: true,
  },
  {
    id: 'vact-2-2027',
    code: 'VACT_2',
    shortName: 'V-ACT Đợt 2',
    title: 'ĐGNL ĐHQG TP.HCM — Đợt 2',
    examDateIso: '2027-05-23',
    examDateText: 'Chủ nhật, 23/05/2027',
    registrationWindowText: 'Mở cổng đăng ký dự kiến: T4/2027',
    portalLabel: 'thinangluc.vnuhcm.edu.vn',
    portalUrl: 'https://thinangluc.vnuhcm.edu.vn',
  },
  {
    id: 'thpt-2027',
    code: 'THPT',
    shortName: 'Tốt nghiệp THPT',
    title: 'Kỳ thi Tốt nghiệp THPT 2027',
    examDateIso: '2027-06-11',
    examDateText: 'Dự kiến 11 – 12/06/2027',
    registrationWindowText: 'Đăng ký trực tuyến dự kiến: cuối T4 – đầu T5/2027',
    portalLabel: 'thisinh.thitotnghiepthpt.edu.vn',
    portalUrl: 'https://thisinh.thitotnghiepthpt.edu.vn',
    tentative: true,
  },
];

export function daysUntilIsoMobile(isoDate: string | null, now = new Date()): number | null {
  if (!isoDate) return null;
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const targetUtc = Date.UTC(parts[0]!, parts[1]! - 1, parts[2]!);
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((targetUtc - todayUtc) / 86_400_000);
}

export function formatCountdownBadgeMobile(isoDate: string | null): string {
  const days = daysUntilIsoMobile(isoDate);
  if (days === null) return 'Chờ lịch mở cổng';
  if (days > 0) return `Còn ${days} ngày`;
  if (days === 0) return 'Thi hôm nay';
  return 'Đã diễn ra';
}

export async function subscribeExamAlertMobile(input: {
  email: string;
  studentName?: string;
  grade?: '10' | '11' | '12';
  examKeys: Array<'vact' | 'hsca' | 'sat' | 'thpt'>;
  personalDataConsent: boolean;
  sessionToken?: string;
}): Promise<{ ok: boolean; subscriberId?: number; welcomeQueued?: boolean; message?: string }> {
  return callAction('subscribeExamRegistrationAlert', {
    ...input,
    sourceTag: 'mobile_app_2k9',
  });
}

// ===== Gói đề 10+10, Vé 7 ngày (Phương án A) & Khóa 2 tầng SGK / SBT cho Học sinh trên Mobile =====
export type MobileTripwireTargetKey = 'tn' | 'vact' | 'hsca' | 'sat' | 'sgk';

export const MOBILE_TRIPWIRE_SWITCH_OPTIONS: {
  key: MobileTripwireTargetKey;
  label: string;
}[] = [
  { key: 'tn', label: 'THPT 2027' },
  { key: 'vact', label: 'V-ACT' },
  { key: 'hsca', label: 'H-SCA' },
  { key: 'sat', label: 'Digital SAT' },
  { key: 'sgk', label: 'SGK 10–11–12' },
];

export type MobileTripwirePassInfo = {
  active: boolean;
  remainingHours: number;
  remainingDays?: number;
  expiresAt: number;
  target: MobileTripwireTargetKey;
  targetLabel: string;
  targetShortLabel: string;
  linkedCourseId: number | null;
  linkedCourseTitle?: string;
  linkedProductKind?: 'tripwire_pack' | 'exam_pack' | 'course_2tier' | null;
  linkedTargetSegment?: string;
  linkedHasFourStepContent?: boolean;
  studentGrade: '10' | '11' | '12';
};

export type MobileCourseCommercialDetail = {
  courseId: number;
  title: string;
  productKind: 'tripwire_pack' | 'exam_pack' | 'course_2tier';
  targetSegment?: string;
  hasFourStepContent?: boolean;
  enrolled: boolean;
  enrolledTier: 'basic' | 'advanced' | null;
  tripwirePass?: MobileTripwirePassInfo | null;
  examSlots: Array<{
    slotNumber: number;
    original: { title: string; shareToken: string | null; durationMinutes: number } | null;
    twin: { title: string; shareToken: string | null; durationMinutes: number } | null;
  }>;
  lessonItemsByLesson: Record<
    number,
    {
      basicQuestions: Array<{
        questionId: number;
        promptTex: string;
        options: string[];
        answerTex: string;
        explanationTex: string;
      }>;
      advancedPreviewAndUnlocked: Array<{
        questionId: number;
        promptTex: string;
        options: string[];
        answerTex: string;
        explanationTex: string;
        isFreeSample: boolean;
      }>;
      lockedAdvancedCount: number;
    }
  >;
};

export async function getCourseCommercialDetailMobile(
  courseId: number,
  sessionToken?: string,
  signal?: AbortSignal,
): Promise<MobileCourseCommercialDetail> {
  return callAction<MobileCourseCommercialDetail>(
    'getCourseCommercialDetail',
    { courseId, ...buildStudentCreds(sessionToken) },
    { retryOnNetworkError: true, signal },
  );
}

export async function setStudentTripwireTarget(input: {
  target: MobileTripwireTargetKey;
  sessionToken?: string | null;
}): Promise<{ ok: boolean; target: MobileTripwireTargetKey }> {
  return callAction<{ ok: boolean; target: MobileTripwireTargetKey }>(
    'setStudentTripwireTarget',
    {
      ...buildStudentCreds(input.sessionToken),
      target: input.target,
    },
  );
}

export const setStudentTripwireTargetMobile = setStudentTripwireTarget;

// ===== Trạm Quản trị Giáo viên trên Mobile: Bộ đề 10+10 & Gắn Video từng câu hỏi =====
export type MobileStudioExamCandidate = {
  id: number;
  sourceKind: 'generated' | 'library';
  title: string;
  grade: string;
  subtitle: string;
  questionCount: number;
  durationMinutes: number;
};

export type MobileStudioVideoOption = {
  id: number;
  title: string;
  kind: string;
  videoUrl: string;
  bankQuestionId: number | null;
};

export type MobileStudioSlot = {
  slotNumber: number;
  original: {
    itemId: number;
    sourceKind: 'generated' | 'library';
    examId: number;
    title: string;
    durationMinutes: number;
    isFreePreview: boolean;
    shareToken: string | null;
    questionCount: number;
    videoBoundCount: number;
    hardQuestionCount: number;
    hardVideoBoundCount: number;
  } | null;
  twin: {
    itemId: number;
    sourceKind: 'generated' | 'library';
    examId: number;
    title: string;
    durationMinutes: number;
    shareToken: string | null;
    questionCount: number;
    videoBoundCount: number;
  } | null;
};

export type MobileCourseExamPackStudioResponse = {
  course: {
    id: number;
    title: string;
    grade: string;
    status: 'draft' | 'published';
    productKind: 'tripwire_pack' | 'exam_pack' | 'course_2tier';
    targetSegment: string;
    storefrontShelf: 'none' | 'tripwire' | 'exam_10_10' | 'sgk_sbt';
    priceVnd: number;
    listPriceVnd: number;
    advancedPriceVnd: number;
    duoPriceVnd: number;
    badgeText: string;
  };
  recommendedSlotCount: number;
  slots: MobileStudioSlot[];
  generatedExams: MobileStudioExamCandidate[];
  libraryExams: MobileStudioExamCandidate[];
  solutionVideos: MobileStudioVideoOption[];
};

export async function getCourseExamPackStudioMobile(
  creds: TeacherCreds,
  courseId: number,
  signal?: AbortSignal,
): Promise<MobileCourseExamPackStudioResponse> {
  return callAction('getCourseExamPackStudio', { ...creds, courseId }, { retryOnNetworkError: true, signal });
}

export async function linkExamToShowroomSlotMobile(
  creds: TeacherCreds,
  payload: {
    courseId: number;
    slotNumber: number;
    variantRole: 'original' | 'twin';
    sourceKind: 'generated' | 'library';
    examId: number;
    durationMinutes?: number;
    examFlavor?: 'tn_thpt' | 'dgnl' | 'sat_math';
    isFreePreview?: boolean;
  },
): Promise<unknown> {
  return callAction('linkExamToShowroomSlot', { ...creds, ...payload });
}

export async function unlinkExamFromShowroomSlotMobile(
  creds: TeacherCreds,
  payload: { courseId: number; slotNumber: number; variantRole: 'original' | 'twin' },
): Promise<{ ok: true }> {
  return callAction('unlinkExamFromShowroomSlot', { ...creds, ...payload });
}

export async function cloneExamWithNumberSwapMobile(
  creds: TeacherCreds,
  payload: {
    sourceGeneratedExamId: number;
    targetTitle?: string;
    examFlavor?: 'tn_thpt' | 'dgnl' | 'sat_math';
    autoLinkCourseId?: number;
    slotNumber?: number;
    approveImmediately?: boolean;
  },
): Promise<unknown> {
  return callAction('cloneExamWithNumberSwap', { ...creds, ...payload });
}

export type MobileSlotQuestionVideoRow = {
  position: number;
  bankQuestionId: number | null;
  libraryQuestionId: number | null;
  level: number;
  lesson: string;
  promptTex: string;
  hasSolutionVideo: boolean;
  inheritedFromParent: boolean;
  videoId: number | null;
  videoTitle: string | null;
  videoUrl: string | null;
};

export async function getExamSlotQuestionsAdminMobile(
  creds: TeacherCreds,
  payload: { sourceKind: 'generated' | 'library'; examId: number },
): Promise<{ questions: MobileSlotQuestionVideoRow[] }> {
  return callAction('getExamSlotQuestionsAdmin', { ...creds, ...payload });
}

export async function bindExamQuestionVideoAdminMobile(
  creds: TeacherCreds,
  payload: {
    bankQuestionId?: number | null;
    libraryQuestionId?: number | null;
    solutionVideoId?: number | null;
    videoTitle?: string;
    videoUrl?: string;
    clearVideo?: boolean;
  },
): Promise<{ ok: true; bankQuestionId: number; cleared: boolean }> {
  return callAction('bindExamQuestionVideoAdmin', { ...creds, ...payload });
}

// ===== Lọc Khối lớp / Kho chung, Khớp tên trường nghiêm ngặt & Sắp xếp 9 kiểu cho Thư viện đề Mobile =====
export type MobileExamLibraryGradeFilter = 'all' | '10' | '11' | '12' | 'common';

export type MobileExamLibrarySortMode =
  | 'updated_desc'
  | 'created_desc'
  | 'school_year_desc'
  | 'school_year_asc'
  | 'term_order'
  | 'school_asc'
  | 'title_asc'
  | 'questions_desc'
  | 'attempts_desc';

export const MOBILE_LIBRARY_GRADE_OPTIONS: Array<{
  key: MobileExamLibraryGradeFilter;
  label: string;
}> = [
  { key: 'all', label: 'Tất cả khối' },
  { key: '10', label: 'Toán 10' },
  { key: '11', label: 'Toán 11' },
  { key: '12', label: 'Toán 12' },
  { key: 'common', label: 'Kho chung' },
];

export const MOBILE_LIBRARY_SORT_OPTIONS: Array<{ key: MobileExamLibrarySortMode; label: string }> = [
  { key: 'updated_desc', label: 'Mới cập nhật' },
  { key: 'created_desc', label: 'Mới nhập' },
  { key: 'school_year_desc', label: 'Năm học Mới → Cũ' },
  { key: 'school_year_asc', label: 'Năm học Cũ → Mới' },
  { key: 'term_order', label: 'Học kỳ GK1 → HK2' },
  { key: 'school_asc', label: 'Tên trường A → Z' },
  { key: 'title_asc', label: 'Tên đề A → Z' },
  { key: 'questions_desc', label: 'Số câu Nhiều → Ít' },
  { key: 'attempts_desc', label: 'Lượt làm Nhiều → Ít' },
];

function stripVnAccents(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

export function normalizeMobileSchoolStrict(raw: string | null | undefined): string {
  if (!raw) return '';
  return stripVnAccents(raw)
    .replace(/\b(truong|thpt|thcs|lien cap|pho thong|trung hoc)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function isSameSchoolStrictMobile(
  schoolA: string | null | undefined,
  schoolB: string | null | undefined,
): boolean {
  const a = normalizeMobileSchoolStrict(schoolA);
  const b = normalizeMobileSchoolStrict(schoolB);
  if (!a || !b) return false;
  return a === b;
}

function examTermOrderRank(examType: string, title: string): number {
  const hay = stripVnAccents(`${examType} ${title}`);
  if (/\bgk1\b|giua\s*(hoc\s*)?ky\s*1|giua\s*ki\s*1/.test(hay)) return 1;
  if (/\bhk1\b|cuoi\s*(hoc\s*)?ky\s*1|cuoi\s*ki\s*1|hoc\s*ky\s*1/.test(hay)) return 2;
  if (/\bgk2\b|giua\s*(hoc\s*)?ky\s*2|giua\s*ki\s*2/.test(hay)) return 3;
  if (/\bhk2\b|cuoi\s*(hoc\s*)?ky\s*2|cuoi\s*ki\s*2|hoc\s*ky\s*2/.test(hay)) return 4;
  if (/khao\s*sat|thi\s*thu|tot\s*nghiep|thpt|v-?act|dgnl|sat/.test(hay)) return 5;
  return 6;
}

function parseSchoolYearStart(sy: string | null | undefined): number {
  const m = (sy ?? '').match(/(20\d{2})/);
  return m ? Number(m[1]) : 0;
}

export function filterAndSortMobileExamLibrary(
  exams: ExamLibrarySummary[],
  opts: {
    gradeFilter?: MobileExamLibraryGradeFilter;
    sortBy?: MobileExamLibrarySortMode;
    strictSchool?: string;
    province?: string;
    search?: string;
  },
): ExamLibrarySummary[] {
  const gf = opts.gradeFilter ?? 'all';
  const sortBy = opts.sortBy ?? 'updated_desc';
  const q = stripVnAccents((opts.search ?? '').trim());
  const strictSchool = opts.strictSchool?.trim() ?? '';
  const prov = stripVnAccents((opts.province ?? '').trim());

  const out = exams.filter((ex) => {
    const isCommon = !ex.school?.trim() && !ex.province?.trim();
    if (gf === 'common' && !isCommon) return false;
    if ((gf === '10' || gf === '11' || gf === '12') && ex.grade !== gf) return false;
    if (strictSchool && !isSameSchoolStrictMobile(ex.school, strictSchool)) return false;
    if (prov && stripVnAccents(ex.province ?? '') !== prov) return false;
    if (q) {
      const hay = stripVnAccents(
        `${ex.title} ${ex.school ?? ''} ${ex.province ?? ''} ${ex.schoolYear ?? ''} ${ex.examType ?? ''}`,
      );
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  out.sort((a, b) => {
    switch (sortBy) {
      case 'created_desc':
        return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0) || b.id - a.id;
      case 'school_year_desc':
        return (
          parseSchoolYearStart(b.schoolYear) - parseSchoolYearStart(a.schoolYear) ||
          (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0)
        );
      case 'school_year_asc': {
        const ya = parseSchoolYearStart(a.schoolYear) || 9999;
        const yb = parseSchoolYearStart(b.schoolYear) || 9999;
        return ya - yb || a.title.localeCompare(b.title, 'vi');
      }
      case 'term_order':
        return (
          examTermOrderRank(a.examType, a.title) - examTermOrderRank(b.examType, b.title) ||
          parseSchoolYearStart(b.schoolYear) - parseSchoolYearStart(a.schoolYear)
        );
      case 'school_asc':
        return (a.school || 'zzz').localeCompare(b.school || 'zzz', 'vi') || a.title.localeCompare(b.title, 'vi');
      case 'title_asc':
        return a.title.localeCompare(b.title, 'vi', { numeric: true });
      case 'questions_desc':
        return b.questionCount - a.questionCount || b.id - a.id;
      case 'attempts_desc':
        return (b.attemptCount ?? 0) - (a.attemptCount ?? 0) || b.id - a.id;
      case 'updated_desc':
      default:
        return (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0) || b.id - a.id;
    }
  });

  return out;
}

// Store nhẹ đồng bộ tức thì giữa MobileLibrarySortFilterBar và bộ nhớ đệm React Query của Thư viện đề
export type MobileLibraryPrefsState = {
  gradeFilter: MobileExamLibraryGradeFilter;
  sortBy: MobileExamLibrarySortMode;
};

let currentLibraryPrefs: MobileLibraryPrefsState = {
  gradeFilter: 'all',
  sortBy: 'updated_desc',
};
const libraryListeners = new Set<() => void>();

export function getMobileLibraryPrefs(): MobileLibraryPrefsState {
  return currentLibraryPrefs;
}

export function setMobileLibraryPrefs(patch: Partial<MobileLibraryPrefsState>): MobileLibraryPrefsState {
  currentLibraryPrefs = { ...currentLibraryPrefs, ...patch };
  for (const fn of libraryListeners) fn();
  return currentLibraryPrefs;
}

export function useMobileLibraryPrefs(): [
  MobileLibraryPrefsState,
  (patch: Partial<MobileLibraryPrefsState>) => void,
] {
  const [state, setState] = useState<MobileLibraryPrefsState>(currentLibraryPrefs);
  useEffect(() => {
    const sub = () => setState(currentLibraryPrefs);
    libraryListeners.add(sub);
    return () => {
      libraryListeners.delete(sub);
    };
  }, []);
  return [
    state,
    (patch) => {
      setMobileLibraryPrefs(patch);
    },
  ];
}

export type CachedExamLibraryListResponse = ExamLibraryListResponse & {
  _rawAllExams?: ExamLibrarySummary[];
};

export function applyMobileLibraryPrefsToResponse(
  res: CachedExamLibraryListResponse,
  prefs: MobileLibraryPrefsState = currentLibraryPrefs,
): CachedExamLibraryListResponse {
  const raw = res._rawAllExams ?? res.exams;
  return {
    ...res,
    _rawAllExams: raw,
    exams: filterAndSortMobileExamLibrary(raw, prefs),
  };
}

// Store nhẹ lọc Video giải cho Ngân hàng câu hỏi Giáo viên trên Mobile
export type MobileBankVideoFilter = 'all' | 'with' | 'without';
let currentBankVideoFilter: MobileBankVideoFilter = 'all';
const bankVideoListeners = new Set<() => void>();

export function getMobileBankVideoFilter(): MobileBankVideoFilter {
  return currentBankVideoFilter;
}

export function setMobileBankVideoFilter(next: MobileBankVideoFilter): void {
  currentBankVideoFilter = next;
  for (const fn of bankVideoListeners) fn();
}

export function useMobileBankVideoFilter(): [
  MobileBankVideoFilter,
  (next: MobileBankVideoFilter) => void,
] {
  const [val, setVal] = useState<MobileBankVideoFilter>(currentBankVideoFilter);
  useEffect(() => {
    const sub = () => setVal(currentBankVideoFilter);
    bankVideoListeners.add(sub);
    return () => {
      bankVideoListeners.delete(sub);
    };
  }, []);
  return [val, setMobileBankVideoFilter];
}

export async function listExamLibraryFilteredMobile(
  input: {
    sessionToken?: string;
    teacherToken?: string;
    province?: string;
    school?: string;
    schoolYear?: string;
    examType?: string;
    gradeFilter?: '10' | '11' | '12' | 'common';
    sortBy?: MobileExamLibrarySortMode;
    search?: string;
    limit?: number;
  },
  signal?: AbortSignal,
): Promise<ExamLibraryListResponse> {
  return callAction<ExamLibraryListResponse>(
    'listExamLibrary',
    { ...input, limit: input.limit ?? 1000, offset: 0 },
    { retryOnNetworkError: true, signal },
  );
}

export async function listQuestionBankWithVideoMobile(
  creds: TeacherCreds,
  input: {
    search?: string;
    grade?: string;
    lesson?: string;
    level?: number;
    status?: 'approved' | 'draft';
    hasSolutionVideo?: 'all' | 'with' | 'without';
    limit?: number;
    offset?: number;
  },
  signal?: AbortSignal,
): Promise<QuestionBankResponse> {
  return callAction<QuestionBankResponse>(
    'listQuestionBank',
    { ...creds, ...input },
    { retryOnNetworkError: true, signal },
  );
}

// ===== Hỏi liền Gia sư AI trên Mobile: Gợi ý đúng Khối lớp (+1 tuần) & 4 Chế độ Prompt định hướng =====
export type MobileQuickAskMode = 'concept' | 'step_by_step' | 'hard_trap' | 'check_one_question';

export const MOBILE_QUICK_ASK_MODES: Array<{
  key: MobileQuickAskMode;
  label: string;
  placeholder: string;
}> = [
  {
    key: 'concept',
    label: '💡 Hiểu bài & công thức',
    placeholder: 'Hỏi định lý, công thức hoặc bản chất bài học sắp tới…',
  },
  {
    key: 'step_by_step',
    label: '✍️ Giải từng bước',
    placeholder: 'Nhập đề hoặc gõ 1 câu để Gia sư giải từng bước…',
  },
  {
    key: 'hard_trap',
    label: '🧠 Gỡ câu khó & bẫy',
    placeholder: 'Gửi câu vận dụng hoặc chứa tham số m để mở nút thắt…',
  },
  {
    key: 'check_one_question',
    label: '🔍 Dò nháp 1 câu',
    placeholder: 'Gửi đề kèm dòng nháp của em (gọn 1 câu) để Gia sư giải độc lập rồi dò lỗi…',
  },
];

export type MobileQuickAskStarterItem = {
  tag: string;
  prompt: string;
  mode: MobileQuickAskMode;
};

export type MobileQuickAskStateResponse = {
  grade?: '10' | '11' | '12' | null;
  upcomingLessonHint?: string | {
    grade: '10' | '11' | '12';
    weekNumber: number;
    lessonTitle: string;
    chapterTitle?: string;
  } | null;
  suggestedPrompts?: Array<{ tag?: string; label?: string; prompt: string; askMode?: MobileQuickAskMode }>;
  remainingToday?: number | null;
  dailyLimit?: number | null;
  activeThreadId?: number | null;
};

type RawQuickAskStateServer = {
  quota?: { remaining?: number; limit?: number };
  activeThreadId?: number | null;
  upcomingLessonHint?: string;
  suggestedStarters?: Array<{ tag: string; label: string; prompt: string; mode: MobileQuickAskMode }>;
};

export async function getQuickAskStateMobile(
  sessionToken?: string | null,
  gradeHint?: string | null,
  signal?: AbortSignal,
): Promise<MobileQuickAskStateResponse> {
  const raw = await callAction<RawQuickAskStateServer>(
    'getQuickAskState',
    { ...buildStudentCreds(sessionToken) },
    { retryOnNetworkError: true, signal },
  );
  const g = gradeHint === '10' || gradeHint === '11' || gradeHint === '12' ? gradeHint : null;
  return {
    grade: g,
    upcomingLessonHint: raw.upcomingLessonHint ?? null,
    suggestedPrompts: (raw.suggestedStarters ?? []).map((st) => ({
      tag: st.tag || st.label,
      label: st.label,
      prompt: st.prompt,
      askMode: st.mode,
    })),
    remainingToday: typeof raw.quota?.remaining === 'number' ? raw.quota.remaining : null,
    dailyLimit: typeof raw.quota?.limit === 'number' ? raw.quota.limit : null,
    activeThreadId: raw.activeThreadId ?? null,
  };
}

export type MobileQuickAskReply = {
  answerMarkdown: string;
  formulaSummaryTex?: string;
  followUps?: string[];
  remainingToday?: number | null;
  threadId?: number | null;
};

type RawQuickAskTutorServer = {
  ok: boolean;
  threadId: number | null;
  replyTex: string;
  formulaSummaryTex?: string;
  quota?: { remaining?: number; limit?: number };
};

export async function askQuickMathTutorMobile(input: {
  prompt: string;
  askMode: MobileQuickAskMode;
  gradeHint?: '10' | '11' | '12';
  sessionToken?: string | null;
  threadId?: number | null;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}): Promise<MobileQuickAskReply> {
  const res = await callAction<RawQuickAskTutorServer>('askQuickMathTutor', {
    ...buildStudentCreds(input.sessionToken),
    text: input.prompt,
    askMode: input.askMode,
    ...(input.threadId ? { threadId: input.threadId } : {}),
  });
  const combined = [
    res.replyTex?.trim() || '',
    res.formulaSummaryTex?.trim() ? `\n\n**Công thức cần nhớ:**\n${res.formulaSummaryTex.trim()}` : '',
  ]
    .filter(Boolean)
    .join('');
  return {
    answerMarkdown: combined || 'Gia sư AI chưa trả được lời giải — em thử gửi lại câu hỏi rõ hơn nhé.',
    formulaSummaryTex: res.formulaSummaryTex,
    remainingToday: typeof res.quota?.remaining === 'number' ? res.quota.remaining : null,
    threadId: res.threadId,
  };
}

export function buildMobileGradeAwareStarters(rawGrade?: string | null): MobileQuickAskStarterItem[] {
  const g = (rawGrade ?? '').match(/\b(10|11|12)\b/)?.[1] ?? '12';
  if (g === '10') {
    return [
      {
        tag: 'Đón trước bài tuần tới · Toán 10',
        prompt: 'Giảng dễ hiểu giúp em cách tìm tọa độ đỉnh và xét dấu tam thức bậc hai $f(x) = ax^2 + bx + c$ Toán 10.',
        mode: 'concept',
      },
      {
        tag: 'Bài tập trọng tâm · Toán 10',
        prompt: 'Cho tam giác $ABC$ có $AB = 5, AC = 8, \\widehat{A} = 60^\\circ$. Giải từng bước tính cạnh $BC$ và bán kính $R$.',
        mode: 'step_by_step',
      },
      {
        tag: 'Dò nháp 1 câu · Toán 10',
        prompt: 'Em giải nháp bất phương trình $x^2 - 5x + 6 \\le 0$ ra $x \\in [2; 3]$. Nhờ Gia sư kiểm tra điều kiện và cách trình bày nhé!',
        mode: 'check_one_question',
      },
    ];
  }
  if (g === '11') {
    return [
      {
        tag: 'Đón trước bài tuần tới · Toán 11',
        prompt: 'Giải thích trước giúp em quy tắc biến đổi $\\log_a(MN)$, $\\log_a\\left(\\frac{M}{N}\\right)$ và đổi cơ số lôgarit Toán 11.',
        mode: 'concept',
      },
      {
        tag: 'Bài tập trọng tâm · Toán 11',
        prompt: 'Hướng dẫn từng bước khử dạng vô định $\\frac{0}{0}$ của $\\lim_{x \\to 1} \\frac{\\sqrt{x+3}-2}{x-1}$ Toán 11.',
        mode: 'step_by_step',
      },
      {
        tag: 'Củng cố công thức · Toán 11',
        prompt: 'Phân biệt gọn công thức số hạng tổng quát và tổng $n$ số hạng đầu giữa Cấp số cộng và Cấp số nhân Toán 11.',
        mode: 'concept',
      },
    ];
  }
  return [
    {
      tag: 'Đón trước bài tuần tới · Toán 12',
      prompt: 'Giải thích mối liên hệ giữa Đạo hàm và Nguyên hàm kèm bảng nguyên hàm cơ bản Toán 12 cần nhớ tuần tới.',
      mode: 'concept',
    },
    {
      tag: 'Câu vận dụng tham số · Toán 12',
      prompt: 'Tìm $m$ để hàm số $y = \\frac{1}{3}x^3 - mx^2 + (2m-1)x + 2$ đồng biến trên $(2; +\\infty)$ và chỉ rõ bẫy điều kiện.',
      mode: 'hard_trap',
    },
    {
      tag: 'Hình học không gian Oxyz · Toán 12',
      prompt: 'Viết phương trình mặt cầu tâm $I(2;-1;3)$ tiếp xúc với mặt phẳng $(P): 2x - 2y + z - 3 = 0$ từng bước.',
      mode: 'step_by_step',
    },
  ];
}

// ===== Chia sẻ Link gốc Native (Zalo, Messenger, AirDrop) & Mở Video giải bảo mật =====
export async function shareHocGiHocDiLinkNative(params: {
  title: string;
  urlPathOrFull: string;
}): Promise<void> {
  const fullUrl = params.urlPathOrFull.startsWith('http')
    ? params.urlPathOrFull
    : `https://hocgihocdi.online${params.urlPathOrFull.startsWith('/') ? '' : '/'}${params.urlPathOrFull}`;
  await Share.share({
    title: params.title,
    message: `${params.title} — Xem chi tiết & luyện bài tại Học Gì Học Đi:\n${fullUrl}`,
    url: fullUrl,
  });
}

export function resolveSolutionStreamUrlMobile(streamUrl: string | null | undefined): string | null {
  return resolveMediaUrl(streamUrl);
}


// ===== V3.7: Đồng bộ công tắc Giao diện & Ẩn AI học sinh từ Web Admin =====
export type MobileStorefrontUiConfigV37 = {
  hideAiToolsForStudents?: boolean;
  announcementEnabled?: boolean;
  announcementText?: string;
};

export async function fetchMobileStorefrontUiConfigV37(
  signal?: AbortSignal,
): Promise<MobileStorefrontUiConfigV37> {
  try {
    const res = await fetch('https://hocgihocdi.online/api/showroom/ui-config', { signal });
    if (!res.ok) return {};
    return (await res.json()) as MobileStorefrontUiConfigV37;
  } catch {
    return {};
  }
}

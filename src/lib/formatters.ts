// Bộ định dạng tách biệt 3 đơn vị điểm của backend hocgihocdi.online
// để tránh chia nhầm 100 giữa các API, kèm nhãn tiếng Việt và hằng ngày thi.

import type { ExamInterest, StudentPurpose } from './api';

/**
 * Dùng cho điểm lưu dạng hundredths (1 điểm = 100):
 * - getStudentDashboardBySession -> scores[].score, scores[].maxScore
 * - submitGeneratedExam / submitExamAttempt -> scoreHundredths, score, total
 */
export function formatHundredths(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return (value / 100).toFixed(2).replace('.', ',');
}

/**
 * Dùng cho điểm đã ở thang 10 (KHÔNG chia 100):
 * - listExamLibrary -> exams[].bestScore
 * - studentProfile.latestMathScore
 */
export function formatTenScale(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toString().replace('.', ',');
}

/**
 * Dùng cho bài luyện tính theo số câu đúng / tổng số câu (KHÔNG chia 100):
 * - getCourse -> quizAttempts[].score / total
 * - submitQuiz -> score / total
 */
export function formatRatio(score: number, total: number): string {
  return `${score}/${total}`;
}

// Nhãn tiếng Việt đề xuất cho enum onboarding (có thể điều chỉnh khi chốt).
export const PURPOSE_LABELS: Record<StudentPurpose, string> = {
  midterm: 'Ôn thi giữa kỳ',
  final: 'Ôn thi cuối kỳ',
  exam: 'Luyện thi tốt nghiệp / ĐGNL',
  reference: 'Học thêm & tham khảo',
};

export const EXAM_INTEREST_LABELS: Record<ExamInterest, string> = {
  tn: 'Tốt nghiệp THPT',
  vact: 'ĐGNL TP.HCM (V-ACT)',
  dgnl: 'ĐGNL Hà Nội (HSA)',
};

// Hằng ngày thi (đồng bộ với client/src/examDates.ts trên web — không gọi API).
export type ExamDateItem = {
  id: string;
  label: string;
  dateIso: string; // YYYY-MM-DD (giờ Việt Nam)
  tentative?: boolean;
};

export const EXAM_DATES: ExamDateItem[] = [
  { id: 'vact-1', label: 'V-ACT đợt 1', dateIso: '2027-03-28' },
  { id: 'vact-2', label: 'V-ACT đợt 2', dateIso: '2027-05-23' },
  { id: 'tn-2027', label: 'Tốt nghiệp THPT 2027', dateIso: '2027-06-11', tentative: true },
];

export function daysUntilExam(dateIso: string, now = new Date()): number {
  const target = new Date(`${dateIso}T00:00:00+07:00`).getTime();
  const diffMs = target - now.getTime();
  return Math.max(0, Math.ceil(diffMs / 86_400_000));
}

/**
 * Chuẩn hóa chuỗi tiếng Việt (bỏ dấu, chữ thường) để tìm kiếm nhanh phía client
 * trên danh sách ~699 đề thư viện mà không cần gọi lại server mỗi lần gõ phím.
 */
export function normalizeVietnamese(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

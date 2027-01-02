import type { ExamInterest, StudentPurpose } from './api'; export function formatHundredths(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'; return (value / 100).toFixed(2).replace('.', ','); }
export function formatTenScale(value: number | null | undefined): string { if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const rounded = Math.round(value * 100) / 100; return Number.isInteger(rounded) ? String(rounded) : rounded.toString().replace('.', ','); }
export function formatRatio(score: number, total: number): string { return `${score}/${total}`; }
export const PURPOSE_LABELS: Record<StudentPurpose, string> = { midterm: 'Ôn thi giữa kỳ', final: 'Ôn thi cuối kỳ', exam: 'Luyện thi tốt nghiệp / ĐGNL',
  reference: 'Học thêm & tham khảo', }; export const EXAM_INTEREST_LABELS: Record<ExamInterest, string> = { tn: 'Tốt nghiệp THPT', vact: 'ĐGNL TP.HCM (V-ACT)',
  dgnl: 'ĐGNL Hà Nội (HSA)', hsca: 'ĐGNL chuyên biệt (H-SCA)', vsat: 'Đánh giá đầu vào ĐH (V-SAT)', sat: 'Digital SAT', }; export type ExamDateItem = { id: string; label: string; dateIso: string;
  tentative?: boolean; }; export const EXAM_DATES: ExamDateItem[] = [{ id: 'vact-1', label: 'V-ACT đợt 1', dateIso: '2027-03-28' },
  { id: 'vact-2', label: 'V-ACT đợt 2', dateIso: '2027-05-23' }, { id: 'tn-2027', label: 'Tốt nghiệp THPT 2027', dateIso: '2027-06-11', tentative: true },];
export function daysUntilExam(dateIso: string, now = new Date()): number { const target = new Date(`${dateIso}T00:00:00+07:00`).getTime();
  const diffMs = target - now.getTime(); return Math.max(0, Math.ceil(diffMs / 86_400_000)); }
export function normalizeVietnamese(input: string): string { return input .normalize('NFD') .replace(/[\u0300-\u036f]/g, '') .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd') .toLowerCase() .trim(); }
export function formatGradeLabel(grade?: string | null): string { const trimmed = (grade ?? '').trim(); if (!trimmed) return '';
  if (/^(lớp|khối|toán)\b/i.test(trimmed.toLowerCase())) return trimmed; return `Lớp ${trimmed}`; }
const NATIVE_COMMERCE_SENTENCE_RE =
  /vietqr|sepay|chuyển\s*khoản|ví\s*nâng\s*cấp|hoàn\s*lại|khấu\s*trừ|39[.,]000|\d{1,3}(?:[.,]\d{3})+\s*(?:đ|vnđ|vnd)(?=$|[\s.,;!?)\]/–—-])|(?:^|[\s([/–—-])(?:vnđ|vnd)(?=$|[\s.,;!?)\]/–—-])|đ\)/i;
const SENTENCE_ABBR_SET = new Set(['tp', 'p', 'q', 'h', 'ths', 'ts', 'gs', 'đh', 'thpt', 'thcs', 'mr', 'mrs', 'ms', 'dr', 'st', 'no',]);
function splitVietnameseSentences(paragraph: string): string[] { const out: string[] = []; let start = 0; for (let i = 0; i < paragraph.length; i += 1) {
    const ch = paragraph[i]; if (ch !== '.' && ch !== '!' && ch !== '?') continue; const next = paragraph[i + 1];
    if (next !== undefined && !/\s/.test(next)) continue; if (ch === '.') { const before = paragraph.slice(start, i);
      const lastToken = before.match(/([A-Za-zÀ-ỹ]+)$/)?.[1]?.toLowerCase() ?? ''; if (lastToken && SENTENCE_ABBR_SET.has(lastToken)) continue; }
    const sentence = paragraph.slice(start, i + 1).trim(); if (sentence) out.push(sentence); let j = i + 1;
    while (j < paragraph.length && /\s/.test(paragraph[j]!)) j += 1; start = j; i = j - 1; }
  const tail = paragraph.slice(start).trim(); if (tail) out.push(tail); return out; }
export function sanitizeNativeCourseDescription(description?: string | null): string { const raw = (description ?? '').trim(); if (!raw) return '';
  const keptParagraphs: string[] = []; for (const para of raw.split(/\r?\n+/)) { const cleanPara = para.trim(); if (!cleanPara) continue;
    const sentences = splitVietnameseSentences(cleanPara); const kept = sentences.filter((s) => !NATIVE_COMMERCE_SENTENCE_RE.test(s.toLowerCase()));
    if (kept.length > 0) { keptParagraphs.push(kept.join(' ')); } }
  return keptParagraphs.join('\n').trim(); }

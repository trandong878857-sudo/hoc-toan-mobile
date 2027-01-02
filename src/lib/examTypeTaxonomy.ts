export type ExamTypeGroup = | "GK1" | "HK1" | "GK2" | "HK2" | "THPT" | "VACT" | "HSCA" | "VSAT" | "SAT" | "DRILL" | "";
export const EXAM_TYPE_GROUP_OPTIONS: Array<{ value: string; label: string; group: ExamTypeGroup }> = [
  { value: "TERM:GK1", label: "Giữa học kỳ I (GK1 / GHK1)", group: "GK1" }, { value: "TERM:HK1", label: "Cuối học kỳ I (HK1 / CK1)", group: "HK1" },
  { value: "TERM:GK2", label: "Giữa học kỳ II (GK2 / GHK2)", group: "GK2" }, { value: "TERM:HK2", label: "Cuối học kỳ II (HK2 / CK2)", group: "HK2" },
  { value: "TERM:THPT", label: "Thi thử Tốt nghiệp THPT", group: "THPT" }, { value: "TERM:VACT", label: "Đánh giá năng lực (V-ACT / ĐGNL)", group: "VACT" },
  { value: "TERM:HSCA", label: "Đánh giá năng lực chuyên biệt (H-SCA)", group: "HSCA" }, { value: "TERM:VSAT", label: "Đánh giá đầu vào ĐH (V-SAT)", group: "VSAT" }, { value: "TERM:SAT", label: "Digital SAT", group: "SAT" },
  { value: "TERM:DRILL", label: "Rèn luyện theo bài", group: "DRILL" },];
export const CANONICAL_EXAM_TYPE_LABEL_BY_GROUP: Record<Exclude<ExamTypeGroup, "">, string> = { GK1: "Giữa học kỳ I", HK1: "Cuối học kỳ I",
  GK2: "Giữa học kỳ II", HK2: "Cuối học kỳ II", THPT: "Thi thử Tốt nghiệp THPT", VACT: "Đánh giá năng lực (V-ACT)", HSCA: "ĐGNL chuyên biệt (H-SCA)",
  VSAT: "Đánh giá đầu vào ĐH (V-SAT)", SAT: "Digital SAT", DRILL: "Rèn luyện theo bài", }; function fold(raw: string): string { return String(raw ?? "") .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") .replace(/đ/g, "d") .replace(/Đ/g, "D") .toLowerCase() .replace(/[^a-z0-9]+/g, " ") .trim() .replace(/\s+/g, " "); }
export function stripSchoolNameNoiseForExamTaxonomy(folded: string): string { if (!folded) return ""; return folded
    .replace(/\b(?:cum\s+)?(?:truong\s+)?(?:thcs\s+(?:va\s+)?)?thpt\s+(?:chuyen\s+)?(?!quoc\s+gia\b)[a-z0-9]+(?:\s+[a-z0-9]+){0,3}/g, " ")
    .replace(/\btruong\s+thpt\b/g, " ") .replace(/\btoan\s+(?:10|11|12)\s+thpt\b/g, " ") .replace(/\s+/g, " ") .trim(); }
function detectSemesterOrSpecializedGroup(foldedText: string): ExamTypeGroup { if (!foldedText) return "";
  if (/\b(h sca|hsca)\b/.test(foldedText) || foldedText.includes("chuyen biet")) return "HSCA";
  if (/\b(v sat|vsat)\b/.test(foldedText) || foldedText.includes("danh gia dau vao")) return "VSAT";
  if (/\b(digital sat|sat math)\b/.test(foldedText) || /^sat\b|\bsat$/.test(foldedText)) return "SAT"; if (foldedText.includes("ren luyen")) return "DRILL";
  if (/\b(gk1|ghk1|giua hk1|giua ki 1|giua ky 1|giua ki i|giua ky i)\b/.test(foldedText) || foldedText.includes("giua hoc ky i") ||
    foldedText.includes("giua hoc ki i") || foldedText.includes("giua hoc ky 1") || foldedText.includes("giua hoc ki 1")) { return "GK1"; }
  if (/\b(gk2|ghk2|giua hk2|giua ki 2|giua ky 2|giua ki ii|giua ky ii)\b/.test(foldedText) || foldedText.includes("giua hoc ky ii") ||
    foldedText.includes("giua hoc ki ii") || foldedText.includes("giua hoc ky 2") || foldedText.includes("giua hoc ki 2")) { return "GK2"; }
  if (/\b(hk1|ck1|cuoi hk1|cuoi ki 1|cuoi ky 1|cuoi ki i|cuoi ky i)\b/.test(foldedText) || foldedText.includes("cuoi hoc ky i") ||
    foldedText.includes("cuoi hoc ki i") || foldedText.includes("cuoi hoc ky 1") || foldedText.includes("cuoi hoc ki 1") ||
    /\b(kiem tra|de thi|thi)\s+hoc\s+k[yi]\s+(1|i)\b/.test(foldedText) || /^hoc\s+k[yi]\s+(1|i)$/.test(foldedText)) { return "HK1"; }
  if (/\b(hk2|ck2|cuoi hk2|cuoi ki 2|cuoi ky 2|cuoi ki ii|cuoi ky ii)\b/.test(foldedText) || foldedText.includes("cuoi hoc ky ii") ||
    foldedText.includes("cuoi hoc ki ii") || foldedText.includes("cuoi hoc ky 2") || foldedText.includes("cuoi hoc ki 2") ||
    /\b(kiem tra|de thi|thi)\s+hoc\s+k[yi]\s+(2|ii)\b/.test(foldedText) || /^hoc\s+k[yi]\s+(2|ii)$/.test(foldedText)) { return "HK2"; }
  if (/\b(v act|vact|dgnl)\b/.test(foldedText) || foldedText.includes("danh gia nang luc")) return "VACT"; return ""; }
export function canonicalExamTypeGroup(title: string, examType: string): ExamTypeGroup { const rawType = String(examType ?? "").trim();
  if (rawType.startsWith("TERM:")) { const code = rawType.slice(5).trim().toUpperCase();
    if (["GK1", "HK1", "GK2", "HK2", "THPT", "VACT", "HSCA", "VSAT", "SAT", "DRILL"].includes(code)) { return code as ExamTypeGroup; } }
  const typeFolded = fold(rawType); const titleFolded = fold(title); if (typeFolded) { const explicitNonThpt = detectSemesterOrSpecializedGroup(typeFolded);
    if (explicitNonThpt) return explicitNonThpt; }
  const titleExplicitGrad = titleFolded.includes("thi thu tot nghiep") || titleFolded.includes("tot nghiep thpt") || /\bthi thu tn\b/.test(titleFolded);
  if (!titleExplicitGrad) { const fromTitleSemester = detectSemesterOrSpecializedGroup(titleFolded); if (fromTitleSemester) return fromTitleSemester; }
  const strippedType = stripSchoolNameNoiseForExamTaxonomy(typeFolded); const strippedTitle = stripSchoolNameNoiseForExamTaxonomy(titleFolded);
  const strippedCombined = `${strippedType} ${strippedTitle}`.trim(); if (typeFolded.includes("tot nghiep") ||
    /\b(thi thu thpt|thi thu tn|tn thpt|thpt quoc gia|kscl)\b/.test(strippedCombined) || strippedCombined.includes("tot nghiep") || strippedType === "thpt") {
    return "THPT"; }
  return ""; }
export function uncoveredExamTypes(facetValues: string[]): string[] { return facetValues.filter((value) => canonicalExamTypeGroup("", value) === ""); }
export function matchesExamTypeFilter(filterValue: string, title: string, examType: string): boolean { const filter = String(filterValue ?? "").trim();
  if (!filter) return true; if (filter.startsWith("TERM:")) { return canonicalExamTypeGroup(title, examType) === filter.slice(5).trim().toUpperCase(); }
  if (examType.trim() === filter) return true; const wanted = canonicalExamTypeGroup("", filter);
  return wanted !== "" && canonicalExamTypeGroup(title, examType) === wanted; }

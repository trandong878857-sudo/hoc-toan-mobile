// Danh mục bài học SGK Toán KNTT 10–11–12 & dự đoán mốc thi năm học 2026–2027
// Đồng bộ 1-1 với client/src/schoolYear.ts và server/src/adaptive/precisionEngine.ts trên web.

export type GradeCode = '10' | '11' | '12';
export type ExamKindCode = 'GK1' | 'HK1' | 'GK2' | 'HK2';

type ChapterEntry = { name: string; lessons: { n: number; title: string }[] };

export const SGK_CHAPTERS: Record<GradeCode, Record<number, ChapterEntry>> = {
  '10': {
    1: {
      name: 'Mệnh đề và tập hợp',
      lessons: [
        { n: 1, title: 'Mệnh đề' },
        { n: 2, title: 'Tập hợp và các phép toán trên tập hợp' },
      ],
    },
    2: {
      name: 'Bất phương trình và hệ BPT bậc nhất hai ẩn',
      lessons: [
        { n: 3, title: 'Bất phương trình bậc nhất hai ẩn' },
        { n: 4, title: 'Hệ BPT bậc nhất hai ẩn' },
      ],
    },
    3: {
      name: 'Hệ thức lượng trong tam giác',
      lessons: [
        { n: 5, title: 'Giá trị lượng giác của một góc từ 0° đến 180°' },
        { n: 6, title: 'Hệ thức lượng trong tam giác' },
      ],
    },
    4: {
      name: 'Vectơ',
      lessons: [
        { n: 7, title: 'Các khái niệm mở đầu' },
        { n: 8, title: 'Tổng và hiệu của hai vectơ' },
        { n: 9, title: 'Tích của một vectơ với một số' },
        { n: 10, title: 'Vectơ trong mặt phẳng tọa độ' },
        { n: 11, title: 'Tích vô hướng của hai vectơ' },
      ],
    },
    5: {
      name: 'Các số đặc trưng của mẫu số liệu không ghép nhóm',
      lessons: [
        { n: 12, title: 'Số gần đúng và sai số' },
        { n: 13, title: 'Các số đặc trưng đo xu thế trung tâm' },
        { n: 14, title: 'Các số đặc trưng đo độ phân tán' },
      ],
    },
    6: {
      name: 'Hàm số, đồ thị và ứng dụng',
      lessons: [
        { n: 15, title: 'Hàm số' },
        { n: 16, title: 'Hàm số bậc hai' },
        { n: 17, title: 'Dấu của tam thức bậc hai' },
        { n: 18, title: 'Phương trình quy về phương trình bậc hai' },
      ],
    },
    7: {
      name: 'Phương pháp tọa độ trong mặt phẳng',
      lessons: [
        { n: 19, title: 'Phương trình đường thẳng' },
        { n: 20, title: 'Vị trí tương đối, góc và khoảng cách' },
        { n: 21, title: 'Đường tròn trong mặt phẳng tọa độ' },
        { n: 22, title: 'Ba đường conic' },
      ],
    },
    8: {
      name: 'Đại số tổ hợp',
      lessons: [
        { n: 23, title: 'Quy tắc đếm' },
        { n: 24, title: 'Hoán vị, chỉnh hợp và tổ hợp' },
        { n: 25, title: 'Nhị thức Newton' },
      ],
    },
    9: {
      name: 'Tính xác suất theo định nghĩa cổ điển',
      lessons: [
        { n: 26, title: 'Biến cố và định nghĩa cổ điển của xác suất' },
        { n: 27, title: 'Thực hành tính xác suất theo định nghĩa cổ điển' },
      ],
    },
  },
  '11': {
    1: {
      name: 'Hàm số lượng giác và phương trình lượng giác',
      lessons: [
        { n: 1, title: 'Giá trị lượng giác của góc lượng giác' },
        { n: 2, title: 'Công thức lượng giác' },
        { n: 3, title: 'Hàm số lượng giác' },
        { n: 4, title: 'Phương trình lượng giác cơ bản' },
      ],
    },
    2: {
      name: 'Dãy số. Cấp số cộng và cấp số nhân',
      lessons: [
        { n: 5, title: 'Dãy số' },
        { n: 6, title: 'Cấp số cộng' },
        { n: 7, title: 'Cấp số nhân' },
      ],
    },
    3: {
      name: 'Các số đặc trưng đo xu thế trung tâm của mẫu số liệu ghép nhóm',
      lessons: [
        { n: 8, title: 'Mẫu số liệu ghép nhóm' },
        { n: 9, title: 'Các số đặc trưng đo xu thế trung tâm' },
      ],
    },
    4: {
      name: 'Quan hệ song song trong không gian',
      lessons: [
        { n: 10, title: 'Đường thẳng và mặt phẳng trong không gian' },
        { n: 11, title: 'Hai đường thẳng song song' },
        { n: 12, title: 'Đường thẳng và mặt phẳng song song' },
        { n: 13, title: 'Hai mặt phẳng song song' },
        { n: 14, title: 'Phép chiếu song song' },
      ],
    },
    5: {
      name: 'Giới hạn. Hàm số liên tục',
      lessons: [
        { n: 15, title: 'Giới hạn của dãy số' },
        { n: 16, title: 'Giới hạn của hàm số' },
        { n: 17, title: 'Hàm số liên tục' },
      ],
    },
    6: {
      name: 'Hàm số mũ và hàm số lôgarit',
      lessons: [
        { n: 18, title: 'Lũy thừa với số mũ thực' },
        { n: 19, title: 'Lôgarit' },
        { n: 20, title: 'Hàm số mũ và hàm số lôgarit' },
        { n: 21, title: 'Phương trình, bất phương trình mũ và lôgarit' },
      ],
    },
    7: {
      name: 'Quan hệ vuông góc trong không gian',
      lessons: [
        { n: 22, title: 'Hai đường thẳng vuông góc' },
        { n: 23, title: 'Đường thẳng vuông góc với mặt phẳng' },
        { n: 24, title: 'Phép chiếu vuông góc. Góc giữa đường thẳng và mặt phẳng' },
        { n: 25, title: 'Hai mặt phẳng vuông góc' },
        { n: 26, title: 'Khoảng cách' },
        { n: 27, title: 'Thể tích' },
      ],
    },
    8: {
      name: 'Các quy tắc tính xác suất',
      lessons: [
        { n: 28, title: 'Biến cố hợp, biến cố giao, biến cố độc lập' },
        { n: 29, title: 'Công thức cộng xác suất' },
        { n: 30, title: 'Công thức nhân xác suất cho hai biến cố độc lập' },
      ],
    },
    9: {
      name: 'Đạo hàm',
      lessons: [
        { n: 31, title: 'Định nghĩa và ý nghĩa của đạo hàm' },
        { n: 32, title: 'Các quy tắc tính đạo hàm' },
        { n: 33, title: 'Đạo hàm cấp hai' },
      ],
    },
  },
  '12': {
    1: {
      name: 'Ứng dụng đạo hàm để khảo sát và vẽ đồ thị hàm số',
      lessons: [
        { n: 1, title: 'Tính đơn điệu và cực trị của hàm số' },
        { n: 2, title: 'Giá trị lớn nhất và giá trị nhỏ nhất của hàm số' },
        { n: 3, title: 'Đường tiệm cận của đồ thị hàm số' },
        { n: 4, title: 'Khảo sát sự biến thiên và vẽ đồ thị của hàm số' },
        { n: 5, title: 'Ứng dụng đạo hàm để giải quyết một số vấn đề liên quan đến thực tiễn' },
      ],
    },
    2: {
      name: 'Vectơ và hệ trục tọa độ trong không gian',
      lessons: [
        { n: 6, title: 'Vectơ trong không gian' },
        { n: 7, title: 'Hệ trục tọa độ trong không gian' },
        { n: 8, title: 'Biểu thức tọa độ của các phép toán vectơ' },
      ],
    },
    3: {
      name: 'Các số đặc trưng đo độ phân tán của mẫu số liệu ghép nhóm',
      lessons: [
        { n: 9, title: 'Khoảng biến thiên và khoảng tứ phân vị' },
        { n: 10, title: 'Phương sai và độ lệch chuẩn' },
      ],
    },
    4: {
      name: 'Nguyên hàm và tích phân',
      lessons: [
        { n: 11, title: 'Nguyên hàm' },
        { n: 12, title: 'Tích phân' },
        { n: 13, title: 'Ứng dụng hình học của tích phân' },
      ],
    },
    5: {
      name: 'Phương pháp tọa độ trong không gian',
      lessons: [
        { n: 14, title: 'Phương trình mặt phẳng' },
        { n: 15, title: 'Phương trình đường thẳng trong không gian' },
        { n: 16, title: 'Công thức tính góc trong không gian' },
        { n: 17, title: 'Phương trình mặt cầu' },
      ],
    },
    6: {
      name: 'Xác suất có điều kiện',
      lessons: [
        { n: 18, title: 'Xác suất có điều kiện' },
        { n: 19, title: 'Công thức xác suất toàn phần và công thức Bayes' },
      ],
    },
  },
};

const TRACK_CHAPTERS: Record<GradeCode, { algebra: number[]; geometry: number[] }> = {
  '10': { algebra: [1, 2, 5, 6, 8, 9], geometry: [3, 4, 7] },
  '11': { algebra: [1, 2, 3, 5, 6, 8, 9], geometry: [4, 7] },
  '12': { algebra: [1, 3, 4, 6], geometry: [2, 5] },
};

export const START_ANCHORS: Record<GradeCode, { algebra: string; geometry: string }> = {
  '10': { algebra: '10.1', geometry: '10.5' },
  '11': { algebra: '11.1', geometry: '11.10' },
  '12': { algebra: '12.1', geometry: '12.6' },
};

export function isStartOfSchoolYear(now: Date = new Date()): boolean {
  const m = now.getMonth() + 1;
  const d = now.getDate();
  return m === 8 || (m === 9 && d <= 14);
}

export function lessonsForTrack(
  grade: GradeCode,
  track: 'algebra' | 'geometry',
): { code: string; label: string }[] {
  const chNums = TRACK_CHAPTERS[grade][track];
  const out: { code: string; label: string }[] = [];
  for (const chNum of chNums) {
    const ch = SGK_CHAPTERS[grade][chNum];
    if (!ch) continue;
    for (const l of ch.lessons) {
      out.push({
        code: `${grade}.${l.n}`,
        label: `C${chNum} · Bài ${l.n}: ${l.title}`,
      });
    }
  }
  return out;
}

export function estimateDefaultAnchor(grade: GradeCode, now: Date = new Date()): {
  algebra: string;
  geometry: string;
} {
  const m = now.getMonth() + 1;
  // Ước lượng nhẹ theo tháng trong năm học 2026–2027 để học sinh chỉ cần chạm sửa nếu lệch
  if (m === 8 || m === 9) return START_ANCHORS[grade];
  if (m === 10) {
    return grade === '10'
      ? { algebra: '10.3', geometry: '10.6' }
      : grade === '11'
        ? { algebra: '11.5', geometry: '11.11' }
        : { algebra: '12.3', geometry: '12.7' };
  }
  if (m === 11) {
    return grade === '10'
      ? { algebra: '10.12', geometry: '10.8' }
      : grade === '11'
        ? { algebra: '11.15', geometry: '11.12' }
        : { algebra: '12.5', geometry: '12.8' };
  }
  if (m === 12) {
    return grade === '10'
      ? { algebra: '10.14', geometry: '10.11' }
      : grade === '11'
        ? { algebra: '11.9', geometry: '11.14' }
        : { algebra: '12.10', geometry: '12.8' };
  }
  if (m === 1 || m === 2) {
    return grade === '10'
      ? { algebra: '10.15', geometry: '10.19' }
      : grade === '11'
        ? { algebra: '11.19', geometry: '11.22' }
        : { algebra: '12.12', geometry: '12.14' };
  }
  if (m === 3) {
    return grade === '10'
      ? { algebra: '10.18', geometry: '10.21' }
      : grade === '11'
        ? { algebra: '11.31', geometry: '11.24' }
        : { algebra: '12.13', geometry: '12.15' };
  }
  return grade === '10'
    ? { algebra: '10.24', geometry: '10.22' }
    : grade === '11'
      ? { algebra: '11.29', geometry: '11.26' }
      : { algebra: '12.19', geometry: '12.17' };
}

export function predictSchoolUpcomingExam(
  grade: GradeCode,
  schoolName: string,
  now: Date = new Date(),
): {
  examKind: ExamKindCode;
  examDate: string;
  label: string;
  schoolNote: string;
  hasVerifiedSchoolDate: boolean;
} {
  const normalizedSchool = schoolName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
  const isHLK = normalizedSchool.includes('hoang le kha');

  const y = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
  const candidates: {
    examKind: ExamKindCode;
    examDate: string;
    label: string;
    schoolNote: string;
    hasVerifiedSchoolDate: boolean;
  }[] = [
    {
      examKind: 'GK1',
      examDate: `${y}-10-19`,
      label: 'Kiểm tra Giữa kỳ I',
      schoolNote: 'Dự đoán sớm 1 tuần an toàn (19/10–31/10)',
      hasVerifiedSchoolDate: false,
    },
    isHLK
      ? {
          examKind: 'HK1',
          examDate: `${y}-12-28`,
          label: 'Kiểm tra Học kỳ I',
          schoolNote:
            grade === '12'
              ? 'THPT Chuyên Hoàng Lê Kha · Toán: Sáng T2 28/12 (7h25 · 90 phút)'
              : 'THPT Chuyên Hoàng Lê Kha · Toán: Sáng T2 28/12 (7h25 · 60 phút)',
          hasVerifiedSchoolDate: true,
        }
      : {
          examKind: 'HK1',
          examDate: `${y}-12-28`,
          label: 'Kiểm tra Học kỳ I',
          schoolNote: 'Dự đoán sớm 1 tuần an toàn (28/12–09/01)',
          hasVerifiedSchoolDate: false,
        },
    {
      examKind: 'GK2',
      examDate: grade === '12' ? `${y + 1}-03-01` : `${y + 1}-03-08`,
      label: 'Kiểm tra Giữa kỳ II',
      schoolNote:
        grade === '12'
          ? 'Dự đoán sớm 1 tuần an toàn (01/03–13/03)'
          : 'Dự đoán sớm 1 tuần an toàn (08/03–20/03)',
      hasVerifiedSchoolDate: false,
    },
    {
      examKind: 'HK2',
      examDate: grade === '12' ? `${y + 1}-05-03` : `${y + 1}-05-10`,
      label: 'Kiểm tra Học kỳ II',
      schoolNote:
        grade === '12'
          ? 'Khối 12 thi sớm ôn TN THPT & V-ACT (03/05–15/05)'
          : 'Dự đoán sớm 1 tuần an toàn (10/05–22/05)',
      hasVerifiedSchoolDate: false,
    },
  ];

  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const upcoming = candidates.find((c) => c.examDate >= todayIso) ?? candidates[candidates.length - 1]!;
  return upcoming;
}

export function fmtShortVnDate(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function fmtVnScore(v: number): string {
  const rounded = Math.round(v * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace('.', ',');
}

function roundHalfPoint(v: number): number {
  return Math.round(v * 2) / 2;
}

export type TargetScoreLadder = {
  recentScore: number;
  minTarget: number;
  maxTarget: number;
  recommendedTarget: number;
  presets: { value: number; tierLabel: string }[];
  stages: { stage: number; from: number; to: number }[];
  activeTarget: number;
};

export function computeTargetScoreLadder(
  rawRecent: number,
  chosenTarget?: number | null,
): TargetScoreLadder {
  const s = Math.max(0, Math.min(10, Math.round(rawRecent * 10) / 10));
  const maxTarget =
    s < 4.0 ? 5.5 : s >= 9.5 ? 10 : Math.min(10, Math.max(5.5, roundHalfPoint(s + 2.0)));
  const minTarget =
    s >= 9.5 ? 9.5 : Math.min(maxTarget, Math.max(4.5, roundHalfPoint(s + 0.5)));

  const rawCandidates =
    s >= 9.5
      ? [{ value: 10, tierLabel: 'Giữ đỉnh' }]
      : s < 4.0
        ? [
            { value: 4.5, tierLabel: 'Chắc gốc' },
            { value: 5.0, tierLabel: 'Khuyên chọn' },
            { value: 5.5, tierLabel: 'Bứt phá' },
          ]
        : s < 6.0
          ? [
              { value: Math.min(maxTarget, Math.max(5.0, roundHalfPoint(s + 1.0))), tierLabel: 'Chắc gốc' },
              { value: Math.min(maxTarget, Math.max(5.5, roundHalfPoint(s + 1.5))), tierLabel: 'Khuyên chọn' },
              { value: Math.min(maxTarget, Math.max(6.0, roundHalfPoint(s + 2.0))), tierLabel: 'Bứt phá' },
            ]
          : [
              { value: Math.min(maxTarget, roundHalfPoint(s + 0.5)), tierLabel: 'Chắc gốc' },
              { value: Math.min(maxTarget, roundHalfPoint(s + 1.0)), tierLabel: 'Khuyên chọn' },
              { value: Math.min(maxTarget, roundHalfPoint(s + 1.5)), tierLabel: 'Bứt phá' },
            ];

  const seen = new Set<number>();
  const presets: { value: number; tierLabel: string }[] = [];
  for (const item of rawCandidates) {
    const val = Math.max(minTarget, Math.min(maxTarget, item.value));
    if (!seen.has(val)) {
      seen.add(val);
      presets.push({ value: val, tierLabel: item.tierLabel });
    }
  }
  presets.sort((a, b) => a.value - b.value);

  const recommendedTarget =
    presets.find((p) => p.tierLabel === 'Khuyên chọn')?.value ??
    presets[Math.min(1, presets.length - 1)]?.value ??
    maxTarget;

  const activeTarget =
    typeof chosenTarget === 'number' && Number.isFinite(chosenTarget)
      ? Math.max(minTarget, Math.min(maxTarget, Math.round(chosenTarget * 10) / 10))
      : recommendedTarget;

  const stages: { stage: number; from: number; to: number }[] = [
    { stage: 1, from: s, to: activeTarget },
  ];
  let prev = activeTarget;
  while (stages.length < 3 && prev < 10) {
    const step = prev < 6.0 ? 1.5 : 1.0;
    const next = Math.min(10, roundHalfPoint(prev + step));
    if (next <= prev) break;
    stages.push({ stage: stages.length + 1, from: prev, to: next });
    prev = next;
  }

  return { recentScore: s, minTarget, maxTarget, recommendedTarget, presets, stages, activeTarget };
}

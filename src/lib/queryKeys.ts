// Quy ước queryKey gắn theo studentId và chính sách staleTime / gcTime
// tối ưu cho máy RAM 1,5–2GB và video signed URL hết hạn sau 60 phút.

export const queryKeys = {
  dashboard: (studentId: number | undefined) => ['dashboard', studentId] as const,
  missions: (studentId: number | undefined) => ['missions', studentId] as const,
  inProgressAttempts: (studentId: number | undefined) => ['inProgressAttempts', studentId] as const,
  practiceSuggestion: (studentId: number | undefined) => ['practiceSuggestion', studentId] as const,
  enrollments: (studentId: number | undefined) => ['enrollments', studentId] as const,
  myClasses: (studentId: number | undefined) => ['myClasses', studentId] as const,
  announcements: (studentId: number | undefined) => ['announcements', studentId] as const,
  studentTodayHub: (studentId: number | undefined) => ['studentTodayHub', studentId] as const,
  studentReviewHub: (studentId: number | undefined) => ['studentReviewHub', studentId] as const,
  videoMarks: (studentId: number | undefined) => ['videoMarks', studentId] as const,
  pushSettings: (studentId: number | undefined) => ['pushSettings', studentId] as const,
  adaptiveMastery: (studentId: number | undefined, targetScore?: number) =>
    ['adaptiveMastery', studentId, targetScore ?? null] as const,

  workspace: () => ['workspace'] as const,
  course: (studentId: number | undefined, courseId: number) =>
    ['course', studentId, courseId] as const,
  examLibrary: (studentId: number | undefined) => ['examLibrary', studentId] as const,
  examLibraryItem: (studentId: number | undefined, examId: number) =>
    ['examLibraryItem', studentId, examId] as const,
  solutionVideos: () => ['solutionVideos'] as const,
  tikzImage: (codeHash: string) => ['tikzImage', codeHash] as const,
};

const MINUTE = 60_000;

export const QUERY_PRESETS = {
  // Tiến độ học: làm mới sau 30s và khi học sinh quay lại app.
  progress: {
    staleTime: 30_000,
    gcTime: 5 * MINUTE,
    refetchOnWindowFocus: true,
  },
  // Danh sách lớn ít đổi (thư viện ~699 đề, danh mục khóa): cache 5 phút, lọc local.
  catalog: {
    staleTime: 5 * MINUTE,
    gcTime: 10 * MINUTE,
    refetchOnWindowFocus: false,
  },
  // Chi tiết khóa & kho video chứa signed URL hết hạn sau 60 phút:
  // giữ dưới 45 phút để không bao giờ lấy nhầm URL hết hạn từ cache.
  signedMedia: {
    staleTime: 5 * MINUTE,
    gcTime: 40 * MINUTE,
    refetchOnWindowFocus: false,
  },
  // Chi tiết 1 đề (50–200 câu TeX): giải phóng RAM sau 1 phút khi rời màn
  // để tránh phình bộ nhớ trên máy Android RAM 1,5–2GB.
  heavyExamDetail: {
    staleTime: 2 * MINUTE,
    gcTime: 1 * MINUTE,
    refetchOnWindowFocus: false,
  },
} as const;

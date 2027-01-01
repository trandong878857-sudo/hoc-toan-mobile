export const queryKeys = { dashboard: (studentId: number | undefined) => ['dashboard', studentId] as const,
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
  adaptiveMastery: (studentId: number | undefined, targetScore?: number) => ['adaptiveMastery', studentId, targetScore ?? null] as const,
  workspace: () => ['workspace'] as const, course: (studentId: number | undefined, courseId: number) => ['course', studentId, courseId] as const,
  examLibrary: (studentId: number | undefined) => ['examLibrary', studentId] as const, examLibraryItem: (studentId: number | undefined, examId: number) =>
    ['examLibraryItem', studentId, examId] as const, solutionVideos: () => ['solutionVideos'] as const,
  tikzImage: (codeHash: string) => ['tikzImage', codeHash] as const, }; const MINUTE = 60_000; export const QUERY_PRESETS = { progress: { staleTime: 30_000,
    gcTime: 5 * MINUTE, refetchOnWindowFocus: true, }, catalog: { staleTime: 5 * MINUTE, gcTime: 10 * MINUTE, refetchOnWindowFocus: false, }, signedMedia: {
    staleTime: 5 * MINUTE, gcTime: 40 * MINUTE, refetchOnWindowFocus: false, }, heavyExamDetail: { staleTime: 2 * MINUTE, gcTime: 1 * MINUTE,
    refetchOnWindowFocus: false, }, } as const;

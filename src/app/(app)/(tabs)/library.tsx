import { MobileUnifiedMistakeNotebookV5 } from '../../../components/MobileCourseDiagnosticV5';
import Ionicons from '@expo/vector-icons/Ionicons';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { CasioHeaderButton } from '../../../components/CasioBottomSheet';
import { ChapterCasioSkillsBlock, StudentCasioVideoHub } from '../../../components/CasioSkillComponents';
import { MathContent } from '../../../components/MathContent';
import { formulaTierMeta } from '../../../components/PreExamFormulaGate';
import { ShareFrameButton } from '../../../components/ShareFrameButton';
import { StudentPlusModal, useStudentPlusStatus } from '../../../components/StudentPlusModal';
import {
  ACCENT,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  errorMessage,
} from '../../../components/ui';
import {
  getOrCreateSelfServiceExamLink,
  getStudentReviewHub,
  setVideoMark,
  startChapterFocusedPractice,
  type FormulaRow,
  type StudentReviewHubResponse,
} from '../../../lib/api';

function formatFormulaRowsTex(rows: FormulaRow[] | undefined, fallbackTex: string): string {
  const list = rows && rows.length > 0 ? rows : fallbackTex ? [{ label: '', tex: fallbackTex }] : [];
  return list
    .map((r) => (r.label ? `**${r.label}**\n${r.tex}` : r.tex))
    .join('\n\n──────────────────\n\n');
}
import { useAuth } from '../../../lib/auth';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

function masteryMeta(status: 'strong' | 'learning' | 'weak' | 'not_started', pct: number | null) {
  if (status === 'not_started' || pct === null) {
    return { label: 'Chưa luyện', color: '#5B6661', bg: '#F1F5F3', bar: '#CBD5E1' };
  }
  if (status === 'strong') {
    return { label: `Đã vững ${pct}%`, color: '#15803D', bg: '#DCFCE7', bar: '#16A34A' };
  }
  if (status === 'learning') {
    return { label: `Đang ôn ${pct}%`, color: '#B45309', bg: '#FEF3C7', bar: '#D97706' };
  }
  return { label: `Đang ôn ${pct}%`, color: '#B91C1C', bg: '#FEE2E2', bar: '#DC2626' };
}

// Tab 3 "Ôn tập" (0 tab con, 0 hộp lọc Tỉnh/Trường/Năm/Kỳ, khóa cứng 100% đúng khối của học sinh):
// - 1 ô tìm kiếm nhanh ở đầu.
// - Khu vực 1 (Ghim đầu trang): "🏛️ Đề thật các năm của trường & tỉnh em" (tự mở sẵn kỳ sắp thi).
// - Khu vực 2 (Bên dưới): Danh sách Chương SGK của khối đang học (mở chương nào hiện chung
//   Mức vững BKT + Công thức chương + Video có Thích/Lưu & Hỏi sâu theo giây + 2–3 Đề rèn chương).
export default function ReviewHubScreen() {
  const { token, student } = useAuth();
  const queryClient = useQueryClient();

  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [showOtherSchools, setShowOtherSchools] = useState(false);
  const [schoolSectionOpen, setSchoolSectionOpen] = useState(false);
  const [chaptersSectionOpen, setChaptersSectionOpen] = useState(false);
  const [openTerms, setOpenTerms] = useState<Record<string, boolean>>({});
  const [openChapters, setOpenChapters] = useState<Record<number, boolean>>({});
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusReason, setPlusReason] = useState<string | undefined>(undefined);

  const plusStatus = useStudentPlusStatus(Boolean(token));

  const reviewQuery = useQuery({
    queryKey: queryKeys.studentReviewHub(student?.id),
    queryFn: ({ signal }) => getStudentReviewHub({ sessionToken: token as string }, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const startExamMut = useMutation({
    mutationFn: (libraryExamId: number) => getOrCreateSelfServiceExamLink(libraryExamId),
    retry: false,
    onSuccess: (res) => {
      router.push(`/(app)/exam/take/${res.token}`);
    },
    onError: (err) => Alert.alert('Chưa mở được đề', errorMessage(err)),
  });

  const startChapterPracticeMut = useMutation({
    mutationFn: (input: { grade: '10' | '11' | '12'; chapterNo: number; count: 5 | 15 }) =>
      startChapterFocusedPractice({
        sessionToken: token as string,
        ...input,
      }),
    retry: false,
    onSuccess: (res) => {
      router.push(`/(app)/exam/take/${res.shareToken}`);
    },
    onError: (err) => Alert.alert('Chưa tạo được bài luyện chương', errorMessage(err)),
  });

  const markVideoMut = useMutation({
    mutationFn: ({ videoId, patch }: { videoId: number; patch: { liked?: boolean; saved?: boolean } }) =>
      setVideoMark(token as string, videoId, patch),
    retry: false,
    onSuccess: (res) => {
      // Cập nhật lạc quan trực tiếp vào cache reviewHub để nút Thích/Lưu phản hồi tức thì
      queryClient.setQueryData<StudentReviewHubResponse>(
        queryKeys.studentReviewHub(student?.id),
        (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            chapters: prev.chapters.map((ch) => ({
              ...ch,
              videos: ch.videos.map((v) =>
                v.id === res.videoId
                  ? { ...v, liked: res.liked, saved: res.saved, likeCount: res.likeCount }
                  : v,
              ),
            })),
          };
        },
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.videoMarks(student?.id) });
    },
    onError: (err) => Alert.alert('Chưa lưu được', errorMessage(err)),
  });

  const handleStartExam = (libraryExamId: number) => {
    const ps = plusStatus.data;
    if (
      ps &&
      ps.billingEnabled &&
      !ps.isPlus &&
      ps.quotasToday.selfExamsStarted >= ps.limits.freeExamsPerDay
    ) {
      setPlusReason(
        `Hôm nay em đã dùng hết ${ps.limits.freeExamsPerDay} lượt làm đề tự luyện miễn phí. Nâng cấp Học Tốt Plus để làm đề không giới hạn, hoặc hẹn ngày mai làm tiếp miễn phí nhé!`,
      );
      setPlusOpen(true);
      return;
    }
    startExamMut.mutate(libraryExamId);
  };

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([reviewQuery.refetch(), plusStatus.refetch()]);
    } finally {
      setRefreshing(false);
    }
  };

  const normalizedSearch = search.trim().toLowerCase();

  const filteredTerms = useMemo(() => {
    const terms = reviewQuery.data?.pastSchoolExamsByTerm ?? [];
    return terms
      .map((group) => {
        const filteredExams = group.exams.filter((ex) => {
          if (!showOtherSchools && !ex.isMySchool && !ex.isMyProvince) return false;
          if (!normalizedSearch) return true;
          return (
            ex.title.toLowerCase().includes(normalizedSearch) ||
            ex.school.toLowerCase().includes(normalizedSearch) ||
            ex.province.toLowerCase().includes(normalizedSearch) ||
            ex.schoolYear.toLowerCase().includes(normalizedSearch)
          );
        });
        return { ...group, exams: filteredExams };
      })
      .filter((g) => g.exams.length > 0);
  }, [reviewQuery.data?.pastSchoolExamsByTerm, showOtherSchools, normalizedSearch]);

  const hasOtherSchoolExams = useMemo(() => {
    const terms = reviewQuery.data?.pastSchoolExamsByTerm ?? [];
    return terms.some((g) => g.exams.some((e) => !e.isMySchool && !e.isMyProvince));
  }, [reviewQuery.data?.pastSchoolExamsByTerm]);

  const filteredChapters = useMemo(() => {
    const list = reviewQuery.data?.chapters ?? [];
    if (!normalizedSearch) return list;
    return list
      .map((ch) => {
        const titleMatch = ch.title.toLowerCase().includes(normalizedSearch);
        if (titleMatch) return ch;
        const formulas = ch.formulas.filter((f) =>
          f.title.toLowerCase().includes(normalizedSearch),
        );
        const videos = ch.videos.filter(
          (v) =>
            v.title.toLowerCase().includes(normalizedSearch) ||
            (v.lessonTitle ?? '').toLowerCase().includes(normalizedSearch),
        );
        const practiceExams = ch.practiceExams.filter((e) =>
          e.title.toLowerCase().includes(normalizedSearch),
        );
        const casioSkills = (ch.casioSkills ?? []).filter((s) =>
          `${s.title} ${s.topic} ${s.badge}`.toLowerCase().includes(normalizedSearch),
        );
        if (formulas.length === 0 && videos.length === 0 && practiceExams.length === 0 && casioSkills.length === 0) {
          return null;
        }
        return { ...ch, formulas, videos, practiceExams, casioSkills };
      })
      .filter((c): c is StudentReviewHubResponse['chapters'][number] => c !== null);
  }, [reviewQuery.data?.chapters, normalizedSearch]);

  if (reviewQuery.isPending && !reviewQuery.data) {
    return (
      <Screen tab>
        <LoadingState />
      </Screen>
    );
  }

  if (reviewQuery.isError || !reviewQuery.data) {
    return (
      <Screen tab>
        <ErrorState
          message={errorMessage(reviewQuery.error)}
          onRetry={() => void reviewQuery.refetch()}
        />
      </Screen>
    );
  }

  const hub = reviewQuery.data;

  const isTermExpanded = (term: string, isUpcoming: boolean) => {
    if (normalizedSearch) return true;
    if (term in openTerms) return Boolean(openTerms[term]);
    return isUpcoming;
  };

  const isChapterExpanded = (chapterNumber: number, index: number) => {
    if (normalizedSearch) return true;
    if (chapterNumber in openChapters) return Boolean(openChapters[chapterNumber]);
    return index === 0;
  };

  return (
    <Screen tab refreshing={refreshing} onRefresh={onRefresh}>
      {/* 1 ô tìm kiếm nhanh + nút mở Máy tính Casio ở đầu tab Ôn tập */}
      <View style={styles.topSearchRow}>
        <View style={[styles.searchBar, styles.searchBarFlex]}>
          <Ionicons name="search-outline" size={18} color="#6B7872" />
          <TextInput
            style={styles.searchInput}
            value={search}
            onChangeText={setSearch}
            placeholder={`Tìm nhanh đề, chương, công thức, video Toán ${hub.studentGrade}…`}
            placeholderTextColor="#8B9691"
            clearButtonMode="while-editing"
          />
          {search.length > 0 ? (
            <Pressable onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color="#8B9691" />
            </Pressable>
          ) : null}
        </View>
        <CasioHeaderButton compact />
      </View>

      {/* KHỐI 0 (V5.0): 📕 Sổ Phục Thù Lỗi Sai Cá Nhân Hợp Nhất */}
      <MobileUnifiedMistakeNotebookV5 sessionToken={token} />

      {/* KHỐI 1: 🏛️ Đề thi trường & tỉnh em (mặc định thu gọn) */}
      <Card>
        <Pressable
          style={styles.accordionHeader}
          onPress={() => setSchoolSectionOpen((v) => !v)}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.zoneTitle}>🏛️ Đề thi trường &amp; tỉnh em</Text>
            <Text style={styles.zoneSub}>
              {filteredTerms.reduce((sum, g) => sum + g.exams.length, 0)} đề Toán {hub.studentGrade}
              {hub.schoolName ? ` · ${hub.schoolName}` : ''}
            </Text>
          </View>
          <Ionicons
            name={Boolean(normalizedSearch) || schoolSectionOpen ? 'chevron-up' : 'chevron-down'}
            size={20}
            color="#5B6661"
          />
        </Pressable>
      </Card>

      {Boolean(normalizedSearch) || schoolSectionOpen ? (
        <>
      {filteredTerms.length === 0 ? (
        <Card>
          <Text style={styles.meta}>
            {showOtherSchools
              ? 'Chưa có đề phù hợp với từ khóa tìm kiếm.'
              : `Chưa có đề thật lưu sẵn của ${hub.schoolName || hub.province || 'trường em'} cho kỳ này.`}
          </Text>
        </Card>
      ) : (
        filteredTerms.map((group) => {
          const expanded = isTermExpanded(group.term, group.isUpcoming);
          return (
            <Card key={group.term}>
              <Pressable
                style={styles.accordionHeader}
                onPress={() =>
                  setOpenTerms((prev) => ({ ...prev, [group.term]: !expanded }))
                }
              >
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <Text style={styles.termTitle}>{group.label}</Text>
                  {group.isUpcoming ? (
                    <View style={styles.upcomingBadge}>
                      <Text style={styles.upcomingBadgeText}>Sắp thi</Text>
                    </View>
                  ) : null}
                  <Text style={styles.countText}>({group.exams.length} đề)</Text>
                </View>
                <Ionicons
                  name={expanded ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color="#5B6661"
                />
              </Pressable>

              {expanded ? (
                <View style={styles.termList}>
                  {group.exams.map((ex) => (
                    <View key={ex.libraryExamId} style={styles.examRow}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.examRowTitle} numberOfLines={2}>
                          {typeof ex.title === 'string' ? formatInlineTexForNativeText(ex.title) : ex.title}
                        </Text>
                        <Text style={styles.metaSmall}>
                          {[
                            ex.isMySchool ? `⭐ ${ex.school}` : ex.school || ex.province,
                            ex.schoolYear,
                            `${ex.questionCount} câu`,
                            ex.difficultyLabel,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </View>
                      <View style={styles.examRowBtns}>
                        <Pressable
                          style={styles.doBtn}
                          onPress={() => handleStartExam(ex.libraryExamId)}
                          disabled={startExamMut.isPending}
                        >
                          <Text style={styles.doBtnText}>Làm đề</Text>
                        </Pressable>
                        <Pressable
                          style={styles.viewBtn}
                          onPress={() => router.push(`/(app)/exam/${ex.libraryExamId}`)}
                        >
                          <Text style={styles.viewBtnText}>Xem</Text>
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              ) : null}
            </Card>
          );
        })
      )}

      {hasOtherSchoolExams ? (
        <Pressable
          style={styles.otherSchoolToggle}
          onPress={() => setShowOtherSchools((prev) => !prev)}
        >
          <Text style={styles.otherSchoolText}>
            {showOtherSchools
              ? 'Thu gọn về riêng đề trường & tỉnh em'
              : `Xem thêm đề các trường khác cùng khối ${hub.studentGrade} →`}
          </Text>
        </Pressable>
      ) : null}
        </>
      ) : null}

      {/* KHỐI 2: 📚 Ôn tập các chương Toán {grade} (mặc định thu gọn) */}
      <Card>
        <Pressable
          style={styles.accordionHeader}
          onPress={() => setChaptersSectionOpen((v) => !v)}
        >
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.zoneTitle}>📚 Ôn tập các chương Toán {hub.studentGrade}</Text>
            <Text style={styles.zoneSub}>
              {filteredChapters.length} chương SGK · Công thức, video &amp; luyện tập từng chương
            </Text>
          </View>
          <Ionicons
            name={Boolean(normalizedSearch) || chaptersSectionOpen ? 'chevron-up' : 'chevron-down'}
            size={20}
            color="#5B6661"
          />
        </Pressable>
      </Card>

      {Boolean(normalizedSearch) || chaptersSectionOpen ? (
        filteredChapters.length === 0 ? (
        <EmptyState message="Không tìm thấy chương nào khớp từ khóa." />
      ) : (
        filteredChapters.map((ch, idx) => {
          const expanded = isChapterExpanded(ch.chapterNumber, idx);
          const m = masteryMeta(ch.status, ch.masteryPercent);
          const unlockedFormulas = ch.formulas.filter((f) => !f.locked);
          const lockedFormulas = ch.formulas.filter((f) => f.locked);

          return (
            <Card key={ch.chapterNumber}>
              <Pressable
                style={styles.chapterHeader}
                onPress={() =>
                  setOpenChapters((prev) => ({
                    ...prev,
                    [ch.chapterNumber]: !expanded,
                  }))
                }
              >
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={styles.chapterTitleRow}>
                    <Text style={styles.chapterTitle} numberOfLines={2}>
                      Chương {ch.chapterNumber}: {typeof ch.title === 'string' ? formatInlineTexForNativeText(ch.title) : ch.title}
                    </Text>
                  </View>
                  <View style={styles.masteryRow}>
                    <View style={[styles.masteryPill, { backgroundColor: m.bg }]}>
                      <Text style={[styles.masteryPillText, { color: m.color }]}>{m.label}</Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            width: `${Math.max(4, Math.min(100, ch.masteryPercent ?? 0))}%`,
                            backgroundColor: m.bar,
                          },
                        ]}
                      />
                    </View>
                  </View>
                </View>
                <Ionicons
                  name={expanded ? 'chevron-up' : 'chevron-down'}
                  size={20}
                  color="#5B6661"
                />
              </Pressable>

              {expanded ? (
                <View style={styles.chapterBody}>
                  {/* A. Công thức chương */}
                  {ch.formulas.length > 0 ? (
                    <View style={styles.subBlock}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <Text style={styles.subBlockTitle}>
                          📐 Công thức trọng tâm ({ch.formulas.length})
                        </Text>
                        {ch.formulas[0] ? (
                          <ShareFrameButton
                            type="kien-thuc"
                            slug={ch.formulas[0].slug}
                            title={`${ch.title} — ${ch.formulas[0].title}`}
                            compact
                          />
                        ) : null}
                      </View>
                      {unlockedFormulas.length > 0 ? (
                        <MathContent
                          sections={unlockedFormulas.map((f) => {
                            const tier = formulaTierMeta(f.tier);
                            const bodyTex = formatFormulaRowsTex(f.formulaRows, f.formulaTex);
                            return {
                              id: `cf-${f.slug}`,
                              badge: tier.label,
                              tex: `**${f.title}**\n\n${bodyTex}${f.tipTex ? `\n\n💡 Mẹo nhớ: ${f.tipTex}` : ''}`,
                            };
                          })}
                        />
                      ) : null}
                      {lockedFormulas.length > 0 ? (
                        <Pressable
                          style={styles.lockedFormulaCard}
                          onPress={() => {
                            setPlusReason(
                              'Mở khóa tầng công thức Giải nhanh 9+ & Tham số m với gói Học Tốt Plus.',
                            );
                            setPlusOpen(true);
                          }}
                        >
                          <Ionicons name="lock-closed-outline" size={16} color="#B45309" />
                          <Text style={styles.lockedFormulaText}>
                            +{lockedFormulas.length} công thức Giải nhanh 9+ / Tham số m (Mở với Plus)
                          </Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}

                  {/* A.5. Kỹ năng bấm máy chương này (Điểm chạm 2) */}
                  {(ch.casioSkills ?? []).length > 0 ? (
                    <View style={styles.subBlock}>
                      <ChapterCasioSkillsBlock
                        skills={ch.casioSkills ?? []}
                        remainingFreeUnlocksToday={hub.casioHub?.remainingFreeUnlocksToday ?? 0}
                        sessionToken={token ?? undefined}
                        onOpenPlus={(reason) => {
                          setPlusReason(reason);
                          setPlusOpen(true);
                        }}
                      />
                    </View>
                  ) : null}

                  {/* B. Video bài giảng (có Thích / Lưu & bấm mở xem + Hỏi sâu theo giây) */}
                  {ch.videos.length > 0 ? (
                    <View style={styles.subBlock}>
                      <Text style={styles.subBlockTitle}>
                        🎬 Video bài giảng & giải chi tiết ({ch.videos.length})
                      </Text>
                      {ch.videos.map((vid) => (
                        <View key={vid.id} style={styles.videoRow}>
                          <Pressable
                            style={{ flex: 1, gap: 2 }}
                            onPress={() => router.push(`/(app)/video/${vid.id}`)}
                          >
                            <Text style={styles.videoTitle} numberOfLines={2}>
                              ▶ {typeof vid.title === 'string' ? formatInlineTexForNativeText(vid.title) : vid.title}
                            </Text>
                            <Text style={styles.metaSmall}>
                              {[
                                vid.lessonTitle,
                                vid.completed ? '✓ Đã xem xong' : vid.watched ? 'Đang xem' : null,
                              ]
                                .filter(Boolean)
                                .join(' · ') || 'Bấm để xem & Hỏi Trợ giảng theo giây'}
                            </Text>
                          </Pressable>
                          <View style={styles.videoActions}>
                            <Pressable
                              hitSlop={6}
                              style={[styles.iconPill, vid.liked && styles.iconPillLiked]}
                              onPress={() =>
                                markVideoMut.mutate({
                                  videoId: vid.id,
                                  patch: { liked: !vid.liked },
                                })
                              }
                            >
                              <Ionicons
                                name={vid.liked ? 'heart' : 'heart-outline'}
                                size={15}
                                color={vid.liked ? '#DC2626' : '#5B6661'}
                              />
                              <Text
                                style={[
                                  styles.iconPillText,
                                  vid.liked && { color: '#DC2626' },
                                ]}
                              >
                                {vid.likeCount}
                              </Text>
                            </Pressable>
                            <Pressable
                              hitSlop={6}
                              style={[styles.iconPill, vid.saved && styles.iconPillSaved]}
                              onPress={() =>
                                markVideoMut.mutate({
                                  videoId: vid.id,
                                  patch: { saved: !vid.saved },
                                })
                              }
                            >
                              <Ionicons
                                name={vid.saved ? 'bookmark' : 'bookmark-outline'}
                                size={15}
                                color={vid.saved ? ACCENT : '#5B6661'}
                              />
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {/* C. Luyện tập Chương: rút trực tiếp từ ngân hàng chương + Đề chuyên đề chương */}
                  {(ch.bankQuestionCount ?? 0) > 0 || ch.practiceExams.length > 0 ? (
                    <View style={styles.subBlock}>
                      <Text style={styles.subBlockTitle}>
                        📝 Luyện tập Chương {ch.chapterNumber}
                      </Text>
                      {(ch.bankQuestionCount ?? 0) > 0 ? (
                        <View style={styles.chapterQuickBox}>
                          <Text style={styles.metaSmall}>
                            100% câu Toán {hub.studentGrade} · Chương {ch.chapterNumber} ({ch.bankQuestionCount} câu sẵn có)
                          </Text>
                          <View style={styles.chapterQuickBtns}>
                            <Pressable
                              style={styles.doBtn}
                              disabled={startChapterPracticeMut.isPending}
                              onPress={() =>
                                startChapterPracticeMut.mutate({
                                  grade: hub.studentGrade,
                                  chapterNo: ch.chapterNumber,
                                  count: 5,
                                })
                              }
                            >
                              <Text style={styles.doBtnText}>
                                {startChapterPracticeMut.isPending
                                  ? 'Đang tạo…'
                                  : '⚡ Luyện nhanh 5 câu'}
                              </Text>
                            </Pressable>
                            {(ch.bankQuestionCount ?? 0) >= 10 ? (
                              <Pressable
                                style={styles.viewBtn}
                                disabled={startChapterPracticeMut.isPending}
                                onPress={() =>
                                  startChapterPracticeMut.mutate({
                                    grade: hub.studentGrade,
                                    chapterNo: ch.chapterNumber,
                                    count: 15,
                                  })
                                }
                              >
                                <Text style={styles.viewBtnText}>🎯 Đề 15 câu</Text>
                              </Pressable>
                            ) : null}
                          </View>
                        </View>
                      ) : null}
                      {ch.practiceExams.map((ex) => (
                        <View key={ex.libraryExamId} style={styles.examRow}>
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={styles.examRowTitle} numberOfLines={2}>
                              {typeof ex.title === 'string' ? formatInlineTexForNativeText(ex.title) : ex.title}
                            </Text>
                            <Text style={styles.metaSmall}>
                              {[ex.schoolYear, `${ex.questionCount} câu`, ex.difficultyLabel]
                                .filter(Boolean)
                                .join(' · ')}
                            </Text>
                          </View>
                          <View style={styles.examRowBtns}>
                            <Pressable
                              style={styles.doBtn}
                              onPress={() => handleStartExam(ex.libraryExamId)}
                              disabled={startExamMut.isPending}
                            >
                              <Text style={styles.doBtnText}>Làm đề</Text>
                            </Pressable>
                            <Pressable
                              style={styles.viewBtn}
                              onPress={() => router.push(`/(app)/exam/${ex.libraryExamId}`)}
                            >
                              <Text style={styles.viewBtnText}>Xem</Text>
                            </Pressable>
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : null}

                  {ch.formulas.length === 0 &&
                  ch.videos.length === 0 &&
                  ch.practiceExams.length === 0 &&
                  (ch.bankQuestionCount ?? 0) === 0 ? (
                    <Text style={styles.metaSmall}>
                      Đang cập nhật thêm học liệu cho chương này.
                    </Text>
                  ) : null}
                </View>
              ) : null}
            </Card>
          );
        })
      )
      ) : null}

      {/* KHỐI 3: 🧮 Phòng bấm máy & Video (mặc định thu gọn) */}
      <StudentCasioVideoHub
        studentGrade={hub.studentGrade}
        searchQuery={search}
        sessionToken={token ?? undefined}
        defaultCollapsed
        onOpenPlus={(reason) => {
          setPlusReason(reason);
          setPlusOpen(true);
        }}
      />

      <StudentPlusModal
        visible={plusOpen}
        reason={plusReason}
        onClose={() => setPlusOpen(false)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  topSearchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchBarFlex: {
    flex: 1,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6DFDA',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchInput: { flex: 1, fontSize: 14, color: '#141917', padding: 0 },

  zoneHeader: { gap: 2 },
  zoneTitle: { fontSize: 16.5, fontWeight: '800', color: '#141917' },
  zoneSub: { fontSize: 12.5, color: '#5B6661', lineHeight: 18 },
  meta: { fontSize: 13.5, color: '#4B5550', lineHeight: 19 },
  metaSmall: { fontSize: 12, color: '#5B6661', lineHeight: 17 },

  accordionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  termTitle: { fontSize: 15, fontWeight: '800', color: '#141917' },
  upcomingBadge: {
    backgroundColor: '#FEF2F2',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  upcomingBadgeText: { fontSize: 11, fontWeight: '800', color: '#B91C1C' },
  countText: { fontSize: 12.5, color: '#5B6661', fontWeight: '600' },

  termList: { gap: 8, marginTop: 8 },
  examRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAF9',
    borderWidth: 1,
    borderColor: '#E4EAE7',
    borderRadius: 11,
    padding: 10,
  },
  examRowTitle: { fontSize: 14, fontWeight: '700', color: '#141917', lineHeight: 19 },
  examRowBtns: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  doBtn: {
    backgroundColor: ACCENT,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  doBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
  viewBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C5DDD1',
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  viewBtnText: { color: ACCENT, fontSize: 12.5, fontWeight: '700' },

  otherSchoolToggle: { alignSelf: 'flex-start', paddingVertical: 4 },
  otherSchoolText: { fontSize: 13, fontWeight: '700', color: ACCENT },

  chapterHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  chapterTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  chapterTitle: { fontSize: 15, fontWeight: '800', color: '#141917', lineHeight: 20 },
  masteryRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  masteryPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  masteryPillText: { fontSize: 11.5, fontWeight: '800' },
  barTrack: {
    flex: 1,
    height: 6,
    borderRadius: 999,
    backgroundColor: '#E8EEEB',
    overflow: 'hidden',
  },
  barFill: { height: '100%', borderRadius: 999 },

  chapterBody: {
    gap: 14,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E8EEEB',
  },
  subBlock: { gap: 8 },
  subBlockTitle: { fontSize: 13.5, fontWeight: '800', color: '#1F2A24' },
  lockedFormulaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 10,
    padding: 10,
  },
  lockedFormulaText: { flex: 1, fontSize: 13, fontWeight: '700', color: '#92400E' },

  videoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F8FAF9',
    borderWidth: 1,
    borderColor: '#E4EAE7',
    borderRadius: 11,
    padding: 10,
  },
  videoTitle: { fontSize: 13.5, fontWeight: '700', color: '#141917', lineHeight: 18 },
  videoActions: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  iconPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE4E0',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  iconPillLiked: { backgroundColor: '#FEF2F2', borderColor: '#FECACA' },
  iconPillSaved: { backgroundColor: '#E8F3EE', borderColor: '#BBD9CA' },
  iconPillText: { fontSize: 12, fontWeight: '700', color: '#4B5550' },
  chapterQuickBox: {
    backgroundColor: '#EDF6F1',
    borderWidth: 1,
    borderColor: '#C5DDD1',
    borderRadius: 11,
    padding: 10,
    gap: 8,
  },
  chapterQuickBtns: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
});

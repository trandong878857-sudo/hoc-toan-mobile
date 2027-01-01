import { MobileStudentQrAndBackpackCardV54 } from '../../../components/MobileMinistryQrAndOmrV54';
import { MobileTodayTop3RadarV5 } from '../../../components/MobileCourseDiagnosticV5';
import { MobileExamCountdown2K9Card } from '../../../components/MobileExamCountdown2K9Card';
import { MobileStreakOfflineA4V52 } from '../../../components/MobileStreakOfflineA4V52';
import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BlueprintCaptureModal } from '../../../components/BlueprintCaptureModal';
import { CasioHeaderButton } from '../../../components/CasioBottomSheet';
import { MathContent } from '../../../components/MathContent';
import { PreExamFormulaGate } from '../../../components/PreExamFormulaGate';
import { SolutionStepTutor } from '../../../components/SolutionStepTutor';
import {
  StudentPlusModal,
  studentPlusBadgeInfo,
  useStudentPlusStatus,
} from '../../../components/StudentPlusModal';
import {
  ACCENT,
  Card,
  Chip,
  ErrorState,
  LoadingState,
  PrimaryButton,
  Screen,
  errorMessage,
} from '../../../components/ui';
import {
  confirmStudentExamDate,
  getMyInProgressAttempts,
  getOrCreateSelfServiceExamLink,
  getStudentDashboardBySession,
  getStudentTodayHub,
  listFormulaHandbook,
  listSchoolExamSchedules,
  type PreExamFormulaDrillCard,
  type StudentDashboardResponse,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { normalizeVietnamese } from '../../../lib/formatters';
import {
  fmtShortVnDate,
  predictSchoolUpcomingExam,
  type ExamKindCode,
} from '../../../lib/precisionCatalog';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

const OPTION_LETTERS = ['A', 'B', 'C', 'D'];
const STATEMENT_LETTERS = ['a', 'b', 'c', 'd'];

function todayLocalKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Tab 1 "Hôm nay": Thẻ mục tiêu 2 dòng + Gửi cấu trúc cô dặn -> Bước 1 khảo 5 công thức (90s)
// -> Bước 2 Đề thật năm ngoái trường/tỉnh + Đề ôn vừa sức -> Nút 3 phút gỡ 4 câu bẫy.
export default function TodayScreen() {
  const { token, student } = useAuth();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);
  const [blueprintOpen, setBlueprintOpen] = useState(false);
  const [formulaGateOpen, setFormulaGateOpen] = useState(false);
  const [formulaDoneToday, setFormulaDoneToday] = useState(false);
  const [microDrillOpen, setMicroDrillOpen] = useState(false);
  const [microAnswers, setMicroAnswers] = useState<Record<number, string>>({});
  const [microChecked, setMicroChecked] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusReason, setPlusReason] = useState<string | undefined>(undefined);
  const [localConfirmedTerm, setLocalConfirmedTerm] = useState<string | null>(null);
  const [examModalKind, setExamModalKind] = useState<ExamKindCode>('HK1');
  const [examModalDate, setExamModalDate] = useState('');
  const [examModalInitializedFor, setExamModalInitializedFor] = useState<string>('');

  const plusStatus = useStudentPlusStatus(Boolean(token));
  const plusBadge = studentPlusBadgeInfo(plusStatus.data);

  useEffect(() => {
    void AsyncStorage.getItem(`ht-today-formula-done-${todayLocalKey()}`)
      .then((val) => {
        if (val === '1') setFormulaDoneToday(true);
      })
      .catch(() => undefined);
  }, []);

  const dashboard = useQuery({
    queryKey: queryKeys.dashboard(student?.id),
    queryFn: ({ signal }) => getStudentDashboardBySession(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  // Cổng Cam kết bắt buộc 1 lần (TẮT hoàn toàn khi chế độ Luyện đề thuần / tầng exam_only & exam_pro).
  useEffect(() => {
    if (!dashboard.data) return;
    const ent = dashboard.data.profile.entitlements;
    if (ent?.showTodayTab === false) {
      router.replace('/(app)/(tabs)/library');
      return;
    }
    if (dashboard.data.profile.commitmentCompleted === false && !ent?.skipMandatoryCommitment) {
      router.replace('/(app)/onboarding');
    }
  }, [dashboard.data]);

  const hubQuery = useQuery({
    queryKey: queryKeys.studentTodayHub(student?.id),
    queryFn: ({ signal }) => getStudentTodayHub({ sessionToken: token as string }, signal),
    enabled: Boolean(token) && ((dashboard.data?.profile as { learningMode?: string } | undefined)?.learningMode === 'exam_only' || dashboard.data?.profile.commitmentCompleted !== false),
    ...QUERY_PRESETS.progress,
  });

  const handbookQuery = useQuery({
    queryKey: ['today-formula-cards', student?.id],
    queryFn: ({ signal }) => listFormulaHandbook({ sessionToken: token as string }, signal),
    enabled: Boolean(token) && ((dashboard.data?.profile as { learningMode?: string } | undefined)?.learningMode === 'exam_only' || dashboard.data?.profile.commitmentCompleted !== false),
    staleTime: 60_000,
  });

  const inProgressQuery = useQuery({
    queryKey: queryKeys.inProgressAttempts(student?.id),
    queryFn: ({ signal }) => getMyInProgressAttempts(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const schoolSchedulesQuery = useQuery({
    queryKey: ['schoolExamSchedules'],
    queryFn: ({ signal }) => listSchoolExamSchedules(signal),
    staleTime: 120_000,
  });

  const dynamicSuggestedExam = useMemo(() => {
    const rawGrade = hubQuery.data?.studentSummary.grade || dashboard.data?.profile.grade || '11';
    const gradeCode: '10' | '11' | '12' =
      rawGrade === '10' || rawGrade === '11' || rawGrade === '12' ? rawGrade : '11';
    const schoolName =
      hubQuery.data?.studentSummary.schoolName || dashboard.data?.profile.schoolName || '';
    const base = predictSchoolUpcomingExam(gradeCode, schoolName);
    const normSchool = normalizeVietnamese(schoolName);
    const schedules = schoolSchedulesQuery.data?.schedules ?? [];
    if (normSchool && schedules.length > 0) {
      const todayIso = new Date().toISOString().slice(0, 10);
      const matched = schedules
        .filter((sc) => {
          const scKey = normalizeVietnamese(sc.schoolName || sc.schoolKey);
          const schoolMatch =
            scKey && (normSchool.includes(scKey) || scKey.includes(normSchool));
          const gradeMatch = sc.grade === 'all' || sc.grade === gradeCode;
          return schoolMatch && gradeMatch && sc.examDate >= todayIso;
        })
        .sort((a, b) => a.examDate.localeCompare(b.examDate))[0];
      if (matched) {
        return {
          examKind: matched.examKind,
          examDate: matched.examDate,
          schoolNote: matched.note || `Lịch thi ${matched.examKind} của ${matched.schoolName}`,
        };
      }
    }
    return { examKind: base.examKind, examDate: base.examDate, schoolNote: base.schoolNote };
  }, [
    dashboard.data?.profile.grade,
    dashboard.data?.profile.schoolName,
    hubQuery.data?.studentSummary.grade,
    hubQuery.data?.studentSummary.schoolName,
    schoolSchedulesQuery.data?.schedules,
  ]);

  const currentTermKey = useMemo(() => {
    const now = new Date();
    const y = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
    return `${y}-${y + 1}:${dynamicSuggestedExam.examKind}`;
  }, [dynamicSuggestedExam.examKind]);

  useEffect(() => {
    if (!student?.id) return;
    void AsyncStorage.getItem(`ht:exam-date-confirmed:${student.id}:${currentTermKey}`)
      .then((val) => {
        if (val === '1') setLocalConfirmedTerm(currentTermKey);
      })
      .catch(() => undefined);
  }, [student?.id, currentTermKey]);

  const needsExamDateModal = useMemo(() => {
    const profile = dashboard.data?.profile;
    if (!profile) return false;
    if (profile.entitlements?.skipMandatoryExamDate) return false;
    if (profile.commitmentCompleted === false && !profile.entitlements?.skipMandatoryCommitment) return false;
    if (localConfirmedTerm === currentTermKey) return false;
    if (profile.examDateConfirmedTerm === currentTermKey) return false;
    // Chỉ bật popup 1 lần khi học sinh chưa có ngày thi cho kỳ hiện tại
    const hasCurrentTermDate =
      Boolean(profile.upcomingExamDate && /^\d{4}-\d{2}-\d{2}$/.test(profile.upcomingExamDate)) &&
      profile.upcomingExamKind === dynamicSuggestedExam.examKind;
    return !hasCurrentTermDate;
  }, [currentTermKey, dashboard.data?.profile, dynamicSuggestedExam.examKind, localConfirmedTerm]);

  useEffect(() => {
    if (!needsExamDateModal || examModalInitializedFor === currentTermKey) return;
    setExamModalKind(dynamicSuggestedExam.examKind);
    setExamModalDate(dynamicSuggestedExam.examDate);
    setExamModalInitializedFor(currentTermKey);
  }, [
    currentTermKey,
    dynamicSuggestedExam.examDate,
    dynamicSuggestedExam.examKind,
    examModalInitializedFor,
    needsExamDateModal,
  ]);

  const confirmExamDateMut = useMutation({
    mutationFn: () =>
      confirmStudentExamDate({
        sessionToken: token ?? undefined,
        upcomingExamKind: examModalKind,
        upcomingExamDate: examModalDate.trim(),
        termKey: currentTermKey,
      }),
    retry: false,
    onSuccess: () => {
      setLocalConfirmedTerm(currentTermKey);
      if (student?.id) {
        void AsyncStorage.setItem(
          `ht:exam-date-confirmed:${student.id}:${currentTermKey}`,
          '1',
        ).catch(() => undefined);
      }
      queryClient.setQueryData<StudentDashboardResponse>(
        queryKeys.dashboard(student?.id),
        (prev) =>
          prev
            ? {
                ...prev,
                profile: {
                  ...prev.profile,
                  upcomingExamKind: examModalKind,
                  upcomingExamDate: examModalDate.trim(),
                  examDateConfirmedTerm: currentTermKey,
                },
              }
            : prev,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.studentTodayHub(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.studentReviewHub(student?.id) });
    },
    onError: (err) => Alert.alert('Chưa lưu được ngày thi', errorMessage(err)),
  });

  const startLibraryLinkMut = useMutation({
    mutationFn: (libraryExamId: number) => getOrCreateSelfServiceExamLink(libraryExamId),
    retry: false,
    onSuccess: (res) => {
      router.push(`/(app)/exam/take/${res.token}`);
    },
    onError: (err) => {
      Alert.alert('Chưa mở được bài làm', errorMessage(err));
    },
  });

  const handleStartLibraryExam = (libraryExamId: number) => {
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
    startLibraryLinkMut.mutate(libraryExamId);
  };

  const handleStartPrimaryExam = () => {
    const primary = hubQuery.data?.step2PrimaryExam;
    if (!primary) return;
    if (primary.sourceKind === 'generated' && primary.shareToken) {
      router.push(`/(app)/exam/take/${primary.shareToken}`);
      return;
    }
    if (primary.sourceKind === 'library') {
      handleStartLibraryExam(primary.examId);
    }
  };

  const todayDrillCards = useMemo<PreExamFormulaDrillCard[]>(() => {
    const hub = hubQuery.data;
    if (!hub || !handbookQuery.data) return [];
    const bySlug = new Map(handbookQuery.data.cards.map((c) => [c.slug, c]));
    return hub.step1Formulas
      .map((f) => {
        const full = bySlug.get(f.slug);
        if (!full) return null;
        return {
          slug: full.slug,
          knowledgeCode: full.knowledgeCode,
          grade: full.grade,
          tier: full.tier,
          title: full.title,
          quizPromptTex: full.quizPromptTex,
          shuffledOptions: full.shuffledOptions,
        };
      })
      .filter((c): c is PreExamFormulaDrillCard => c !== null);
  }, [hubQuery.data, handbookQuery.data]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        dashboard.refetch(),
        hubQuery.refetch(),
        handbookQuery.refetch(),
        inProgressQuery.refetch(),
        plusStatus.refetch(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  if (dashboard.isPending || (hubQuery.isPending && !hubQuery.data)) {
    return (
      <Screen tab>
        <LoadingState />
      </Screen>
    );
  }

  if (hubQuery.isError || !hubQuery.data) {
    return (
      <Screen tab>
        <ErrorState
          message={errorMessage(hubQuery.error)}
          onRetry={() => void hubQuery.refetch()}
        />
      </Screen>
    );
  }

  const hub = hubQuery.data;
  const s = hub.studentSummary;
  const inProgressList = inProgressQuery.data?.attempts ?? [];

  const handleFormulaComplete = () => {
    setFormulaDoneToday(true);
    setFormulaGateOpen(false);
    void AsyncStorage.setItem(`ht-today-formula-done-${todayLocalKey()}`, '1').catch(() => undefined);
    void hubQuery.refetch();
  };

  const handleUrgentTaskPress = () => {
    const task = hub.urgentClassTask;
    if (!task) return;
    if (task.kind === 'video' && task.videoId) {
      router.push(`/(app)/video/${task.videoId}`);
      return;
    }
    router.push('/(app)/(tabs)/courses');
  };

  return (
    <Screen tab refreshing={refreshing} onRefresh={onRefresh}>
      {/* Dải nhắc cam nếu có bài thầy/cô giao sắp hết hạn */}
      {hub.urgentClassTask ? (
        <Pressable style={styles.urgentBanner} onPress={handleUrgentTaskPress}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.urgentTitle} numberOfLines={2}>
              📌 Thầy/cô giao: {hub.urgentClassTask.title}
            </Text>
            {hub.urgentClassTask.dueOn ? (
              <Text style={styles.urgentDue}>Hạn {fmtShortVnDate(hub.urgentClassTask.dueOn)}</Text>
            ) : null}
          </View>
          <View style={styles.urgentCta}>
            <Text style={styles.urgentCtaText}>Làm ngay →</Text>
          </View>
        </Pressable>
      ) : null}

      {/* Nhắc làm tiếp đề đang dở */}
      {inProgressList.length > 0 ? (
        <Pressable
          style={styles.resumeStrip}
          onPress={() => router.push(`/(app)/exam/take/${inProgressList[0]!.token}`)}
        >
          <Ionicons name="time-outline" size={18} color={ACCENT} />
          <Text style={styles.resumeText} numberOfLines={1}>
            Đang làm dở: {inProgressList[0]!.title} ({inProgressList[0]!.answered}/{inProgressList[0]!.total})
          </Text>
          <Text style={styles.resumeLink}>Tiếp →</Text>
        </Pressable>
      ) : null}

      {/* Thẻ Mục tiêu 2 dòng + nút Gửi cấu trúc cô dặn */}
      <View style={styles.goalCard}>
        <View style={styles.goalTopRow}>
          <View style={styles.gradePill}>
            <Text style={styles.gradePillText}>
              Toán {s.grade}
              {s.schoolName ? ` · ${s.schoolName}` : ''}
            </Text>
          </View>
          <View
            style={[
              styles.phasePill,
              hub.phase === 'sprint'
                ? styles.phaseSprint
                : hub.phase === 'kttx'
                  ? styles.phaseKttx
                  : styles.phaseAhead,
            ]}
          >
            <Text
              style={[
                styles.phasePillText,
                hub.phase === 'sprint'
                  ? styles.phaseSprintText
                  : hub.phase === 'kttx'
                    ? styles.phaseKttxText
                    : styles.phaseAheadText,
              ]}
            >
              {hub.phase === 'sprint'
                ? `🔥 Nước rút · ${s.daysToExam} ngày`
                : hub.phase === 'kttx'
                  ? '⏱ Cửa sổ KTTX'
                  : '🚀 Đi trước +1 tuần'}
            </Text>
          </View>
        </View>

        <Text style={styles.headline}>{hub.aiBanner.headline}</Text>
        <Text style={styles.subline}>{hub.aiBanner.subline}</Text>

        <View style={styles.goalActions}>
          <Pressable style={styles.blueprintBtn} onPress={() => setBlueprintOpen(true)}>
            <Text style={styles.blueprintBtnText}>
              📸 Gửi cấu trúc bài thi {s.upcomingExamKind || dynamicSuggestedExam.examKind}
            </Text>
          </Pressable>
          <Pressable
            style={styles.editAnchorBtn}
            onPress={() => router.push('/(app)/onboarding?edit=1')}
          >
            <Text style={styles.editAnchorText}>Kế hoạch ôn</Text>
          </Pressable>
          <Pressable style={styles.editAnchorBtn} onPress={() => router.push('/(app)/(tabs)/ask' as never)}>
            <Text style={styles.editAnchorText}>💬 Hỏi liền AI</Text>
          </Pressable>
          {plusBadge.kind === 'upgrade' ? (
            <Pressable
              style={styles.plusMiniBtn}
              onPress={() => {
                setPlusReason(undefined);
                setPlusOpen(true);
              }}
            >
              <Text style={styles.plusMiniText}>⚡ Plus</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <MobileExamCountdown2K9Card studentGrade={hubQuery.data?.studentSummary?.grade ?? dashboard.data?.profile?.grade} defaultEmail={student?.email} defaultName={student?.name} sessionToken={token} />

      <MobileTodayTop3RadarV5
        sessionToken={token}
        onOpenCourseStudy={(cid) => router.push(`/(app)/course/study/${cid}` as any)}
      />

      <MobileStudentQrAndBackpackCardV54
        studentName={student?.name ?? undefined}
        studentEmail={student?.email ?? undefined}
      />

      <MobileStreakOfflineA4V52
        studentName={student?.name}
        studentGrade={hubQuery.data?.studentSummary?.grade ?? dashboard.data?.profile?.grade}
        weakTopicHint={hub.aiBanner?.headline}
        onlineFormulaCards={(handbookQuery.data as any)?.cards}
      />

      {/* BƯỚC 1: Khởi động 5 công thức hôm nay (90 giây) */}
      <Card>
        <View style={styles.stepHeaderRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.stepTitle}>⚡ Bước 1: Khởi động 5 công thức hôm nay (90 giây)</Text>
            <Text style={styles.stepSub}>
              {formulaDoneToday
                ? 'Em đã chốt chắc công thức trọng tâm hôm nay.'
                : 'Lật nhanh các công thức sát bài đang học và sắp quên nhất.'}
            </Text>
          </View>
          {formulaDoneToday ? (
            <View style={styles.doneBadge}>
              <Text style={styles.doneBadgeText}>✓ Đã thuộc</Text>
            </View>
          ) : null}
        </View>

        {formulaGateOpen && todayDrillCards.length > 0 ? (
          <View style={{ marginTop: 6 }}>
            <PreExamFormulaGate
              cardsOverride={todayDrillCards}
              formulaGateMode="recommended"
              sessionToken={token ?? undefined}
              mode="self-practice"
              embedded
              onComplete={handleFormulaComplete}
              onSkip={() => setFormulaGateOpen(false)}
            />
          </View>
        ) : (
          <View style={styles.step1Footer}>
            <PrimaryButton
              title={
                formulaDoneToday
                  ? 'Khảo lại 5 công thức hôm nay'
                  : '⚡ Bắt đầu khảo 5 công thức (90s)'
              }
              disabled={todayDrillCards.length === 0}
              onPress={() => setFormulaGateOpen(true)}
            />
          </View>
        )}
      </Card>

      {/* BƯỚC 2: Bài luyện trúng đích */}
      <View style={styles.sectionHeader}>
        <Text style={styles.sectionTitle}>🎯 Bước 2: Bài luyện trúng đích</Text>
      </View>

      {hub.step2PastSchoolExam ? (
        <Card>
          <View style={styles.examTagRow}>
            <View style={styles.schoolTag}>
              <Text style={styles.schoolTagText}>🏛️ Đề chính thức năm ngoái</Text>
            </View>
            {hub.step2PastSchoolExam.schoolYear ? (
              <Text style={styles.metaSmall}>{hub.step2PastSchoolExam.schoolYear}</Text>
            ) : null}
          </View>
          <Text style={styles.examTitle}>{hub.step2PastSchoolExam.title}</Text>
          <Text style={styles.metaText}>
            {[
              hub.step2PastSchoolExam.school || hub.step2PastSchoolExam.province,
              `${hub.step2PastSchoolExam.questionCount} câu`,
              hub.step2PastSchoolExam.difficultyLabel,
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <View style={styles.examBtnRow}>
            <View style={{ flex: 1 }}>
              <PrimaryButton
                title={startLibraryLinkMut.isPending ? 'Đang mở…' : 'Làm đề thật ngay'}
                loading={startLibraryLinkMut.isPending}
                onPress={() => handleStartLibraryExam(hub.step2PastSchoolExam!.libraryExamId)}
              />
            </View>
            <Pressable
              style={styles.outlineBtn}
              onPress={() => router.push(`/(app)/exam/${hub.step2PastSchoolExam!.libraryExamId}`)}
            >
              <Text style={styles.outlineBtnText}>Xem đề</Text>
            </Pressable>
          </View>
        </Card>
      ) : null}

      {hub.step2PrimaryExam ? (
        <Card>
          <View style={styles.examTagRow}>
            <View style={styles.primaryTag}>
              <Text style={styles.primaryTagText}>
                {hub.step2PrimaryExam.generatedPersonal
                  ? '🎯 Đề ôn năm nay vừa sức em'
                  : '🎯 Bài luyện trọng tâm hôm nay'}
              </Text>
            </View>
            <Text style={styles.metaSmall}>{hub.step2PrimaryExam.durationMinutes} phút</Text>
          </View>
          <Text style={styles.examTitle}>{hub.step2PrimaryExam.title}</Text>
          <Text style={styles.metaText}>{hub.step2PrimaryExam.subtitle}</Text>
          <Text style={styles.metaSmall}>
            {hub.step2PrimaryExam.questionCount} câu · {hub.step2PrimaryExam.difficultyLabel}
          </Text>
          <PrimaryButton
            title={startLibraryLinkMut.isPending ? 'Đang mở…' : 'Bắt đầu làm bài →'}
            loading={startLibraryLinkMut.isPending}
            onPress={handleStartPrimaryExam}
          />
        </Card>
      ) : null}

      {/* Nút gọn 3 phút: Gỡ nhanh 4 câu bẫy */}
      {hub.microDrill3Min.questions.length > 0 ? (
        <Card>
          <Pressable
            style={styles.microToggleRow}
            onPress={() => setMicroDrillOpen((prev) => !prev)}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.microTitle}>⚡ Chỉ có 3 phút: Gỡ nhanh 4 câu bẫy hay sai</Text>
              <Text style={styles.metaSmall}>{hub.microDrill3Min.reason}</Text>
            </View>
            <Ionicons
              name={microDrillOpen ? 'chevron-up' : 'chevron-down'}
              size={20}
              color={ACCENT}
            />
          </Pressable>

          {microDrillOpen ? (
            <View style={styles.microBody}>
              <View style={{ alignItems: 'flex-end' }}>
                <CasioHeaderButton compact />
              </View>
              {hub.microDrill3Min.questions.map((q, idx) => {
                const chosen = microAnswers[q.bankQuestionId] ?? '';
                return (
                  <View key={q.bankQuestionId} style={styles.microQCard}>
                    <Text style={styles.microQHeader}>
                      Câu {idx + 1}/4 · Mức {q.level}
                      {q.lesson ? ` · ${q.lesson}` : ''}
                    </Text>
                    <MathContent
                      sections={[{ id: `mq-${q.bankQuestionId}`, tex: q.promptTex }]}
                    />

                    {q.questionType === 'multiple_choice' && q.options.length > 0 ? (
                      <View style={styles.mcGrid}>
                        {q.options.slice(0, 4).map((opt, oi) => {
                          const letter = OPTION_LETTERS[oi] ?? String(oi + 1);
                          const active = chosen === letter;
                          return (
                            <Pressable
                              key={oi}
                              onPress={() =>
                                setMicroAnswers((prev) => ({
                                  ...prev,
                                  [q.bankQuestionId]: letter,
                                }))
                              }
                              style={[styles.mcOptionBtn, active && styles.mcOptionActive]}
                            >
                              <Text style={[styles.mcLetter, active && styles.mcLetterActive]}>
                                {letter}.
                              </Text>
                              <View style={{ flex: 1 }}>
                                <MathContent
                                  sections={[{ id: `mo-${q.bankQuestionId}-${oi}`, tex: opt }]}
                                />
                              </View>
                            </Pressable>
                          );
                        })}
                      </View>
                    ) : q.questionType === 'true_false' && q.options.length > 0 ? (
                      <View style={{ gap: 6 }}>
                        {q.options.slice(0, 4).map((st, si) => {
                          const tfVals = (chosen || '....').padEnd(4, '.').split('');
                          const cur = tfVals[si] ?? '.';
                          const setTf = (v: 'D' | 'S') => {
                            const next = [...tfVals];
                            next[si] = v;
                            setMicroAnswers((prev) => ({
                              ...prev,
                              [q.bankQuestionId]: next.join(''),
                            }));
                          };
                          return (
                            <View key={si} style={styles.tfRow}>
                              <View style={{ flex: 1 }}>
                                <MathContent
                                  sections={[
                                    {
                                      id: `tf-${q.bankQuestionId}-${si}`,
                                      tex: `${STATEMENT_LETTERS[si]}) ${st}`,
                                    },
                                  ]}
                                />
                              </View>
                              <View style={styles.tfBtnGroup}>
                                <Pressable
                                  onPress={() => setTf('D')}
                                  style={[styles.tfBtn, cur === 'D' && styles.tfBtnActive]}
                                >
                                  <Text
                                    style={[
                                      styles.tfBtnText,
                                      cur === 'D' && styles.tfBtnTextActive,
                                    ]}
                                  >
                                    Đ
                                  </Text>
                                </Pressable>
                                <Pressable
                                  onPress={() => setTf('S')}
                                  style={[styles.tfBtn, cur === 'S' && styles.tfBtnActive]}
                                >
                                  <Text
                                    style={[
                                      styles.tfBtnText,
                                      cur === 'S' && styles.tfBtnTextActive,
                                    ]}
                                  >
                                    S
                                  </Text>
                                </Pressable>
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    ) : (
                      <TextInput
                        style={styles.saInput}
                        value={chosen}
                        onChangeText={(val) =>
                          setMicroAnswers((prev) => ({ ...prev, [q.bankQuestionId]: val }))
                        }
                        placeholder="Nhập đáp số của em…"
                        placeholderTextColor="#8B9691"
                      />
                    )}

                    {microChecked ? (
                      <SolutionStepTutor
                        targetKind="bank"
                        targetId={q.bankQuestionId}
                        questionLabel={`Câu gỡ bẫy ${idx + 1}`}
                        level={q.level}
                        defaultExpanded={false}
                        onNeedPlus={(reason) => {
                          setPlusReason(reason);
                          setPlusOpen(true);
                        }}
                      />
                    ) : null}
                  </View>
                );
              })}

              <PrimaryButton
                title={microChecked ? 'Thu gọn bài gỡ 3 phút' : 'Xem hướng dẫn & Hỏi Trợ giảng'}
                onPress={() => {
                  if (microChecked) {
                    setMicroDrillOpen(false);
                    setMicroChecked(false);
                  } else {
                    setMicroChecked(true);
                  }
                }}
              />
            </View>
          ) : null}
        </Card>
      ) : null}

      <BlueprintCaptureModal
        visible={blueprintOpen}
        onClose={() => setBlueprintOpen(false)}
        defaultExamKind={
          (s.upcomingExamKind as 'GK1' | 'HK1' | 'GK2' | 'HK2') || dynamicSuggestedExam.examKind
        }
        defaultExamDate={s.upcomingExamDate || dynamicSuggestedExam.examDate}
      />

      <StudentPlusModal
        visible={plusOpen}
        reason={plusReason}
        onClose={() => setPlusOpen(false)}
      />

      {/* Modal bắt buộc nhập ngày thi 1 lần duy nhất cho kỳ hiện tại */}
      <Modal
        visible={needsExamDateModal}
        transparent
        animationType="fade"
        onRequestClose={() => {}}
      >
        <KeyboardAvoidingView
          style={styles.examModalBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.examModalCard}>
            <Text style={styles.examModalTitle}>📅 Xác nhận ngày thi kỳ sắp tới</Text>
            <Text style={styles.examModalDesc}>
              Nhập 1 lần để hệ thống tự xếp lộ trình ôn đúng hạn thi. Em có thể sửa lại bất cứ lúc nào ở mục Kế hoạch ôn.
            </Text>
            <View style={styles.examKindRow}>
              {(['GK1', 'HK1', 'GK2', 'HK2'] as const).map((k) => (
                <Chip
                  key={k}
                  label={k}
                  active={examModalKind === k}
                  onPress={() => setExamModalKind(k)}
                />
              ))}
            </View>
            <Text style={styles.examModalLabel}>Ngày thi dự kiến (YYYY-MM-DD)</Text>
            <TextInput
              style={styles.examModalInput}
              value={examModalDate}
              onChangeText={setExamModalDate}
              placeholder={dynamicSuggestedExam.examDate}
              placeholderTextColor="#8B9691"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Text style={styles.metaSmall}>{dynamicSuggestedExam.schoolNote}</Text>
            <PrimaryButton
              title={confirmExamDateMut.isPending ? 'Đang lưu…' : 'Xác nhận & Lập lộ trình'}
              loading={confirmExamDateMut.isPending}
              disabled={
                confirmExamDateMut.isPending || !/^\d{4}-\d{2}-\d{2}$/.test(examModalDate.trim())
              }
              onPress={() => confirmExamDateMut.mutate()}
            />
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  urgentBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FDBA74',
    borderRadius: 14,
    padding: 12,
  },
  urgentTitle: { fontSize: 13.5, fontWeight: '800', color: '#9A3412' },
  urgentDue: { fontSize: 12, color: '#C2410C' },
  urgentCta: {
    backgroundColor: '#EA580C',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  urgentCtaText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },

  resumeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EDF6F1',
    borderWidth: 1,
    borderColor: '#C5DDD1',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  resumeText: { flex: 1, fontSize: 13, fontWeight: '600', color: '#141917' },
  resumeLink: { fontSize: 13, fontWeight: '800', color: ACCENT },

  goalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D6E6DE',
    padding: 14,
    gap: 8,
  },
  goalTopRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  gradePill: {
    backgroundColor: '#F1F5F3',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  gradePillText: { fontSize: 12, fontWeight: '700', color: '#394740' },
  phasePill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  phaseSprint: { backgroundColor: '#FEF2F2' },
  phaseKttx: { backgroundColor: '#FEF3C7' },
  phaseAhead: { backgroundColor: '#E3EFE9' },
  phasePillText: { fontSize: 12, fontWeight: '800' },
  phaseSprintText: { color: '#B91C1C' },
  phaseKttxText: { color: '#B45309' },
  phaseAheadText: { color: ACCENT },
  headline: { fontSize: 17, fontWeight: '800', color: '#141917', lineHeight: 23 },
  subline: { fontSize: 13.5, color: '#4B5550', lineHeight: 19 },
  goalActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 2 },
  blueprintBtn: {
    backgroundColor: '#EDF6F1',
    borderWidth: 1,
    borderColor: ACCENT,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  blueprintBtnText: { fontSize: 13, fontWeight: '700', color: ACCENT },
  editAnchorBtn: { paddingHorizontal: 8, paddingVertical: 7 },
  editAnchorText: { fontSize: 13, fontWeight: '600', color: '#5B6661' },
  plusMiniBtn: {
    marginLeft: 'auto',
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  plusMiniText: { fontSize: 12, fontWeight: '800', color: '#B45309' },

  stepHeaderRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  stepTitle: { fontSize: 15, fontWeight: '800', color: '#141917' },
  stepSub: { fontSize: 13, color: '#5B6661', lineHeight: 18 },
  doneBadge: {
    backgroundColor: '#DCFCE7',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  doneBadgeText: { fontSize: 12, fontWeight: '800', color: '#15803D' },
  step1Footer: { gap: 8, marginTop: 4 },
  formulaChip: {
    backgroundColor: '#F7FAF8',
    borderWidth: 1,
    borderColor: '#E1E6E3',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  formulaChipText: { fontSize: 13, fontWeight: '600', color: '#1F2A24' },

  sectionHeader: { marginTop: 2 },
  sectionTitle: { fontSize: 16, fontWeight: '800', color: '#141917' },
  examTagRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  schoolTag: {
    backgroundColor: '#EFF6FF',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  schoolTagText: { fontSize: 12, fontWeight: '800', color: '#1D4ED8' },
  primaryTag: {
    backgroundColor: '#E3EFE9',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  primaryTagText: { fontSize: 12, fontWeight: '800', color: ACCENT },
  examTitle: { fontSize: 16, fontWeight: '800', color: '#141917', lineHeight: 22 },
  metaText: { fontSize: 13.5, color: '#4B5550', lineHeight: 19 },
  metaSmall: { fontSize: 12.5, color: '#5B6661' },
  examBtnRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  outlineBtn: {
    borderWidth: 1,
    borderColor: '#C5DDD1',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 13,
    backgroundColor: '#FFFFFF',
  },
  outlineBtnText: { fontSize: 14, fontWeight: '700', color: ACCENT },

  microToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  microTitle: { fontSize: 14.5, fontWeight: '800', color: '#141917' },
  microBody: { gap: 12, marginTop: 10 },
  microQCard: {
    backgroundColor: '#F8FAF9',
    borderWidth: 1,
    borderColor: '#E1E6E3',
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  microQHeader: { fontSize: 12.5, fontWeight: '700', color: ACCENT },
  mcGrid: { gap: 6 },
  mcOptionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6DFDA',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  mcOptionActive: { borderColor: ACCENT, backgroundColor: '#E8F3EE' },
  mcLetter: { fontSize: 14, fontWeight: '800', color: '#394740' },
  mcLetterActive: { color: ACCENT },
  tfRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E1E6E3',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  tfBtnGroup: { flexDirection: 'row', gap: 4 },
  tfBtn: {
    width: 34,
    height: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6DFDA',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  tfBtnActive: { borderColor: ACCENT, backgroundColor: ACCENT },
  tfBtnText: { fontSize: 13, fontWeight: '800', color: '#394740' },
  tfBtnTextActive: { color: '#FFFFFF' },
  saInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6DFDA',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: '#141917',
  },
  examModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 20, 0.56)',
    justifyContent: 'center',
    padding: 16,
  },
  examModalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  examModalTitle: { fontSize: 16.5, fontWeight: '800', color: '#141917' },
  examModalDesc: { fontSize: 13.5, color: '#4B5550', lineHeight: 19 },
  examKindRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  examModalLabel: { fontSize: 13, fontWeight: '700', color: '#2B3A32' },
  examModalInput: {
    backgroundColor: '#F9FBFA',
    borderWidth: 1,
    borderColor: '#CFD9D2',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    color: '#141917',
  },
});

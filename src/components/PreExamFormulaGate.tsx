import { useMutation, useQuery } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from './MobileInlineMathTitle';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import {
  getPreExamFormulaDrill,
  submitFormulaDrillAnswer,
  type ExamFormulaGateMode,
  type FormulaCardTier,
  type PreExamFormulaDrillCard,
  type SubmitFormulaDrillAnswerResponse,
} from '../lib/api';
import { CasioHeaderButton } from './CasioBottomSheet';
import { MathContent, normalizeFormulaSummaryTex, type MathSection } from './MathContent';
import { useCasioSheetInset } from '../lib/casioControl';
import { ACCENT, Card, PrimaryButton, errorMessage } from './ui';

export function formulaTierMeta(tier: FormulaCardTier): {
  label: string;
  bg: string;
  fg: string;
} {
  if (tier === 'fast_trick') {
    return { label: '⚡ Giải nhanh', bg: '#fef3c7', fg: '#b45309' };
  }
  if (tier === 'param_m') {
    return { label: '🎯 Tham số m', bg: '#ede9fe', fg: '#6d28d9' };
  }
  return { label: 'Chuẩn SGK', bg: '#e3efe9', fg: ACCENT };
}

type QueueEntry = {
  card: PreExamFormulaDrillCard;
  isRetry: boolean;
  uid: string;
};

type Props = {
  token?: string;
  cardsOverride?: PreExamFormulaDrillCard[];
  formulaGateMode?: ExamFormulaGateMode;
  sessionToken?: string;
  mode?: 'pre-exam' | 'self-practice';
  embedded?: boolean;
  startingExam?: boolean;
  onComplete: () => void;
  onSkip?: () => void;
};

export function PreExamFormulaGate({
  token,
  cardsOverride,
  formulaGateMode: propGateMode,
  sessionToken,
  mode = 'pre-exam',
  embedded = false,
  startingExam = false,
  onComplete,
  onSkip,
}: Props) {
  const drillQuery = useQuery({
    queryKey: ['preExamFormulaDrill', token ?? '', sessionToken ?? ''],
    queryFn: ({ signal }) =>
      getPreExamFormulaDrill(
        {
          token,
          sessionToken: sessionToken || undefined,
          limit: 6,
        },
        signal,
      ),
    enabled: Boolean(token) && !cardsOverride,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [initialized, setInitialized] = useState(false);
  const [initialCount, setInitialCount] = useState(0);
  const [completedUnique, setCompletedUnique] = useState<string[]>([]);
  const [requeuedSlugs, setRequeuedSlugs] = useState<string[]>([]);

  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<SubmitFormulaDrillAnswerResponse | null>(null);
  const casioInset = useCasioSheetInset();
  const cardShownAtRef = useRef<number>(Date.now());
  const autoNextTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoCompletedRef = useRef(false);

  const sourceCards = cardsOverride ?? drillQuery.data?.cards ?? null;
  const effectiveGateMode: ExamFormulaGateMode =
    propGateMode ?? drillQuery.data?.formulaGateMode ?? 'recommended';

  useEffect(() => {
    if (initialized || !sourceCards) return;
    setQueue(
      sourceCards.map((card, i) => ({
        card,
        isRetry: false,
        uid: `${card.slug}-0-${i}`,
      })),
    );
    setInitialCount(sourceCards.length);
    setInitialized(true);
    cardShownAtRef.current = Date.now();
  }, [initialized, sourceCards]);

  useEffect(() => {
    return () => {
      if (autoNextTimerRef.current) clearTimeout(autoNextTimerRef.current);
    };
  }, []);

  // Nếu link tắt khảo công thức hoặc không có thẻ phù hợp -> vào đề luôn
  useEffect(() => {
    if (mode !== 'pre-exam' || autoCompletedRef.current) return;
    if (
      drillQuery.data &&
      (drillQuery.data.formulaGateMode === 'off' || drillQuery.data.cards.length === 0)
    ) {
      autoCompletedRef.current = true;
      onComplete();
    }
  }, [drillQuery.data, mode, onComplete]);

  const currentEntry = queue[0] ?? null;

  const advanceNext = (requeueCurrent: boolean) => {
    if (autoNextTimerRef.current) {
      clearTimeout(autoNextTimerRef.current);
      autoNextTimerRef.current = null;
    }
    const doneEntry = queue[0];
    setSelectedIndex(null);
    setFeedback(null);
    cardShownAtRef.current = Date.now();
    setQueue((prev) => {
      const rest = prev.slice(1);
      if (requeueCurrent && doneEntry && !requeuedSlugs.includes(doneEntry.card.slug)) {
        setRequeuedSlugs((s) => [...s, doneEntry.card.slug]);
        return [
          ...rest,
          { card: doneEntry.card, isRetry: true, uid: `${doneEntry.card.slug}-retry` },
        ];
      }
      return rest;
    });
  };

  const submitAnswer = useMutation({
    mutationFn: (optionTex: string) => {
      if (!currentEntry) throw new Error('Không có thẻ công thức.');
      return submitFormulaDrillAnswer({
        slug: currentEntry.card.slug,
        selectedOptionTex: optionTex,
        timeSpentMs: Math.max(0, Date.now() - cardShownAtRef.current),
        sessionToken: sessionToken || undefined,
      });
    },
    onSuccess: (res) => {
      setFeedback(res);
      if (res.correct && currentEntry) {
        setCompletedUnique((prev) =>
          prev.includes(currentEntry.card.slug) ? prev : [...prev, currentEntry.card.slug],
        );
        autoNextTimerRef.current = setTimeout(() => {
          advanceNext(false);
        }, 550);
      }
    },
  });

  const handlePick = (idx: number) => {
    if (!currentEntry || submitAnswer.isPending || feedback) return;
    const optionTex = currentEntry.card.shuffledOptions[idx];
    if (!optionTex) return;
    setSelectedIndex(idx);
    submitAnswer.mutate(optionTex);
  };

  const correctIndex = useMemo(() => {
    if (!feedback || !currentEntry) return null;
    const target = feedback.correctOptionTex.trim();
    const idx = currentEntry.card.shuffledOptions.findIndex((opt) => opt.trim() === target);
    return idx >= 0 ? idx : null;
  }, [currentEntry, feedback]);

  const cardSections = useMemo<MathSection[]>(() => {
    if (!currentEntry) return [];
    return [
      {
        id: currentEntry.uid,
        badge: currentEntry.card.title,
        tex: currentEntry.card.quizPromptTex,
        options: currentEntry.card.shuffledOptions,
        selectedIndex,
        correctIndex,
      },
    ];
  }, [correctIndex, currentEntry, selectedIndex]);

  if (!cardsOverride && drillQuery.isPending) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator color={ACCENT} size="large" />
        <Text style={styles.loadingText}>Đang chọn 6 công thức sát đề…</Text>
      </View>
    );
  }

  if (!cardsOverride && drillQuery.error) {
    return (
      <View style={styles.wrap}>
        <Card>
          <Text style={styles.title}>Khởi động công thức</Text>
          <Text style={styles.errorText}>{errorMessage(drillQuery.error)}</Text>
          <PrimaryButton
            title="Bắt đầu tính giờ làm bài"
            loading={startingExam}
            onPress={onComplete}
          />
        </Card>
      </View>
    );
  }

  if (initialized && queue.length === 0) {
    return (
      <View style={styles.wrap}>
        <Card>
          <View style={styles.doneCenter}>
            <View style={styles.doneCircle}>
              <Text style={styles.doneTick}>✓</Text>
            </View>
            <Text style={styles.doneTitle}>Đã nạp xong công thức!</Text>
            <Text style={styles.doneSub}>
              {mode === 'pre-exam'
                ? `Em đã ôn gọn ${initialCount} công thức sát đề. Bấm bên dưới để bắt đầu tính giờ.`
                : `Em đã hoàn thành ${initialCount} thẻ công thức sắp quên.`}
            </Text>
          </View>
          <PrimaryButton
            title={
              mode === 'pre-exam' ? 'Bắt đầu tính giờ làm bài' : 'Xong — Quay lại sổ tay'
            }
            loading={startingExam}
            onPress={onComplete}
          />
        </Card>
      </View>
    );
  }

  if (!currentEntry) return null;

  const { card, isRetry } = currentEntry;
  const tier = formulaTierMeta(card.tier);
  const progressStep = Math.min(initialCount, completedUnique.length + 1);
  const pct = initialCount > 0 ? Math.round((completedUnique.length / initialCount) * 100) : 0;
  const showSkip =
    (mode === 'pre-exam' && effectiveGateMode === 'recommended' && Boolean(onSkip)) ||
    (mode === 'self-practice' && Boolean(onSkip));

  const innerContent = (
    <>
      <View style={styles.headRow}>
        <Text style={styles.progressText}>
          Khởi động công thức · Câu {progressStep}/{initialCount}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <CasioHeaderButton compact />
          {showSkip ? (
            <Pressable
              onPress={onSkip}
              disabled={startingExam}
              hitSlop={8}
              style={({ pressed }) => [styles.skipBtn, pressed && { opacity: 0.7 }]}
            >
              <Text style={styles.skipText}>
                {mode === 'pre-exam' ? 'Bỏ qua, vào đề ngay' : 'Đóng ✕'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={styles.badgesRow}>
        <View style={[styles.tierBadge, { backgroundColor: tier.bg }]}>
          <Text style={[styles.tierText, { color: tier.fg }]}>{tier.label}</Text>
        </View>
        {isRetry ? (
          <View style={styles.retryBadge}>
            <Text style={styles.retryText}>Hỏi lại</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.barTrack}>
        <View style={[styles.barFill, { width: `${pct}%` }]} />
      </View>

      <MathContent
        sections={cardSections}
        autoHeight
        onSelectOption={(_sectionId, optionIndex) => handlePick(optionIndex)}
      />

      {submitAnswer.isPending ? (
        <ActivityIndicator color={ACCENT} style={{ marginVertical: 4 }} />
      ) : null}

      {submitAnswer.isError ? (
        <Text style={styles.errorText}>{errorMessage(submitAnswer.error)}</Text>
      ) : null}

      {feedback && feedback.correct ? (
        <View style={styles.correctBanner}>
          <Text style={styles.correctBannerText}>✓ Chính xác!</Text>
        </View>
      ) : null}

      {feedback && !feedback.correct ? (
        <View style={styles.rescueBox}>
          <Text style={styles.rescueTitle}>Công thức chuẩn · {typeof feedback.title === 'string' ? formatInlineTexForNativeText(feedback.title) : feedback.title}</Text>
          <MathContent
            tex={
              feedback.formulaRows && feedback.formulaRows.length > 0
                ? feedback.formulaRows
                    .map((r) => {
                      const norm = normalizeFormulaSummaryTex(r.tex);
                      return r.label ? `**${r.label}**\n${norm}` : norm;
                    })
                    .join('\n\n──────────────────\n\n')
                : normalizeFormulaSummaryTex(feedback.formulaTex)
            }
            autoHeight
          />
          {feedback.tipTex ? (
            <View style={styles.tipBox}>
              <Text style={styles.tipTitle}>💡 Mẹo nhớ</Text>
              <MathContent tex={feedback.tipTex} autoHeight />
            </View>
          ) : null}
          <PrimaryButton title="Đã nhớ, tiếp tục" onPress={() => advanceNext(true)} />
        </View>
      ) : null}
    </>
  );

  if (embedded) {
    return <View style={styles.embeddedWrap}>{innerContent}</View>;
  }

  return (
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        casioInset > 0 && { paddingBottom: 24 + casioInset },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Card>{innerContent}</Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    padding: 12,
    paddingBottom: 28,
    gap: 12,
  },
  wrap: {
    padding: 12,
    gap: 12,
  },
  embeddedWrap: {
    gap: 10,
  },
  centerBox: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
    color: '#5a665e',
    fontWeight: '600',
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  progressText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#1c2420',
  },
  skipBtn: {
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  skipText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: ACCENT,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  tierBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tierText: {
    fontSize: 12.5,
    fontWeight: '800',
  },
  retryBadge: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#fee2e2',
  },
  retryText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#b91c1c',
  },
  barTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: '#e5ece8',
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: ACCENT,
  },
  correctBanner: {
    backgroundColor: '#dcfce7',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  correctBannerText: {
    color: '#15803d',
    fontWeight: '800',
    fontSize: 14.5,
  },
  rescueBox: {
    backgroundColor: '#f7faf8',
    borderWidth: 1,
    borderColor: '#cfe0d6',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  rescueTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: ACCENT,
  },
  tipBox: {
    backgroundColor: '#fef9c3',
    borderWidth: 1,
    borderColor: '#fde047',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  tipTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#713f12',
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1c2420',
  },
  errorText: {
    fontSize: 14,
    color: '#b00020',
  },
  doneCenter: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
  },
  doneCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: '#dcfce7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneTick: {
    fontSize: 26,
    fontWeight: '800',
    color: '#15803d',
  },
  doneTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1c2420',
  },
  doneSub: {
    fontSize: 14.5,
    color: '#5a665e',
    textAlign: 'center',
    lineHeight: 20,
  },
});

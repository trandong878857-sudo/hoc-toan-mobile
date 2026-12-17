import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MathContent, type MathSection } from '../../../components/MathContent';
import { PreExamFormulaGate, formulaTierMeta } from '../../../components/PreExamFormulaGate';
import {
  StudentPlusModal,
  studentPlusBadgeInfo,
  useStudentPlusStatus,
} from '../../../components/StudentPlusModal';
import { ACCENT, PrimaryButton } from '../../../components/PrimaryButton';
import { ScrollToTopButton } from '../../../components/ScrollToTopButton';
import {
  listExamLibrary,
  listFormulaHandbook,
  type ExamLibrarySummary,
  type FormulaHandbookCard,
  type PreExamFormulaDrillCard,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatTenScale, normalizeVietnamese } from '../../../lib/formatters';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

type LibrarySegment = 'exams' | 'formulas';
type FormulaChipKey = 'all' | '10' | '11' | '12' | 'fast_trick' | 'param_m';

const FORMULA_CHUNK_SIZE = 5;

const FORMULA_CHIPS: { key: FormulaChipKey; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: '10', label: 'Lớp 10' },
  { key: '11', label: 'Lớp 11' },
  { key: '12', label: 'Lớp 12' },
  { key: 'fast_trick', label: '⚡ Giải nhanh' },
  { key: 'param_m', label: '🎯 Tham số m' },
];

function formulaStatusBadge(status: FormulaHandbookCard['status']): string {
  if (status === 'mastered') return '🟢 Nhớ vững';
  if (status === 'fading') return '🟠 Sắp quên';
  return '⚪ Cần ôn';
}

function toFormulaDrillCard(card: FormulaHandbookCard): PreExamFormulaDrillCard {
  return {
    slug: card.slug,
    knowledgeCode: card.knowledgeCode,
    grade: card.grade,
    tier: card.tier,
    title: card.title,
    quizPromptTex: card.quizPromptTex,
    shuffledOptions: card.shuffledOptions,
  };
}

function buildFormulaSections(cards: FormulaHandbookCard[]): MathSection[] {
  return cards.map((card) => {
    const tier = formulaTierMeta(card.tier);
    const gradeLabel = card.grade === 'V-ACT' ? 'V-ACT' : `Lớp ${card.grade}`;
    const badge = `${tier.label} · ${gradeLabel} · ${formulaStatusBadge(card.status)}`;
    if (card.locked) {
      return {
        id: card.slug,
        badge,
        tex: `**${card.title}**\n\n🔒 Công thức nâng cao dành cho **Học Tốt Plus** — bấm nút **⚡ Nâng cấp Plus** ở đầu trang để mở khóa.`,
      };
    }
    const tipLine = card.tipTex ? `\n\n**💡 Mẹo nhớ:** ${card.tipTex}` : '';
    return {
      id: card.slug,
      badge,
      tex: `**${card.title}**\n\n${card.formulaTex}${tipLine}`,
    };
  });
}

// Tab Thư viện đề (GĐ 1): tải toàn bộ danh sách 1 lần rồi tìm/lọc cục bộ.
// Danh sách 100% native (FlatList), không WebView. Bấm vào đề mở màn hình
// chi tiết tạm; làm bài thật thuộc GĐ 2.
// Phần đầu (tìm kiếm + chip lọc + đếm đề) và thẻ đề giữ gọn để thấy
// được nhiều đề hơn trên một màn hình.
export default function LibraryScreen() {
  const { token, student } = useAuth();
  const [segment, setSegment] = useState<LibrarySegment>('exams');
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusReason, setPlusReason] = useState('');
  const plusStatus = useStudentPlusStatus(Boolean(token));
  const plusBadge = studentPlusBadgeInfo(plusStatus.data);
  const [search, setSearch] = useState('');
  const [examType, setExamType] = useState<string | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const listRef = useRef<FlatList<ExamLibrarySummary>>(null);

  const library = useQuery({
    queryKey: queryKeys.examLibrary(student?.id),
    queryFn: ({ signal }) => listExamLibrary(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.catalog,
  });

  const exams = useMemo(() => library.data?.exams ?? [], [library.data]);
  const examTypes = useMemo(
    () => library.data?.facets.examTypes ?? [],
    [library.data],
  );

  const filtered = useMemo(() => {
    const needle = normalizeVietnamese(search);
    return exams.filter((exam) => {
      if (examType && exam.examType !== examType) return false;
      if (!needle) return true;
      const haystack = normalizeVietnamese(
        [exam.title, exam.examType, exam.school, exam.lessonSummary ?? ''].join(' '),
      );
      return haystack.includes(needle);
    });
  }, [exams, examType, search]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = event.nativeEvent.contentOffset.y > 600;
    setShowScrollTop((prev) => (prev === next ? prev : next));
  };

  const loaded = !library.isPending && !library.isError;

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <View style={styles.content}>
        <View style={styles.topRow}>
          <View style={[styles.segmentBar, { flex: 1 }]} accessibilityRole="tablist">
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: segment === 'exams' }}
              onPress={() => setSegment('exams')}
              style={[styles.segmentBtn, segment === 'exams' && styles.segmentBtnActive]}
            >
              <Text style={[styles.segmentText, segment === 'exams' && styles.segmentTextActive]}>
                Đề luyện
              </Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              accessibilityState={{ selected: segment === 'formulas' }}
              onPress={() => setSegment('formulas')}
              style={[styles.segmentBtn, segment === 'formulas' && styles.segmentBtnActive]}
            >
              <Text
                style={[styles.segmentText, segment === 'formulas' && styles.segmentTextActive]}
              >
                Sổ tay công thức
              </Text>
            </Pressable>
          </View>
          {plusBadge.kind === 'plus' ? (
            <View style={styles.plusPill}>
              <Text style={styles.plusPillText}>{plusBadge.text}</Text>
            </View>
          ) : plusBadge.kind === 'upgrade' ? (
            <Pressable
              onPress={() => {
                setPlusReason('');
                setPlusOpen(true);
              }}
              style={styles.plusUpgradeBtn}
            >
              <Text style={styles.plusUpgradeText}>{plusBadge.text}</Text>
            </Pressable>
          ) : null}
        </View>

        {segment === 'formulas' ? (
          <FormulaHandbookSegment
            sessionToken={token ?? undefined}
            studentId={student?.id}
            onOpenPlus={(msg) => {
              setPlusReason(msg);
              setPlusOpen(true);
            }}
          />
        ) : (
          <>
            <TextInput
              style={styles.search}
              placeholder="Tìm đề…"
              placeholderTextColor="#999"
              autoCapitalize="none"
              autoCorrect={false}
              value={search}
              onChangeText={setSearch}
            />

            {examTypes.length > 0 || loaded ? (
              <View style={styles.filterRow}>
                {examTypes.length > 0 ? (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    style={styles.chipsScroll}
                    contentContainerStyle={styles.chips}
                  >
                    <FilterChip
                      label="Tất cả"
                      active={examType === null}
                      onPress={() => setExamType(null)}
                    />
                    {examTypes.map((type) => (
                      <FilterChip
                        key={type}
                        label={type}
                        active={examType === type}
                        onPress={() => setExamType(examType === type ? null : type)}
                      />
                    ))}
                  </ScrollView>
                ) : (
                  <View style={styles.chipsScroll} />
                )}
                {loaded ? <Text style={styles.count}>{filtered.length} đề</Text> : null}
              </View>
            ) : null}

            {library.isPending ? (
              <ActivityIndicator color={ACCENT} size="large" style={styles.spinner} />
            ) : library.isError ? (
              <View style={styles.block}>
                <Text style={styles.errorText}>
                  Chưa tải được thư viện đề. Kiểm tra mạng rồi thử lại nhé.
                </Text>
                <PrimaryButton title="Thử lại" onPress={() => void library.refetch()} />
              </View>
            ) : (
              <FlatList
                ref={listRef}
                onScroll={onScroll}
                scrollEventThrottle={16}
                refreshControl={
                  <RefreshControl
                    refreshing={library.isRefetching}
                    onRefresh={() => void library.refetch()}
                    colors={[ACCENT]}
                    tintColor={ACCENT}
                  />
                }
                data={filtered}
                keyExtractor={(exam) => String(exam.id)}
                contentContainerStyle={styles.list}
                ListHeaderComponent={
                  !search && !examType && (library.data?.dailyRecommendations?.length ?? 0) > 0 ? (
                    <View style={styles.recommendWrap}>
                      <Text style={styles.recommendTitle}>Gợi ý hôm nay</Text>
                      {library.data!.dailyRecommendations!.map((card) => (
                        <Pressable
                          key={`${card.slot}-${card.examId}`}
                          accessibilityRole="button"
                          onPress={() => router.push(`/(app)/exam/${card.examId}`)}
                          style={({ pressed }) => [
                            styles.recommendCard,
                            pressed && styles.cardPressed,
                          ]}
                        >
                          <Text style={styles.recommendSlot}>{card.title}</Text>
                          <Text style={styles.cardTitle} numberOfLines={2}>
                            {card.examTitle}
                          </Text>
                          <Text style={styles.cardMeta} numberOfLines={2}>
                            {[
                              card.reason,
                              `${card.questionCount} câu`,
                              card.difficultyLabel,
                              card.lengthLabel,
                              card.statusLabel,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </Text>
                        </Pressable>
                      ))}
                    </View>
                  ) : undefined
                }
                initialNumToRender={15}
                windowSize={7}
                ListEmptyComponent={
                  <Text style={styles.empty}>Không tìm thấy đề nào khớp.</Text>
                }
                renderItem={({ item }) => <ExamCard exam={item} />}
              />
            )}

            <ScrollToTopButton
              visible={showScrollTop}
              onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
            />
          </>
        )}
      </View>
      <StudentPlusModal
        visible={plusOpen}
        reason={plusReason}
        onClose={() => setPlusOpen(false)}
      />
    </SafeAreaView>
  );
}

function FormulaHandbookSegment({
  sessionToken,
  studentId,
  onOpenPlus,
}: {
  sessionToken?: string;
  studentId?: number;
  onOpenPlus: (msg: string) => void;
}) {
  const queryClient = useQueryClient();
  const [chip, setChip] = useState<FormulaChipKey>('all');
  const [search, setSearch] = useState('');
  const [practiceCards, setPracticeCards] = useState<PreExamFormulaDrillCard[] | null>(null);
  const [showTop, setShowTop] = useState(false);
  const chunkListRef = useRef<FlatList<{ key: string; sections: MathSection[] }>>(null);

  const handbook = useQuery({
    queryKey: ['formulaHandbook', studentId ?? 'guest', sessionToken ?? ''],
    queryFn: ({ signal }) => listFormulaHandbook({ sessionToken }, signal),
    enabled: Boolean(sessionToken),
    retry: false,
  });

  const allCards = useMemo(() => handbook.data?.cards ?? [], [handbook.data]);

  const counts = useMemo(() => {
    let mastered = 0;
    let fading = 0;
    let review = 0;
    for (const c of allCards) {
      if (c.status === 'mastered') mastered++;
      else if (c.status === 'fading') fading++;
      else review++;
    }
    return { mastered, fading, review };
  }, [allCards]);

  const filtered = useMemo(() => {
    const needle = normalizeVietnamese(search);
    return allCards.filter((card) => {
      if (chip === '10' || chip === '11' || chip === '12') {
        if (card.grade !== chip) return false;
      } else if (chip === 'fast_trick') {
        if (card.tier !== 'fast_trick') return false;
      } else if (chip === 'param_m') {
        if (card.tier !== 'param_m' && card.grade !== 'V-ACT') return false;
      }
      if (!needle) return true;
      const hay = normalizeVietnamese(
        [card.title, card.knowledgeCode, card.formulaTex, card.tipTex, `lop ${card.grade}`].join(
          ' ',
        ),
      );
      return hay.includes(needle);
    });
  }, [allCards, chip, search]);

  const chunks = useMemo(() => {
    const sections = buildFormulaSections(filtered);
    const out: { key: string; sections: MathSection[] }[] = [];
    for (let i = 0; i < sections.length; i += FORMULA_CHUNK_SIZE) {
      const slice = sections.slice(i, i + FORMULA_CHUNK_SIZE);
      out.push({
        key: slice.map((s) => s.id).join('|'),
        sections: slice,
      });
    }
    return out;
  }, [filtered]);

  const startQuickDrill = () => {
    const unlockedFiltered = filtered.filter((c) => !c.locked);
    const pool = unlockedFiltered.length > 0 ? unlockedFiltered : allCards.filter((c) => !c.locked);
    if (pool.length === 0) {
      onOpenPlus('Các công thức Giải nhanh 9+ & Tham số m nằm trong gói Học Tốt Plus.');
      return;
    }
    const sorted = [...pool].sort((a, b) => {
      const rank = (s: FormulaHandbookCard['status']) =>
        s === 'fading' ? 0 : s === 'need_review' ? 1 : 2;
      const diff = rank(a.status) - rank(b.status);
      if (diff !== 0) return diff;
      return a.pEffective - b.pEffective;
    });
    setPracticeCards(sorted.slice(0, 6).map(toFormulaDrillCard));
  };

  const closePractice = () => {
    setPracticeCards(null);
    void queryClient.invalidateQueries({ queryKey: ['formulaHandbook'] });
  };

  if (practiceCards) {
    return (
      <View style={styles.flex}>
        <PreExamFormulaGate
          mode="self-practice"
          cardsOverride={practiceCards}
          sessionToken={sessionToken}
          onComplete={closePractice}
          onSkip={closePractice}
        />
      </View>
    );
  }

  const onChunkScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = event.nativeEvent.contentOffset.y > 600;
    setShowTop((prev) => (prev === next ? prev : next));
  };

  return (
    <View style={styles.flex}>
      <View style={styles.formulaTop}>
        <PrimaryButton
          title="⚡ Khảo nhanh 6 công thức sắp quên"
          disabled={allCards.length === 0}
          onPress={startQuickDrill}
        />

        {allCards.length > 0 ? (
          <Text style={styles.formulaStats}>
            🟢 Nhớ vững: {counts.mastered} · 🟠 Sắp quên: {counts.fading} · ⚪ Cần ôn:{' '}
            {counts.review}
          </Text>
        ) : null}

        <TextInput
          style={styles.search}
          placeholder="Tìm công thức, chương, mẹo nhớ…"
          placeholderTextColor="#999"
          autoCapitalize="none"
          autoCorrect={false}
          value={search}
          onChangeText={setSearch}
        />

        <View style={styles.filterRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipsScroll}
            contentContainerStyle={styles.chips}
          >
            {FORMULA_CHIPS.map((item) => (
              <FilterChip
                key={item.key}
                label={item.label}
                active={chip === item.key}
                onPress={() => setChip(item.key)}
              />
            ))}
          </ScrollView>
          {!handbook.isPending && !handbook.isError ? (
            <Text style={styles.count}>{filtered.length} thẻ</Text>
          ) : null}
        </View>
      </View>

      {handbook.isPending ? (
        <ActivityIndicator color={ACCENT} size="large" style={styles.spinner} />
      ) : handbook.isError ? (
        <View style={styles.block}>
          <Text style={styles.errorText}>
            Chưa tải được sổ tay công thức. Kiểm tra mạng rồi thử lại nhé.
          </Text>
          <PrimaryButton title="Thử lại" onPress={() => void handbook.refetch()} />
        </View>
      ) : (
        <FlatList
          ref={chunkListRef}
          onScroll={onChunkScroll}
          scrollEventThrottle={16}
          refreshControl={
            <RefreshControl
              refreshing={handbook.isRefetching}
              onRefresh={() => void handbook.refetch()}
              colors={[ACCENT]}
              tintColor={ACCENT}
            />
          }
          data={chunks}
          keyExtractor={(item) => item.key}
          contentContainerStyle={styles.list}
          initialNumToRender={3}
          windowSize={5}
          ListEmptyComponent={
            <Text style={styles.empty}>Không tìm thấy công thức nào khớp.</Text>
          }
          renderItem={({ item }) => (
            <View style={styles.formulaChunkCard}>
              <MathContent sections={item.sections} autoHeight />
            </View>
          )}
        />
      )}

      <ScrollToTopButton
        visible={showTop}
        onPress={() => chunkListRef.current?.scrollToOffset({ offset: 0, animated: true })}
      />
    </View>
  );
}

function FilterChip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, active && styles.chipActive]}
    >
      <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>
    </Pressable>
  );
}

function ExamCard({ exam }: { exam: ExamLibrarySummary }) {
  // Gộp meta + bài học thành đúng 1 dòng, dài thì cắt ellipsis.
  const meta = [
    exam.examType,
    exam.grade ? (['10', '11', '12'].includes(exam.grade) ? `Lớp ${exam.grade}` : exam.grade) : null,
    `${exam.questionCount} câu`,
    exam.difficultyLabel && exam.lengthLabel
      ? `${exam.difficultyLabel} · ${exam.lengthLabel}`
      : null,
    exam.statusLabel,
    exam.group === 'outline' && exam.outlineProgress
      ? `Đề cương ${exam.outlineProgress.completedCount}/${exam.outlineProgress.totalCount}`
      : null,
    exam.attemptCount > 0 ? `Đã làm ${exam.attemptCount} lần` : null,
    exam.lessonSummary,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/(app)/exam/${exam.id}`)}
      style={({ pressed }) => [styles.card, pressed && styles.cardPressed]}
    >
      <View style={styles.cardMain}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {exam.title}
        </Text>
        <Text style={styles.cardMeta} numberOfLines={1}>
          {meta}
        </Text>
      </View>
      {exam.bestScore !== null ? (
        <View style={styles.scoreBadge}>
          <Text style={styles.scoreValue}>{formatTenScale(exam.bestScore)}</Text>
          <Text style={styles.scoreLabel} numberOfLines={1}>
            điểm cao nhất
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F4F5F3' },
  // Màn hình rộng (tablet ngang): giới hạn chiều rộng nội dung, căn giữa.
  // Nút lên đầu trang nằm trong khung này nên không bị kéo ra mép màn rộng.
  content: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', padding: 12, gap: 8 },
  search: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
  },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chipsScroll: { flex: 1 },
  chips: { gap: 6, paddingVertical: 1, paddingRight: 2 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
  },
  chipActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  chipText: { fontSize: 13, color: '#444' },
  chipTextActive: { color: '#fff', fontWeight: '700' },
  count: { fontSize: 13, color: '#666' },
  spinner: { marginTop: 40 },
  block: { gap: 12, marginTop: 16 },
  errorText: { fontSize: 15, color: '#b00020' },
  list: { gap: 8, paddingBottom: 24 },
  recommendWrap: { gap: 8, marginBottom: 4 },
  recommendTitle: { fontSize: 17, fontWeight: '800', color: '#1c2420' },
  recommendCard: {
    backgroundColor: '#EEF2EF',
    borderWidth: 1,
    borderColor: '#cfe0d6',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    gap: 2,
  },
  recommendSlot: { fontSize: 12.5, fontWeight: '800', color: ACCENT },
  empty: { fontSize: 15, color: '#666', textAlign: 'center', marginTop: 32 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  cardPressed: { opacity: 0.85 },
  cardMain: { flex: 1, gap: 2 },
  cardTitle: { fontSize: 15, fontWeight: '700', color: '#1a1a1a', lineHeight: 20 },
  cardMeta: { fontSize: 12.5, color: '#666' },
  scoreBadge: {
    alignItems: 'center',
    minWidth: 56,
    backgroundColor: '#e3efe9',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  scoreValue: { fontSize: 17, fontWeight: '800', color: ACCENT, lineHeight: 20 },
  scoreLabel: { fontSize: 10, color: '#666' },
  flex: { flex: 1, gap: 8 },
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  plusPill: {
    backgroundColor: '#fef3c7',
    borderWidth: 1,
    borderColor: '#fcd34d',
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: 999,
  },
  plusPillText: { fontSize: 12, fontWeight: '800', color: '#b45309' },
  plusUpgradeBtn: {
    backgroundColor: '#e3efe9',
    borderWidth: 1,
    borderColor: ACCENT,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 999,
  },
  plusUpgradeText: { fontSize: 12, fontWeight: '800', color: ACCENT },
  segmentBar: {
    flexDirection: 'row',
    backgroundColor: '#e4ebe7',
    borderRadius: 11,
    padding: 3,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
  },
  segmentBtnActive: {
    backgroundColor: '#fff',
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentText: { fontSize: 14, fontWeight: '700', color: '#55635a' },
  segmentTextActive: { color: ACCENT, fontWeight: '800' },
  formulaTop: { gap: 8 },
  formulaStats: { fontSize: 12.5, fontWeight: '600', color: '#4d5b52', textAlign: 'center' },
  formulaChunkCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: '#e2e8e4',
  },
});

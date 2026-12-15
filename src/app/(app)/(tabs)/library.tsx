import { useQuery } from '@tanstack/react-query';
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
import { ACCENT, PrimaryButton } from '../../../components/PrimaryButton';
import { ScrollToTopButton } from '../../../components/ScrollToTopButton';
import { listExamLibrary, type ExamLibrarySummary } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatTenScale, normalizeVietnamese } from '../../../lib/formatters';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

// Tab Thư viện đề (GĐ 1): tải toàn bộ danh sách 1 lần rồi tìm/lọc cục bộ.
// Danh sách 100% native (FlatList), không WebView. Bấm vào đề mở màn hình
// chi tiết tạm; làm bài thật thuộc GĐ 2.
// Phần đầu (tìm kiếm + chip lọc + đếm đề) và thẻ đề giữ gọn để thấy
// được nhiều đề hơn trên một màn hình.
export default function LibraryScreen() {
  const { token, student } = useAuth();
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
                      style={({ pressed }) => [styles.recommendCard, pressed && styles.cardPressed]}
                    >
                      <Text style={styles.recommendSlot}>{card.title}</Text>
                      <Text style={styles.cardTitle} numberOfLines={2}>{card.examTitle}</Text>
                      <Text style={styles.cardMeta} numberOfLines={2}>
                        {[card.reason, `${card.questionCount} câu`, card.difficultyLabel, card.lengthLabel, card.statusLabel]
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
      </View>
    </SafeAreaView>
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
});

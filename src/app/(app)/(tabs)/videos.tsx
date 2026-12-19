import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CasioTwinVideoCard } from '../../../components/CasioSkillComponents';
import { ScrollToTopButton } from '../../../components/ScrollToTopButton';
import { VideoPlayer } from '../../../components/VideoPlayer';
import { ACCENT, Card, Chip, EmptyState, ErrorState, LoadingState, errorMessage } from '../../../components/ui';
import { getMyVideoMarks, listSolutionVideos, type SolutionVideo } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { useCasioSheetInset } from '../../../lib/casioControl';
import { normalizeVietnamese } from '../../../lib/formatters';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

const VIDEO_KIND_LABELS: Record<SolutionVideo['kind'], string> = {
  solution: 'Chữa bài',
  lesson: 'Bài giảng',
  exam_prep: 'Ôn thi',
  vact: 'V-ACT',
};

type VideoTab = 'all' | 'casio' | 'solution' | 'lesson';

export default function VideosScreen() {
  const { token, student } = useAuth();
  const casioInset = useCasioSheetInset();
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState<VideoTab>('all');
  const [playingLessonId, setPlayingLessonId] = useState<number | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const scrollRef = useRef<ScrollViewInstance | null>(null);

  const videos = useQuery({
    queryKey: queryKeys.solutionVideos(),
    queryFn: ({ signal }) => listSolutionVideos(signal),
    ...QUERY_PRESETS.signedMedia,
  });
  const marks = useQuery({
    queryKey: queryKeys.videoMarks(student?.id),
    queryFn: ({ signal }) => getMyVideoMarks(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const savedIds = useMemo(
    () => new Set((marks.data?.marks ?? []).filter((m) => m.saved).map((m) => m.videoId)),
    [marks.data],
  );

  const solList = videos.data?.videos ?? [];
  const casioList = videos.data?.casioVideos ?? [];
  const courseLessonList = videos.data?.courseLessonVideos ?? [];
  const casioClipCount =
    videos.data?.casioClipCount ??
    casioList.reduce((sum, item) => sum + (item.video580Url ? 1 : 0) + (item.video880Url ? 1 : 0), 0);
  const totalVideoCount =
    videos.data?.totalVideoCount ?? solList.length + courseLessonList.length + casioClipCount;
  const solutionCount = solList.filter((v) => v.kind === 'solution').length;
  const lessonCount = solList.filter((v) => v.kind !== 'solution').length + courseLessonList.length;

  const needle = normalizeVietnamese(search);

  const filteredCasio = useMemo(() => {
    if (tab !== 'all' && tab !== 'casio') return [];
    if (!needle) return casioList;
    return casioList.filter((item) =>
      normalizeVietnamese(`${item.title} ${item.topic} ${item.badge} ${item.code}`).includes(needle),
    );
  }, [casioList, needle, tab]);

  const filteredCourseLessons = useMemo(() => {
    if (tab !== 'all' && tab !== 'lesson') return [];
    if (!needle) return courseLessonList;
    return courseLessonList.filter((item) =>
      normalizeVietnamese(`${item.title} ${item.courseTitle} ${item.grade}`).includes(needle),
    );
  }, [courseLessonList, needle, tab]);

  const filteredSol = useMemo(() => {
    if (tab === 'casio') return [];
    return solList.filter((video) => {
      if (tab === 'solution' && video.kind !== 'solution') return false;
      if (tab === 'lesson' && video.kind === 'solution') return false;
      if (!needle) return true;
      return normalizeVietnamese(`${video.title} ${video.track} ${video.lessonTitle ?? ''}`).includes(needle);
    });
  }, [solList, needle, tab]);

  const hasVisible =
    filteredCasio.length > 0 || filteredCourseLessons.length > 0 || filteredSol.length > 0;

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = event.nativeEvent.contentOffset.y > 500;
    setShowScrollTop((prev) => (prev === next ? prev : next));
  };

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <View style={styles.content}>
        <TextInput
          style={styles.search}
          placeholder="Tìm video Casio, bài giảng, bài giải…"
          placeholderTextColor="#9aa39c"
          autoCapitalize="none"
          autoCorrect={false}
          value={search}
          onChangeText={setSearch}
        />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.chipsScroll}
          contentContainerStyle={styles.chips}
        >
          <Chip label={`Tất cả (${totalVideoCount})`} active={tab === 'all'} onPress={() => setTab('all')} />
          <Chip
            label={`🧮 Casio 580 & 880 (${casioClipCount})`}
            active={tab === 'casio'}
            onPress={() => setTab('casio')}
          />
          <Chip
            label={`📝 Bài giải (${solutionCount})`}
            active={tab === 'solution'}
            onPress={() => setTab('solution')}
          />
          <Chip
            label={`📘 Bài học (${lessonCount})`}
            active={tab === 'lesson'}
            onPress={() => setTab('lesson')}
          />
        </ScrollView>

        {videos.isPending ? (
          <LoadingState />
        ) : videos.isError ? (
          <ErrorState message={errorMessage(videos.error)} onRetry={() => void videos.refetch()} />
        ) : (
          <ScrollView
            ref={scrollRef}
            onScroll={onScroll}
            scrollEventThrottle={16}
            refreshControl={
              <RefreshControl
                refreshing={videos.isRefetching || marks.isRefetching}
                onRefresh={() => {
                  void videos.refetch();
                  void marks.refetch();
                }}
                colors={[ACCENT]}
                tintColor={ACCENT}
              />
            }
            contentContainerStyle={[styles.list, { paddingBottom: 24 + casioInset }]}
          >
            {!hasVisible ? (
              <EmptyState message="Không tìm thấy video nào khớp bộ lọc." />
            ) : (
              <>
                {filteredCasio.length > 0 ? (
                  <View style={{ gap: 10 }}>
                    <Text style={styles.sectionHeader}>
                      🧮 Chuyên đề bấm máy Casio ({filteredCasio.length} cặp 580 &amp; 880)
                    </Text>
                    {filteredCasio.map((item) => (
                      <CasioTwinVideoCard key={item.code} item={item} />
                    ))}
                  </View>
                ) : null}

                {filteredCourseLessons.length > 0 ? (
                  <View style={{ gap: 10 }}>
                    <Text style={styles.sectionHeader}>
                      📘 Video bài giảng trong Khóa học ({filteredCourseLessons.length})
                    </Text>
                    {filteredCourseLessons.map((lv) => {
                      const isPlaying = playingLessonId === lv.id;
                      return (
                        <Card key={`course-lv-${lv.id}`}>
                          <Text style={styles.title}>{lv.title}</Text>
                          <Text style={styles.meta}>
                            {lv.grade} · {lv.courseTitle}
                          </Text>
                          {lv.summary ? <Text style={styles.meta}>{lv.summary}</Text> : null}
                          {isPlaying ? <VideoPlayer url={lv.url} /> : null}
                          <Pressable
                            accessibilityRole="button"
                            onPress={() => setPlayingLessonId(isPlaying ? null : lv.id)}
                            style={styles.playPill}
                          >
                            <Text style={styles.playPillText}>
                              {isPlaying ? 'Ẩn video' : '▶ Xem video bài giảng'}
                            </Text>
                          </Pressable>
                        </Card>
                      );
                    })}
                  </View>
                ) : null}

                {filteredSol.length > 0 ? (
                  <View style={{ gap: 10 }}>
                    <Text style={styles.sectionHeader}>
                      📝 Video bài giải &amp; ôn thi ({filteredSol.length})
                    </Text>
                    {filteredSol.map((item) => (
                      <Card key={item.id} onPress={() => router.push(`/(app)/video/${item.id}`)}>
                        <View style={styles.titleRow}>
                          <Text style={styles.title}>{item.title}</Text>
                          {savedIds.has(item.id) ? <Text style={styles.badge}>Đã lưu</Text> : null}
                        </View>
                        <Text style={styles.meta}>
                          {[VIDEO_KIND_LABELS[item.kind], item.track, `${item.likeCount} lượt thích`]
                            .filter(Boolean)
                            .join(' · ')}
                        </Text>
                      </Card>
                    ))}
                  </View>
                ) : null}
              </>
            )}
          </ScrollView>
        )}

        <ScrollToTopButton
          visible={showScrollTop}
          onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F4F5F3' },
  content: { flex: 1, width: '100%', maxWidth: 640, alignSelf: 'center', padding: 16, gap: 12 },
  search: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
    color: '#1c2420',
  },
  chipsScroll: { flexGrow: 0, flexShrink: 0 },
  chips: { gap: 8, paddingRight: 4 },
  list: { gap: 14 },
  sectionHeader: { fontSize: 14, fontWeight: '800', color: '#0B6B4F', marginTop: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: '#1c2420' },
  badge: {
    backgroundColor: '#e3efe9',
    color: '#0B6B4F',
    fontWeight: '700',
    fontSize: 12,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  meta: { fontSize: 14, color: '#5a665e' },
  playPill: {
    alignSelf: 'flex-start',
    marginTop: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#e3efe9',
  },
  playPillText: { fontSize: 13, fontWeight: '800', color: '#0B6B4F' },
});

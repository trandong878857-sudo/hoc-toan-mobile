import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  FlatList,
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
import { ACCENT, Card, Chip, EmptyState, ErrorState, LoadingState, errorMessage } from '../../../components/ui';
import { ScrollToTopButton } from '../../../components/ScrollToTopButton';
import { getMyVideoMarks, listSolutionVideos, type SolutionVideo } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { normalizeVietnamese } from '../../../lib/formatters';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

const VIDEO_KIND_LABELS: Record<SolutionVideo['kind'], string> = {
  solution: 'Chữa bài',
  lesson: 'Bài giảng',
  exam_prep: 'Ôn thi',
  vact: 'V-ACT',
};

// Tab Kho video: tải danh sách 1 lần rồi tìm/lọc cục bộ (FlatList native).
export default function VideosScreen() {
  const { token, student } = useAuth();
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState<SolutionVideo['kind'] | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const listRef = useRef<FlatList<SolutionVideo>>(null);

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

  const filtered = useMemo(() => {
    const needle = normalizeVietnamese(search);
    return (videos.data?.videos ?? []).filter((video) => {
      if (kind && video.kind !== kind) return false;
      if (!needle) return true;
      return normalizeVietnamese(`${video.title} ${video.track} ${video.lessonTitle ?? ''}`).includes(needle);
    });
  }, [videos.data, kind, search]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = event.nativeEvent.contentOffset.y > 600;
    setShowScrollTop((prev) => (prev === next ? prev : next));
  };

  return (
    <SafeAreaView style={styles.safe} edges={[]}>
      <View style={styles.content}>
        <TextInput
          style={styles.search}
          placeholder="Tìm video…"
          placeholderTextColor="#9aa39c"
          autoCapitalize="none"
          autoCorrect={false}
          value={search}
          onChangeText={setSearch}
        />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll} contentContainerStyle={styles.chips}>
          <Chip label="Tất cả" active={kind === null} onPress={() => setKind(null)} />
          {(Object.keys(VIDEO_KIND_LABELS) as SolutionVideo['kind'][]).map((value) => (
            <Chip
              key={value}
              label={VIDEO_KIND_LABELS[value]}
              active={kind === value}
              onPress={() => setKind(kind === value ? null : value)}
            />
          ))}
        </ScrollView>

        {videos.isPending ? (
          <LoadingState />
        ) : videos.isError ? (
          <ErrorState message={errorMessage(videos.error)} onRetry={() => void videos.refetch()} />
        ) : (
          <FlatList
            ref={listRef}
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
            data={filtered}
            keyExtractor={(video) => String(video.id)}
            contentContainerStyle={styles.list}
            initialNumToRender={15}
            windowSize={7}
            ListEmptyComponent={<EmptyState message="Không tìm thấy video nào khớp." />}
            renderItem={({ item }) => (
              <Card onPress={() => router.push(`/(app)/video/${item.id}`)}>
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
            )}
          />
        )}

        {/* Nút nổi trong khung nội dung 640px: bám mép phải nội dung
            trên tablet ngang, không bị kéo rộng theo màn hình. */}
        <ScrollToTopButton
          visible={showScrollTop}
          onPress={() => listRef.current?.scrollToOffset({ offset: 0, animated: true })}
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
  list: { gap: 12, paddingBottom: 16 },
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
});

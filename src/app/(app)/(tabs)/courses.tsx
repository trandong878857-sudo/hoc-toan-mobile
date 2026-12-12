import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type ScrollViewInstance,
  type NativeSyntheticEvent,
} from 'react-native';
import { Card, EmptyState, ErrorState, LoadingState, Screen, errorMessage } from '../../../components/ui';
import { ScrollToTopButton } from '../../../components/ScrollToTopButton';
import { getWorkspace, listMyClasses, listMyEnrollments } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { normalizeVietnamese } from '../../../lib/formatters';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

// Tab Khóa học: danh mục khóa đã xuất bản + trạng thái mở khóa / vào lớp.
// Không hiển thị giá hay nút mua trên bản native (Apple 3.1.1).
export default function CoursesScreen() {
  const { token, student } = useAuth();
  const [search, setSearch] = useState('');
  const [showScrollTop, setShowScrollTop] = useState(false);
  const scrollRef = useRef<ScrollViewInstance | null>(null);

  const workspace = useQuery({
    queryKey: queryKeys.workspace(),
    queryFn: ({ signal }) => getWorkspace(signal),
    ...QUERY_PRESETS.catalog,
  });
  const enrollments = useQuery({
    queryKey: queryKeys.enrollments(student?.id),
    queryFn: ({ signal }) => listMyEnrollments(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });
  const myClasses = useQuery({
    queryKey: queryKeys.myClasses(student?.id),
    queryFn: ({ signal }) => listMyClasses(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const enrolledIds = useMemo(
    () => new Set(enrollments.data?.courseIds ?? []),
    [enrollments.data],
  );
  const classStatus = useMemo(() => {
    const map = new Map<number, 'pending' | 'approved'>();
    for (const item of myClasses.data?.classes ?? []) map.set(item.courseId, item.status);
    return map;
  }, [myClasses.data]);

  const courses = useMemo(() => {
    const needle = normalizeVietnamese(search);
    return (workspace.data?.courses ?? [])
      .filter((course) => course.status === 'published')
      .filter((course) => {
        if (!needle) return true;
        return normalizeVietnamese(`${course.title} ${course.teacherName} ${course.grade}`).includes(needle);
      });
  }, [workspace.data, search]);

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = event.nativeEvent.contentOffset.y > 600;
    setShowScrollTop((prev) => (prev === next ? prev : next));
  };

  return (
    <View style={styles.root}>
      <Screen
        tab
        scrollRef={scrollRef}
        onScroll={onScroll}
        refreshing={workspace.isRefetching || enrollments.isRefetching || myClasses.isRefetching}
        onRefresh={() => {
          void workspace.refetch();
          void enrollments.refetch();
          void myClasses.refetch();
        }}
      >
        <TextInput
          style={styles.search}
          placeholder="Tìm khóa học…"
          placeholderTextColor="#9aa39c"
          autoCapitalize="none"
          autoCorrect={false}
          value={search}
          onChangeText={setSearch}
        />
        {workspace.isPending ? (
          <LoadingState />
        ) : workspace.isError ? (
          <ErrorState message={errorMessage(workspace.error)} onRetry={() => void workspace.refetch()} />
        ) : courses.length === 0 ? (
          <EmptyState message={search ? 'Không tìm thấy khóa học nào khớp.' : 'Chưa có khóa học nào.'} />
        ) : (
          courses.map((course) => {
            const badge = enrolledIds.has(course.id)
              ? 'Đã mở'
              : classStatus.get(course.id) === 'approved'
                ? 'Đã vào lớp'
                : classStatus.get(course.id) === 'pending'
                  ? 'Chờ duyệt'
                  : null;
            return (
              <Card key={course.id} onPress={() => router.push(`/(app)/course/${course.id}`)}>
                <View style={styles.titleRow}>
                  <Text style={styles.title}>{course.title}</Text>
                  {badge ? <Text style={styles.badge}>{badge}</Text> : null}
                </View>
                <Text style={styles.meta}>
                  {[course.grade ? `Lớp ${course.grade}` : '', `${course.lessonCount} bài`, course.teacherName]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </Card>
            );
          })
        )}
      </Screen>

      {/* Nút nổi nằm NGOÀI vùng cuộn của Screen; lớp phủ giới hạn 640px
          căn giữa để nút bám mép nội dung trên tablet ngang, không kéo rộng.
          box-none: chỉ nút nhận chạm, phần còn lại xuyên qua xuống danh sách. */}
      <View pointerEvents="box-none" style={styles.scrollTopOverlay}>
        <View pointerEvents="box-none" style={styles.scrollTopInner}>
          <ScrollToTopButton
            visible={showScrollTop}
            onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scrollTopOverlay: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  scrollTopInner: { flex: 1, width: '100%', maxWidth: 640 },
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

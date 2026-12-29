import { MobileCourseCommercialPanel } from '../../../components/MobileCourseCommercialPanel';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { ScrollToTopButton } from '../../../components/ScrollToTopButton';
import {
  ACCENT,
  Card,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../../components/ui';
import { getCourse, redeemActivationCode } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import {
  formatGradeLabel,
  formatRatio,
  sanitizeNativeCourseDescription,
} from '../../../lib/formatters';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';
import { getCourseCommercialDetailMobile } from '../../../lib/todaySyncApi';

// Ngưỡng coi là "đã luyện đạt tốt" cho nút trên cây học tập.
const DONE_RATIO = 0.8;

// Chi tiết khóa học:
// - Với course_2tier: Phòng học 4 bước + cây học tập dọc ngay dưới tiêu đề.
// - Với tripwire_pack / exam_pack: ẩn cây 2 bài mồi cũ và nút Phòng học 4 bước giả,
//   đưa MobileCourseCommercialPanel (Phương án A: thanh Vé 7 ngày thuần học tập + examSlots
//   hoặc nút Phòng học 4 bước trỏ đúng linkedCourseId khi chọn SGK) lên ngay dưới tiêu đề.
// - Luôn ẩn giá tiền / VietQR / Ví nâng cấp trên bản Mobile Native (Apple 3.1.1).
export default function CourseDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const courseId = Number(id);
  const { token, student } = useAuth();
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [redeemError, setRedeemError] = useState<string | null>(null);
  const [redeemDone, setRedeemDone] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const scrollRef = useRef<ScrollViewInstance | null>(null);

  const course = useQuery({
    queryKey: queryKeys.course(student?.id, courseId),
    queryFn: ({ signal }) => getCourse(courseId, token as string, signal),
    enabled: Boolean(token) && Number.isFinite(courseId),
    ...QUERY_PRESETS.signedMedia,
  });

  const commercialDetail = useQuery({
    queryKey: ['mobile-course-commercial-detail', courseId, token ?? ''],
    queryFn: ({ signal }) =>
      getCourseCommercialDetailMobile(courseId, token ?? undefined, signal),
    enabled: Boolean(token) && Number.isFinite(courseId),
    ...QUERY_PRESETS.signedMedia,
  });

  const redeem = useMutation({
    mutationFn: () => redeemActivationCode(token as string, courseId, code.trim()),
    retry: false,
    onSuccess: async () => {
      setRedeemError(null);
      setRedeemDone(true);
      setCode('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.course(student?.id, courseId) }),
        queryClient.invalidateQueries({ queryKey: ['mobile-course-commercial-detail', courseId] }),
        queryClient.invalidateQueries({ queryKey: queryKeys.enrollments(student?.id) }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) }),
      ]);
    },
    onError: (err) => setRedeemError(errorMessage(err)),
  });

  const bestByLesson = useMemo(() => {
    const map = new Map<number, { score: number; total: number }>();
    for (const attempt of course.data?.quizAttempts ?? []) {
      const prev = map.get(attempt.lessonId);
      if (!prev || attempt.score / Math.max(1, attempt.total) > prev.score / Math.max(1, prev.total)) {
        map.set(attempt.lessonId, { score: attempt.score, total: attempt.total });
      }
    }
    return map;
  }, [course.data]);

  if (!Number.isFinite(courseId)) {
    return (
      <Screen header keyboard>
        <EmptyState message="Không tìm thấy khóa học." />
      </Screen>
    );
  }
  if (course.isPending || (Boolean(token) && commercialDetail.isPending)) {
    return (
      <Screen header keyboard>
        <LoadingState />
      </Screen>
    );
  }
  if (course.isError || !course.data) {
    return (
      <Screen header keyboard>
        <ErrorState message={errorMessage(course.error)} onRetry={() => void course.refetch()} />
      </Screen>
    );
  }

  const { course: info, locked, lessons } = course.data;
  const productKind = commercialDetail.data?.productKind;
  const isExamOrTripwire = productKind === 'tripwire_pack' || productKind === 'exam_pack';
  const gradeLabel = formatGradeLabel(info.grade);
  const displayDescription =
    !locked && isExamOrTripwire ? '' : sanitizeNativeCourseDescription(info.description);
  const sortedLessons = [...lessons].sort((a, b) => a.position - b.position);
  const showCourse2TierStudyBtn =
    !locked &&
    sortedLessons.length > 0 &&
    (productKind === 'course_2tier' ||
      (productKind === undefined &&
        !/10\+10|2\+2|gói khởi động|tổ hợp.*đề|vé học|vé thử|thi thử 7 ngày/i.test(info.title)));

  // Trạng thái từng nút: đã đạt tốt (>= 80% điểm luyện tốt nhất) = xanh đặc
  // dấu tích; bài hiện tại = bài đầu tiên chưa đạt, nổi bật; còn lại xám.
  const isDone = (lessonId: number) => {
    const best = bestByLesson.get(lessonId);
    return Boolean(best && best.total > 0 && best.score / best.total >= DONE_RATIO);
  };
  const currentIndex = locked
    ? -1
    : sortedLessons.findIndex((lesson) => !isDone(lesson.id));
  const doneCount = sortedLessons.filter((lesson) => isDone(lesson.id)).length;

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = event.nativeEvent.contentOffset.y > 600;
    setShowScrollTop((prev) => (prev === next ? prev : next));
  };

  return (
    <View style={styles.root}>
    <Screen
      header
      keyboard
      scrollRef={scrollRef}
      onScroll={onScroll}
      refreshing={course.isRefetching || commercialDetail.isRefetching}
      onRefresh={() => {
        void course.refetch();
        void commercialDetail.refetch();
      }}
    >
      <Text style={styles.title}>{typeof info.title === 'string' ? formatInlineTexForNativeText(info.title) : info.title}</Text>
      {gradeLabel ? <Text style={styles.meta}>{gradeLabel}</Text> : null}
      {displayDescription ? <Text style={styles.description}>{displayDescription}</Text> : null}

      {locked ? (
        <Card>
          <Text style={styles.lockedText}>
            Nhập mã kích hoạt giáo viên đã cấp để mở khóa học này.
          </Text>
          <Field
            label="Mã kích hoạt"
            placeholder="HT-XXXXXX-XXXXXX"
            autoCapitalize="characters"
            autoCorrect={false}
            value={code}
            onChangeText={(value) => {
              setCode(value);
              setRedeemError(null);
            }}
            error={redeemError ?? undefined}
            editable={!redeem.isPending}
          />
          <PrimaryButton
            title={redeem.isPending ? 'Đang mở…' : 'Mở khóa học'}
            loading={redeem.isPending}
            disabled={redeem.isPending || code.trim().length === 0}
            onPress={() => redeem.mutate()}
          />
        </Card>
      ) : redeemDone ? (
        <Text style={styles.doneText}>Đã mở khóa học. Chúc em học tốt!</Text>
      ) : null}

      {isExamOrTripwire ? (
        <MobileCourseCommercialPanel
          courseId={courseId}
          sessionToken={token}
          hideLockedCard
          onOpenStudyRoom={(linkedCourseId) =>
            router.push(`/(app)/course/study/${linkedCourseId}` as never)
          }
        />
      ) : (
        <>
          {showCourse2TierStudyBtn ? (
            <PrimaryButton
              title="📖 Vào Phòng học 4 bước (Video · PDF · Bài tập SGK)"
              onPress={() => router.push(`/(app)/course/study/${courseId}` as never)}
            />
          ) : null}

          <SectionTitle>Cây học tập</SectionTitle>
          {sortedLessons.length === 0 ? (
            <EmptyState message="Khóa học chưa có bài nào." />
          ) : (
            <>
              <Text style={styles.progressText}>
                {locked
                  ? `${sortedLessons.length} bài học`
                  : `Đã đạt ${doneCount}/${sortedLessons.length} bài`}
              </Text>
              <View>
                {sortedLessons.map((lesson, index) => {
                  const best = bestByLesson.get(lesson.id);
                  const done = !locked && isDone(lesson.id);
                  const current = index === currentIndex;
                  const meta = [
                    lesson.durationMinutes > 0 ? `${lesson.durationMinutes} phút` : '',
                    lesson.hasVideo ? 'Có video' : '',
                    lesson.questions.length > 0 ? `${lesson.questions.length} câu luyện` : '',
                    best ? `Tốt nhất ${formatRatio(best.score, best.total)}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · ');
                  const statusLabel = locked
                    ? 'Đang khóa'
                    : done
                      ? 'Đã đạt'
                      : current
                        ? best
                          ? 'Đang luyện'
                          : 'Bài hiện tại'
                        : best
                          ? 'Đã luyện'
                          : 'Chưa tới';
                  const isFirst = index === 0;
                  const isLast = index === sortedLessons.length - 1;
                  return (
                    <View key={lesson.id} style={styles.treeRow}>
                      {/* Trục dọc nối các nút: đoạn đầu/cuối chỉ vẽ tới tâm nút. */}
                      <View
                        style={[
                          styles.treeLine,
                          done && styles.treeLineDone,
                          { top: isFirst ? 29 : 0 },
                          isLast ? { height: isFirst ? 0 : 29 } : { bottom: 0 },
                        ]}
                      />
                      <View
                        style={[
                          styles.node,
                          done && styles.nodeDone,
                          current && styles.nodeCurrent,
                          locked && styles.nodeLocked,
                        ]}
                      >
                        {locked ? (
                          <Ionicons name="lock-closed" size={15} color="#8a968d" />
                        ) : done ? (
                          <Ionicons name="checkmark" size={18} color="#fff" />
                        ) : (
                          <Text
                            style={[styles.nodeNumber, current && styles.nodeNumberCurrent]}
                          >
                            {index + 1}
                          </Text>
                        )}
                      </View>
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Bài ${index + 1}: ${lesson.title}`}
                        accessibilityState={{ disabled: locked }}
                        disabled={locked}
                        onPress={() =>
                          router.push(`/(app)/lesson/${lesson.id}?courseId=${courseId}`)
                        }
                        style={({ pressed }) => [
                          styles.lessonCard,
                          current && styles.lessonCardCurrent,
                          done && styles.lessonCardDone,
                          locked && styles.lessonCardLocked,
                          pressed && styles.pressed,
                        ]}
                      >
                        <View style={styles.lessonTitleRow}>
                          <Text style={styles.lessonTitle} numberOfLines={2}>
                            {index + 1}. {typeof lesson.title === 'string' ? formatInlineTexForNativeText(lesson.title) : lesson.title}
                          </Text>
                          <Text
                            style={[
                              styles.statusLabel,
                              (done || current) && styles.statusLabelActive,
                            ]}
                          >
                            {statusLabel}
                          </Text>
                        </View>
                        {lesson.summary ? (
                          <Text style={styles.meta} numberOfLines={1}>
                            {lesson.summary}
                          </Text>
                        ) : null}
                        {meta ? <Text style={styles.meta}>{meta}</Text> : null}
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            </>
          )}
          <MobileCourseCommercialPanel
            courseId={courseId}
            sessionToken={token}
            hideLockedCard
          />
        </>
      )}
      <View style={styles.bottomPad} />
    </Screen>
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
  title: { fontSize: 22, fontWeight: '800', color: '#0B6B4F' },
  meta: { fontSize: 14, color: '#5a665e' },
  description: { fontSize: 15, color: '#33413a', lineHeight: 22 },
  lockedText: { fontSize: 15, color: '#33413a' },
  doneText: { fontSize: 15, fontWeight: '700', color: '#0B6B4F' },
  progressText: { fontSize: 14, fontWeight: '700', color: '#5a665e' },
  // Mỗi hàng: nút tròn bên trái + thẻ bài bên phải, trục dọc chạy qua tâm nút.
  // Tâm nút cách mép trên hàng 29px (padding 5 + marginTop 6 + nửa nút 18).
  treeRow: { flexDirection: 'row', gap: 10, paddingVertical: 5 },
  treeLine: {
    position: 'absolute',
    left: 17,
    width: 2,
    backgroundColor: '#cfd8cf',
  },
  treeLineDone: { backgroundColor: ACCENT },
  node: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginTop: 6,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#e6ebe6',
    borderWidth: 1.5,
    borderColor: '#cfd8cf',
    zIndex: 1,
  },
  nodeDone: { backgroundColor: ACCENT, borderColor: ACCENT },
  nodeCurrent: {
    backgroundColor: ACCENT,
    borderColor: '#9fd3bc',
    borderWidth: 3,
  },
  nodeLocked: { backgroundColor: '#eef1ee' },
  nodeNumber: { fontSize: 15, fontWeight: '800', color: '#7a877d' },
  nodeNumberCurrent: { color: '#fff' },
  lessonCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#dfe5df',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  lessonCardCurrent: { borderColor: ACCENT, borderWidth: 1.5, backgroundColor: '#eef6f1' },
  lessonCardDone: { borderColor: '#cfe3d8' },
  lessonCardLocked: { opacity: 0.55 },
  pressed: { opacity: 0.85 },
  lessonTitleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  lessonTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: '#1c2420' },
  statusLabel: { fontSize: 12, fontWeight: '700', color: '#8a968d' },
  statusLabelActive: { color: ACCENT },
  bottomPad: { height: 12 },
});

import Ionicons from '@expo/vector-icons/Ionicons';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { MobileDiscoverCoursesZone2V4 } from '../../../components/ClassroomV4MobileWidgets';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  ACCENT,
  Card,
  Chip,
  Field,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../../components/ui';
import {
  getClassByCode,
  getStudentDashboardBySession,
  getStudentMissions,
  getWorkspace,
  listMyAnnouncements,
  listMyClasses,
  listMyEnrollments,
  redeemActivationCode,
  requestClassJoin,
  studentCompleteTask,
  type ClassLookupResult,
  type StudentTaskAssignment,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatGradeLabel, formatHundredths } from '../../../lib/formatters';
import { fmtShortVnDate } from '../../../lib/precisionCatalog';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

// Tab 2 "Trên lớp" (0 tab con — tuân thủ Apple App Store 3.1.1: KHÔNG hiển thị giá/nút mua khóa học):
// - Chưa có lớp: chỉ hiện 1 thẻ sạch sẽ nhập Mã lớp 6 ký tự hoặc Mã kích hoạt.
// - Đã ở trong lớp: ẩn ô nhập lớn (chuyển thành nút nhỏ "+ Mã lớp" góc trên), xếp dọc tự nhiên:
//   Thông báo mới -> Bài thầy/cô giao chưa nộp -> Bài giảng riêng của lớp -> 3 bài vừa chấm gần nhất.
export default function ClassroomTabScreen() {
  const { token, student } = useAuth();
  const queryClient = useQueryClient();
  const [refreshing, setRefreshing] = useState(false);

  // Trạng thái nhập Mã lớp / Mã kích hoạt
  const [showCodeDrawer, setShowCodeDrawer] = useState(false);
  const [classCodeInput, setClassCodeInput] = useState('');
  const [lookupResult, setLookupResult] = useState<ClassLookupResult | null>(null);
  const [classMsg, setClassMsg] = useState<string | null>(null);

  const [showActivationBox, setShowActivationBox] = useState(false);
  const [redeemCourseId, setRedeemCourseId] = useState<number | null>(null);
  const [redeemCode, setRedeemCode] = useState('');
  const [redeemMsg, setRedeemMsg] = useState<string | null>(null);
  const [annOpen, setAnnOpen] = useState(false);
  const [coursesOpen, setCoursesOpen] = useState(true);
  const [scoresOpen, setScoresOpen] = useState(false);

  const myClasses = useQuery({
    queryKey: queryKeys.myClasses(student?.id),
    queryFn: ({ signal }) => listMyClasses(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const enrollments = useQuery({
    queryKey: queryKeys.enrollments(student?.id),
    queryFn: ({ signal }) => listMyEnrollments(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const workspace = useQuery({
    queryKey: queryKeys.workspace(),
    queryFn: ({ signal }) => getWorkspace(signal),
    ...QUERY_PRESETS.catalog,
  });

  const announcements = useQuery({
    queryKey: queryKeys.announcements(student?.id),
    queryFn: ({ signal }) => listMyAnnouncements(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const missions = useQuery({
    queryKey: queryKeys.missions(student?.id),
    queryFn: ({ signal }) => getStudentMissions(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const dashboard = useQuery({
    queryKey: queryKeys.dashboard(student?.id),
    queryFn: ({ signal }) => getStudentDashboardBySession(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const lookupMut = useMutation({
    mutationFn: (code: string) => getClassByCode(code),
    retry: false,
    onSuccess: (res) => {
      setLookupResult(res);
      if (!res.found) {
        setClassMsg('Không tìm thấy lớp với mã này. Em kiểm tra lại 6 ký tự nhé.');
      } else {
        setClassMsg(null);
      }
    },
    onError: (err) => setClassMsg(errorMessage(err)),
  });

  const joinMut = useMutation({
    mutationFn: (code: string) => requestClassJoin(token as string, code),
    retry: false,
    onSuccess: (res) => {
      setClassCodeInput('');
      setLookupResult(null);
      setShowCodeDrawer(false);
      setClassMsg(
        res.status === 'approved'
          ? `Đã vào lớp "${res.courseTitle}" (${res.teacherName}).`
          : `Đã gửi yêu cầu vào lớp "${res.courseTitle}" — chờ ${res.teacherName} duyệt.`,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.myClasses(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.enrollments(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.announcements(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.missions(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
    },
    onError: (err) => setClassMsg(errorMessage(err)),
  });

  const redeemMut = useMutation({
    mutationFn: (courseId: number) =>
      redeemActivationCode(token as string, courseId, redeemCode.trim()),
    retry: false,
    onSuccess: (res, courseId) => {
      setRedeemCode('');
      setRedeemMsg(`Đã mở khóa học "${res.courseTitle}".`);
      setShowCodeDrawer(false);
      void queryClient.invalidateQueries({ queryKey: queryKeys.enrollments(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.course(student?.id, courseId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
    },
    onError: (err) => setRedeemMsg(errorMessage(err)),
  });

  const completeTaskMut = useMutation({
    mutationFn: (assignmentId: number) => studentCompleteTask(token as string, assignmentId),
    retry: false,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.missions(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.studentTodayHub(student?.id) });
    },
    onError: (err) => Alert.alert('Chưa cập nhật được', errorMessage(err)),
  });

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        myClasses.refetch(),
        enrollments.refetch(),
        announcements.refetch(),
        missions.refetch(),
        dashboard.refetch(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };

  if (myClasses.isPending && enrollments.isPending) {
    return (
      <Screen tab>
        <LoadingState />
      </Screen>
    );
  }

  const classes = myClasses.data?.classes ?? [];
  const enrolledIds = new Set(enrollments.data?.courseIds ?? []);
  const allCourses = (workspace.data?.courses ?? []).filter((c) => c.status === 'published');
  const myCourses = allCourses.filter(
    (c) =>
      enrolledIds.has(c.id) ||
      classes.some((cl) => cl.courseId === c.id && cl.status === 'approved'),
  );
  const redeemableCourses = allCourses.filter((c) => !enrolledIds.has(c.id));

  const hasJoinedClass = classes.length > 0 || myCourses.length > 0 || Boolean(dashboard.data?.enrolled);
  const announcementList = announcements.data?.announcements ?? [];
  const pendingTasks = (missions.data?.tasks ?? []).filter((t) => t.status === 'pending');
  const recentScores = (dashboard.data?.scores ?? []).slice(0, 3);

  const handleOpenTask = (task: StudentTaskAssignment) => {
    if (task.kind === 'video' && task.videoId) {
      router.push(`/(app)/video/${task.videoId}`);
      return;
    }
    if (task.kind === 'lesson_quiz' && task.lessonId) {
      router.push(`/(app)/lesson/${task.lessonId}`);
      return;
    }
    if (task.kind === 'exam' && task.examId) {
      Alert.alert(
        task.title,
        task.instructions || 'Thầy/cô đã giao bài kiểm tra này. Em mở link thi thầy/cô gửi hoặc xem trong lớp nhé.',
      );
      return;
    }
    completeTaskMut.mutate(task.assignmentId);
  };

  const renderCodeJoinCard = () => (
    <Card>
      <Text style={styles.cardTitle}>🔑 Vào lớp bằng Mã lớp (6 ký tự)</Text>
      <Text style={styles.meta}>
        Nhập mã lớp thầy/cô cung cấp để nhận thông báo, bài tập về nhà và bài giảng riêng của lớp.
      </Text>
      <Field
        label="Mã lớp"
        placeholder="Ví dụ: 11A2TN"
        autoCapitalize="characters"
        autoCorrect={false}
        value={classCodeInput}
        onChangeText={(v) => {
          setClassCodeInput(v.toUpperCase());
          setLookupResult(null);
          setClassMsg(null);
        }}
      />
      {lookupResult?.found && lookupResult.course ? (
        <View style={styles.lookupBox}>
          <Text style={styles.lookupTitle}>{lookupResult.course.title}</Text>
          <Text style={styles.meta}>
            {[
              formatGradeLabel(lookupResult.course.grade),
              lookupResult.course.teacherName ? `GV: ${lookupResult.course.teacherName}` : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          <PrimaryButton
            title={joinMut.isPending ? 'Đang gửi…' : 'Xác nhận vào lớp này'}
            loading={joinMut.isPending}
            onPress={() => joinMut.mutate(classCodeInput.trim())}
          />
        </View>
      ) : (
        <PrimaryButton
          title={lookupMut.isPending ? 'Đang tìm lớp…' : 'Tìm lớp'}
          loading={lookupMut.isPending}
          disabled={classCodeInput.trim().length < 4}
          onPress={() => lookupMut.mutate(classCodeInput.trim())}
        />
      )}
      {classMsg ? <Text style={styles.statusMsg}>{classMsg}</Text> : null}

      {/* Mục phụ thu gọn: Mã kích hoạt khóa học (không hiện giá/mua — Apple 3.1.1) */}
      <Pressable
        style={styles.toggleActivationBtn}
        onPress={() => setShowActivationBox((prev) => !prev)}
      >
        <Text style={styles.toggleActivationText}>
          {showActivationBox ? '▾ Ẩn nhập mã kích hoạt khóa học' : '▸ Có mã kích hoạt khóa học? Nhập tại đây'}
        </Text>
      </Pressable>

      {showActivationBox ? (
        <View style={styles.activationInner}>
          {redeemableCourses.length > 0 ? (
            <View style={styles.chipRow}>
              {redeemableCourses.map((c) => (
                <Chip
                  key={c.id}
                  label={c.title}
                  active={redeemCourseId === c.id}
                  onPress={() => {
                    setRedeemCourseId(c.id);
                    setRedeemMsg(null);
                  }}
                />
              ))}
            </View>
          ) : (
            <Text style={styles.meta}>Không còn khóa học nào cần nhập mã.</Text>
          )}
          <Field
            label="Mã kích hoạt"
            placeholder="HT-XXXXXX-XXXXXX"
            autoCapitalize="characters"
            autoCorrect={false}
            value={redeemCode}
            onChangeText={setRedeemCode}
          />
          {redeemMsg ? <Text style={styles.statusMsg}>{redeemMsg}</Text> : null}
          <PrimaryButton
            title={redeemMut.isPending ? 'Đang mở…' : 'Kích hoạt khóa học'}
            loading={redeemMut.isPending}
            disabled={redeemCourseId === null || redeemCode.trim().length === 0}
            onPress={() => {
              if (redeemCourseId !== null) redeemMut.mutate(redeemCourseId);
            }}
          />
        </View>
      ) : null}
    </Card>
  );

  const discoverZone2Element = (
    <MobileDiscoverCoursesZone2V4
      sessionToken={token}
      enrolledCourseIds={myCourses.map((c) => c.id)}
      onOpenTrialLesson1={(cid) => router.push(`/(app)/course/study/${cid}?freeTrialFirstLesson=1` as any)}
      onBackupOrderClaimed={() => {
        void queryClient.invalidateQueries({ queryKey: queryKeys.enrollments(student?.id) });
        void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
      }}
    />
  );

  if (!hasJoinedClass) {
    return (
      <Screen tab keyboard refreshing={refreshing} onRefresh={onRefresh}>
        {discoverZone2Element}
        {renderCodeJoinCard()}
      </Screen>
    );
  }

  return (
    <Screen tab keyboard refreshing={refreshing} onRefresh={onRefresh}>
      {/* Thanh tiêu đề lớp + nút nhỏ "+ Mã lớp" góc trên */}
      <View style={styles.topHeaderRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.topTitle}>Lớp học của em</Text>
          <Text style={styles.metaSmall}>
            {classes.length > 0
              ? classes.map((c) => c.title).join(' · ')
              : `${myCourses.length} chuyên đề đã mở`}
          </Text>
        </View>
        <Pressable
          style={styles.addCodePill}
          onPress={() => setShowCodeDrawer((prev) => !prev)}
        >
          <Text style={styles.addCodePillText}>{showCodeDrawer ? 'Đóng' : '+ Mã lớp'}</Text>
        </Pressable>
      </View>

      {showCodeDrawer ? renderCodeJoinCard() : null}
      {classMsg && !showCodeDrawer ? (
        <Card>
          <Text style={styles.statusMsg}>{classMsg}</Text>
        </Card>
      ) : null}

      {/* 1. Thông báo mới của thầy/cô (thu gọn bản đồ tổng quan, bấm mở chi tiết) */}
      {announcementList.length > 0 ? (
        <>
          <Card>
            <Pressable style={styles.rowBetween} onPress={() => setAnnOpen((v) => !v)}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.itemTitle}>📣 Thông báo mới của thầy/cô ({announcementList.length})</Text>
                <Text style={styles.metaSmall} numberOfLines={1}>
                  {announcementList[0]?.title}
                </Text>
              </View>
              <Ionicons name={annOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#5B6661" />
            </Pressable>
          </Card>
          {annOpen
            ? announcementList.slice(0, 4).map((ann) => (
                <Card key={ann.id}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.annCourse}>{typeof ann.courseTitle === 'string' ? formatInlineTexForNativeText(ann.courseTitle) : ann.courseTitle}</Text>
                    <Text style={styles.metaSmall}>{fmtShortVnDate(ann.createdAt)}</Text>
                  </View>
                  <Text style={styles.itemTitle}>{typeof ann.title === 'string' ? formatInlineTexForNativeText(ann.title) : ann.title}</Text>
                  {ann.body ? <Text style={styles.bodyText}>{ann.body}</Text> : null}
                </Card>
              ))
            : null}
        </>
      ) : null}

      {/* 2. Bài thầy/cô giao chưa nộp */}
      <SectionTitle>📌 Bài thầy/cô giao chưa nộp ({pendingTasks.length})</SectionTitle>
      {pendingTasks.length === 0 ? (
        <Card>
          <Text style={styles.meta}>🎉 Tuyệt vời! Em đã hoàn thành tất cả bài thầy/cô giao.</Text>
        </Card>
      ) : (
        pendingTasks.map((task) => (
          <Card key={task.assignmentId}>
            <View style={styles.rowBetween}>
              <Text style={styles.itemTitle} numberOfLines={2}>
                {typeof task.title === 'string' ? formatInlineTexForNativeText(task.title) : task.title}
              </Text>
              {task.dueOn ? (
                <View style={styles.dueBadge}>
                  <Text style={styles.dueBadgeText}>Hạn {fmtShortVnDate(task.dueOn)}</Text>
                </View>
              ) : null}
            </View>
            {task.instructions ? <Text style={styles.bodyText}>{task.instructions}</Text> : null}
            <View style={styles.taskFooter}>
              <Pressable style={styles.taskActionBtn} onPress={() => handleOpenTask(task)}>
                <Text style={styles.taskActionText}>
                  {task.kind === 'video'
                    ? '▶ Xem video'
                    : task.kind === 'lesson_quiz'
                      ? '📝 Làm bài tập'
                      : task.kind === 'exam'
                        ? '📄 Xem hướng dẫn'
                        : '✓ Đánh dấu đã xong'}
                </Text>
              </Pressable>
            </View>
          </Card>
        ))
      )}

      {/* 3. Phòng học & chuyên đề đã mở (thu gọn tổng quan, bấm xổ chi tiết) */}
      {myCourses.length > 0 ? (
        <>
          <Card>
            <Pressable style={styles.rowBetween} onPress={() => setCoursesOpen((v) => !v)}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.itemTitle}>📚 Phòng học &amp; chuyên đề đã mở ({myCourses.length})</Text>
                <Text style={styles.metaSmall} numberOfLines={1}>
                  Bấm để {coursesOpen ? 'thu gọn' : 'xem danh sách phòng học & chuyên đề đã mở'}
                </Text>
              </View>
              <Ionicons name={coursesOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#5B6661" />
            </Pressable>
          </Card>
          {coursesOpen
            ? myCourses.map((course) => {
                const isTripwireCard =
                  course.productKind === 'tripwire_pack' ||
                  /vé học|vé thử|thi thử 7 ngày/i.test(course.title);
                const cardMeta = [
                  formatGradeLabel(course.grade),
                  isTripwireCard
                    ? 'Vé 7 ngày theo mục tiêu'
                    : course.lessonCount > 0
                      ? `${course.lessonCount} bài giảng`
                      : 'Phòng luyện đề',
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <Card key={course.id} onPress={() => router.push(`/(app)/course/${course.id}`)}>
                    <View style={styles.courseRow}>
                      <View style={{ flex: 1, gap: 3 }}>
                        <Text style={styles.itemTitle}>
                          {typeof course.title === 'string'
                            ? formatInlineTexForNativeText(course.title)
                            : course.title}
                        </Text>
                        {cardMeta ? <Text style={styles.metaSmall}>{cardMeta}</Text> : null}
                      </View>
                      <Ionicons name="chevron-forward" size={20} color="#7A8680" />
                    </View>
                  </Card>
                );
              })
            : null}
        </>
      ) : null}

      {/* 4. 3 bài vừa chấm gần nhất (thu gọn tổng quan, bấm xổ chi tiết) */}
      {recentScores.length > 0 ? (
        <>
          <Card>
            <Pressable style={styles.rowBetween} onPress={() => setScoresOpen((v) => !v)}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.itemTitle}>🏅 Bài vừa chấm gần nhất ({recentScores.length})</Text>
                <Text style={styles.metaSmall} numberOfLines={1}>
                  Gần nhất: {recentScores[0]?.testName} ({formatHundredths(recentScores[0]?.score ?? null)}/
                  {formatHundredths(recentScores[0]?.maxScore ?? null)})
                </Text>
              </View>
              <Ionicons name={scoresOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#5B6661" />
            </Pressable>
          </Card>
          {scoresOpen
            ? recentScores.map((sc) => (
                <Card key={sc.id}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.itemTitle, { flex: 1 }]} numberOfLines={2}>
                      {sc.testName}
                    </Text>
                    <View style={styles.scoreBadge}>
                      <Text style={styles.scoreBadgeText}>
                        {formatHundredths(sc.score)} / {formatHundredths(sc.maxScore)}
                      </Text>
                    </View>
                  </View>
                  <Text style={styles.metaSmall}>Ngày {fmtShortVnDate(sc.takenOn)}</Text>
                  {sc.weakTopic ? (
                    <Text style={styles.commentBox}>💬 Nhận xét / Cần chú ý: {sc.weakTopic}</Text>
                  ) : null}
                </Card>
              ))
            : null}
        </>
      ) : null}
      {discoverZone2Element}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  topTitle: { fontSize: 18, fontWeight: '800', color: '#141917' },
  addCodePill: {
    backgroundColor: '#E3EFE9',
    borderWidth: 1,
    borderColor: '#C5DDD1',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  addCodePillText: { fontSize: 13, fontWeight: '800', color: ACCENT },

  cardTitle: { fontSize: 16, fontWeight: '800', color: '#141917' },
  itemTitle: { fontSize: 15, fontWeight: '700', color: '#141917', lineHeight: 20 },
  meta: { fontSize: 13.5, color: '#4B5550', lineHeight: 19 },
  metaSmall: { fontSize: 12.5, color: '#5B6661' },
  bodyText: { fontSize: 13.5, color: '#394740', lineHeight: 19 },
  statusMsg: { fontSize: 13.5, color: ACCENT, fontWeight: '600' },
  lookupBox: {
    backgroundColor: '#EDF6F1',
    borderRadius: 12,
    padding: 12,
    gap: 6,
    borderWidth: 1,
    borderColor: '#C5DDD1',
  },
  lookupTitle: { fontSize: 15, fontWeight: '800', color: '#141917' },
  toggleActivationBtn: { paddingTop: 6 },
  toggleActivationText: { fontSize: 13, fontWeight: '700', color: ACCENT },
  activationInner: {
    gap: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#E6ECE9',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },

  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  annCourse: { fontSize: 12, fontWeight: '800', color: ACCENT },
  dueBadge: {
    backgroundColor: '#FFF7ED',
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  dueBadgeText: { fontSize: 11.5, fontWeight: '700', color: '#C2410C' },
  taskFooter: { flexDirection: 'row', justifyContent: 'flex-start', marginTop: 2 },
  taskActionBtn: {
    backgroundColor: ACCENT,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  taskActionText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },

  courseRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  scoreBadge: {
    backgroundColor: '#E3EFE9',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  scoreBadgeText: { fontSize: 13, fontWeight: '800', color: ACCENT },
  commentBox: {
    fontSize: 13,
    color: '#394740',
    backgroundColor: '#F7FAF8',
    borderRadius: 8,
    padding: 8,
  },
});

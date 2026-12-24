import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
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
import {
  analyzeStudentWeakness,
  assignLearningTask,
  buildPracticeExamForStudent,
  deleteStudent,
  listStudentInsights,
  recordExamScore,
  updateStudent,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatHundredths, formatTenScale } from '../../../lib/formatters';

function todayIso(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function parseScoreInput(value: string): number {
  return Number(value.replace(',', '.'));
}

// Chi tiết học sinh: hồ sơ, điểm, chỗ yếu, nhiệm vụ và các thao tác
// ghi điểm / sửa / xóa / phân tích / tạo đề luyện / giao việc.
export default function TeacherStudentScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const studentId = Number(idParam);
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const insights = useQuery({
    queryKey: ['teacherInsights', scope],
    queryFn: ({ signal }) => listStudentInsights(creds, signal),
    enabled: Boolean(teacherAuth) && Number.isFinite(studentId),
    staleTime: 15_000,
  });
  const student = insights.data?.students.find((s) => s.id === studentId);

  const [editName, setEditName] = useState('');
  const [editClass, setEditClass] = useState('');
  const [editEmail, setEditEmail] = useState('');
  // Nạp form khi đổi học sinh (mẫu render-adjust), tránh ghi đè lúc đang gõ.
  const [formStudentId, setFormStudentId] = useState<number | null>(null);
  if (student && formStudentId !== student.id) {
    setFormStudentId(student.id);
    setEditName(student.name);
    setEditClass(student.className);
    setEditEmail(student.email ?? '');
  }

  const [testName, setTestName] = useState('');
  const [score, setScore] = useState('');
  const [maxScore, setMaxScore] = useState('10');
  const [weakTopic, setWeakTopic] = useState('');
  const [takenOn, setTakenOn] = useState(todayIso());

  const [taskTitle, setTaskTitle] = useState('');
  const [taskInstructions, setTaskInstructions] = useState('');
  const [taskDueOn, setTaskDueOn] = useState('');

  const [analysis, setAnalysis] = useState<Awaited<ReturnType<typeof analyzeStudentWeakness>> | null>(null);
  const [practiceMessage, setPracticeMessage] = useState('');

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: ['teacherInsights', scope] });
  const onError = (title: string) => (err: unknown) => Alert.alert(title, errorMessage(err));

  const update = useMutation({
    mutationFn: () =>
      updateStudent(creds, {
        id: studentId,
        name: editName.trim(),
        className: editClass.trim(),
        email: editEmail.trim(),
      }),
    onSuccess: async () => {
      await invalidate();
      Alert.alert('Đã lưu', 'Thông tin học sinh đã được cập nhật.');
    },
    onError: onError('Chưa lưu được'),
  });
  const remove = useMutation({
    mutationFn: () => deleteStudent(creds, studentId),
    onSuccess: async () => {
      await invalidate();
      router.back();
    },
    onError: onError('Chưa xóa được học sinh'),
  });
  const addScore = useMutation({
    mutationFn: () =>
      recordExamScore(creds, {
        studentId,
        testName: testName.trim(),
        score: parseScoreInput(score),
        maxScore: parseScoreInput(maxScore),
        weakTopic: weakTopic.trim(),
        takenOn: takenOn.trim(),
      }),
    onSuccess: async () => {
      setTestName('');
      setScore('');
      setWeakTopic('');
      await invalidate();
      Alert.alert('Đã ghi điểm', 'Điểm kiểm tra đã vào lịch sử của học sinh.');
    },
    onError: onError('Chưa ghi được điểm'),
  });
  const analyze = useMutation({
    mutationFn: () => analyzeStudentWeakness(creds, studentId),
    onSuccess: (res) => setAnalysis(res),
    onError: onError('Chưa phân tích được'),
  });
  const buildPractice = useMutation({
    mutationFn: () => buildPracticeExamForStudent(creds, studentId),
    onSuccess: async (res) => {
      setPracticeMessage(res.message || res.title);
      await invalidate();
    },
    onError: onError('Chưa tạo được đề luyện'),
  });
  const assignTask = useMutation({
    mutationFn: () =>
      assignLearningTask(creds, {
        title: taskTitle.trim(),
        instructions: taskInstructions.trim(),
        kind: 'custom',
        dueOn: taskDueOn.trim() || null,
        studentIds: [studentId],
      }),
    onSuccess: async () => {
      setTaskTitle('');
      setTaskInstructions('');
      setTaskDueOn('');
      await invalidate();
      Alert.alert('Đã giao việc', 'Nhiệm vụ đã gửi tới học sinh.');
    },
    onError: onError('Chưa giao được việc'),
  });

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }
  if (insights.isPending) {
    return (
      <Screen header keyboard>
        <LoadingState />
      </Screen>
    );
  }
  if (insights.isError) {
    return (
      <Screen header keyboard>
        <ErrorState message={errorMessage(insights.error)} onRetry={() => void insights.refetch()} />
      </Screen>
    );
  }
  if (!student) {
    return (
      <Screen header keyboard>
        <EmptyState message="Không thấy học sinh này." />
      </Screen>
    );
  }

  const scoreValid =
    testName.trim().length >= 2 &&
    Number.isFinite(parseScoreInput(score)) &&
    parseScoreInput(maxScore) > 0 &&
    parseScoreInput(score) <= parseScoreInput(maxScore) &&
    /^\d{4}-\d{2}-\d{2}$/.test(takenOn.trim());

  return (
    <Screen header keyboard>
      <Card>
        <Text style={styles.title}>{student.name}</Text>
        <Text style={styles.muted}>
          {student.className || 'Chưa ghi lớp'}
          {student.grade ? ` · Khối ${student.grade}` : ''}
          {student.schoolName ? ` · ${student.schoolName}` : ''}
        </Text>
        {student.email ? <Text style={styles.muted}>{student.email}</Text> : null}
        <Text style={styles.muted}>
          {student.overallPercent !== null
            ? `Tỉ lệ đúng chung: ${Math.round(student.overallPercent)}%`
            : 'Chưa có bài luyện nào'}
          {student.latestMathScore !== null
            ? ` · Điểm Toán gần nhất: ${formatTenScale(student.latestMathScore)}`
            : ''}
        </Text>
        <Text style={styles.muted}>
          Đăng nhập {student.loginCount} lần
          {student.lastLoginAt ? ` · gần nhất ${student.lastLoginAt.slice(0, 10)}` : ''}
        </Text>
        {student.careNeeded ? <Text style={styles.care}>Học sinh này cần được quan tâm thêm.</Text> : null}
      </Card>

      {student.weakTopics.length > 0 ? (
        <>
          <SectionTitle>Chỗ yếu</SectionTitle>
          <Card>
            {student.weakTopics.map((w) => (
              <Text key={w.topic} style={styles.line}>
                • {typeof w.topic === 'string' ? formatInlineTexForNativeText(w.topic) : w.topic}: sai {w.wrong}/{w.total} câu
              </Text>
            ))}
          </Card>
        </>
      ) : null}

      <SectionTitle>Điểm kiểm tra</SectionTitle>
      {student.scores.length === 0 ? (
        <EmptyState message="Chưa có điểm kiểm tra nào." />
      ) : (
        student.scores.map((s) => (
          <Card key={s.id}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{s.testName}</Text>
              <Text style={styles.scoreValue}>
                {formatHundredths(s.score)}/{formatHundredths(s.maxScore)}
              </Text>
            </View>
            <Text style={styles.muted}>
              {s.takenOn}
              {s.weakTopic ? ` · Yếu: ${s.weakTopic}` : ''}
            </Text>
          </Card>
        ))
      )}

      <Card>
        <Text style={styles.cardTitle}>Ghi điểm mới</Text>
        <Field label="Tên bài kiểm tra" value={testName} onChangeText={setTestName} />
        <Field label="Điểm đạt" value={score} onChangeText={setScore} keyboardType="decimal-pad" placeholder="Vd: 7,5" />
        <Field label="Điểm tối đa" value={maxScore} onChangeText={setMaxScore} keyboardType="decimal-pad" />
        <Field label="Chủ đề còn yếu (không bắt buộc)" value={weakTopic} onChangeText={setWeakTopic} />
        <Field label="Ngày kiểm tra (YYYY-MM-DD)" value={takenOn} onChangeText={setTakenOn} autoCapitalize="none" />
        <PrimaryButton
          title={addScore.isPending ? 'Đang ghi…' : 'Ghi điểm'}
          disabled={!scoreValid || addScore.isPending}
          onPress={() => addScore.mutate()}
        />
      </Card>

      {student.attempts.length > 0 ? (
        <>
          <SectionTitle>Bài luyện gần đây</SectionTitle>
          <Card>
            {student.attempts.slice(0, 10).map((a) => (
              <Text key={a.id} style={styles.line}>
                • {typeof a.lessonTitle === 'string' ? formatInlineTexForNativeText(a.lessonTitle) : a.lessonTitle} ({typeof a.courseTitle === 'string' ? formatInlineTexForNativeText(a.courseTitle) : a.courseTitle}): {a.score}/{a.total} câu
              </Text>
            ))}
          </Card>
        </>
      ) : null}

      <SectionTitle>Nhiệm vụ</SectionTitle>
      {student.tasks.length === 0 ? (
        <EmptyState message="Chưa giao nhiệm vụ nào." />
      ) : (
        student.tasks.map((task) => (
          <Card key={task.assignmentId}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{typeof task.title === 'string' ? formatInlineTexForNativeText(task.title) : task.title}</Text>
              <Text style={task.status === 'completed' ? styles.doneBadge : styles.pendingBadge}>
                {task.status === 'completed' ? 'Đã xong' : 'Đang chờ'}
              </Text>
            </View>
            {task.instructions ? <Text style={styles.muted}>{task.instructions}</Text> : null}
            {task.dueOn ? <Text style={styles.muted}>Hạn: {task.dueOn}</Text> : null}
          </Card>
        ))
      )}
      <Card>
        <Text style={styles.cardTitle}>Giao việc mới</Text>
        <Field label="Tiêu đề việc" value={taskTitle} onChangeText={setTaskTitle} />
        <Field label="Hướng dẫn (không bắt buộc)" value={taskInstructions} onChangeText={setTaskInstructions} multiline />
        <Field
          label="Hạn nộp YYYY-MM-DD (không bắt buộc)"
          value={taskDueOn}
          onChangeText={setTaskDueOn}
          autoCapitalize="none"
          placeholder="Vd: 2026-12-20"
        />
        <PrimaryButton
          title={assignTask.isPending ? 'Đang giao…' : 'Giao việc'}
          disabled={taskTitle.trim().length < 3 || assignTask.isPending}
          onPress={() => assignTask.mutate()}
        />
      </Card>

      <SectionTitle>Phân tích & đề luyện</SectionTitle>
      <Card>
        <PrimaryButton
          title={analyze.isPending ? 'Đang phân tích…' : 'Phân tích chỗ yếu'}
          disabled={analyze.isPending}
          onPress={() => analyze.mutate()}
        />
        {analysis ? (
          <>
            <Text style={styles.line}>Mức hiện tại: {analysis.band}</Text>
            {analysis.weakLessons.length === 0 ? (
              <Text style={styles.muted}>Chưa thấy bài nào yếu rõ rệt.</Text>
            ) : (
              analysis.weakLessons.map((w) => (
                <Text key={w.lesson} style={styles.line}>
                  • {w.lesson}: sai {w.wrong}/{w.total} ({Math.round(w.wrongRate * 100)}%)
                </Text>
              ))
            )}
          </>
        ) : null}
        <PrimaryButton
          title={buildPractice.isPending ? 'Đang tạo đề…' : 'Tạo đề luyện theo chỗ yếu'}
          disabled={buildPractice.isPending}
          onPress={() => buildPractice.mutate()}
        />
        {practiceMessage ? <Text style={styles.notice}>{practiceMessage}</Text> : null}
      </Card>

      <SectionTitle>Sửa thông tin</SectionTitle>
      <Card>
        <Field label="Họ tên" value={editName} onChangeText={setEditName} />
        <Field label="Lớp" value={editClass} onChangeText={setEditClass} />
        <Field
          label="Email"
          value={editEmail}
          onChangeText={setEditEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <PrimaryButton
          title={update.isPending ? 'Đang lưu…' : 'Lưu thông tin'}
          disabled={!editName.trim() || update.isPending}
          onPress={() => update.mutate()}
        />
      </Card>

      <Pressable
        disabled={remove.isPending}
        onPress={() =>
          Alert.alert('Xóa học sinh?', `Xóa hẳn ${student.name} khỏi danh sách?`, [
            { text: 'Hủy', style: 'cancel' },
            { text: 'Xóa', style: 'destructive', onPress: () => remove.mutate() },
          ])
        }
        style={({ pressed }) => [styles.dangerBtn, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Text style={styles.dangerText}>{remove.isPending ? 'Đang xóa…' : 'Xóa học sinh'}</Text>
      </Pressable>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 22, fontWeight: '800', color: '#1c2420' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420', flex: 1 },
  muted: { fontSize: 14, color: '#5a665e' },
  line: { fontSize: 15, color: '#1c2420' },
  care: { fontSize: 14, color: '#c0392b', fontWeight: '700' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scoreValue: { fontSize: 16, fontWeight: '800', color: ACCENT },
  doneBadge: {
    backgroundColor: '#e6f4ea',
    color: ACCENT,
    fontSize: 12,
    fontWeight: '800',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  pendingBadge: {
    backgroundColor: '#fff4e0',
    color: '#9a6a00',
    fontSize: 12,
    fontWeight: '800',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  notice: { fontSize: 14, color: ACCENT, fontWeight: '600' },
  dangerBtn: {
    borderWidth: 1.5,
    borderColor: '#c0392b',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  dangerText: { color: '#c0392b', fontSize: 15, fontWeight: '700' },
  pressed: { opacity: 0.85 },
});

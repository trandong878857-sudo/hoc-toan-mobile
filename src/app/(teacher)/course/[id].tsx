import { MOBILE_HIDE_COMMERCE } from '../../../lib/api';
import { MobileTeacherExamPackStudio } from '../../../components/MobileTeacherExamPackStudio';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import {
  ACCENT,
  Card,
  Chip,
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
  addLesson,
  addQuestion,
  createActivationCodes,
  deleteCourse,
  deleteLesson,
  getCourseTeacher,
  listActivationCodes,
  saveCourse,
  setActivationCodeDisabled,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

// Chi tiết khóa học: sửa khóa, bài học + câu luyện, mã kích hoạt, xóa khóa.
export default function TeacherCourseScreen() {
  const { id: idParam } = useLocalSearchParams<{ id: string }>();
  const courseId = Number(idParam);
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const detail = useQuery({
    queryKey: ['teacherCourse', scope, courseId],
    queryFn: ({ signal }) => getCourseTeacher(courseId, teacherToken, signal),
    enabled: Boolean(teacherAuth) && Number.isFinite(courseId),
    staleTime: 30_000,
  });
  const codes = useQuery({
    queryKey: ['teacherActivationCodes', scope, courseId],
    queryFn: ({ signal }) => listActivationCodes(creds, courseId, signal),
    enabled: Boolean(teacherAuth) && Number.isFinite(courseId),
    staleTime: 15_000,
  });
  const course = detail.data?.course;

  const [title, setTitle] = useState('');
  const [grade, setGrade] = useState('12');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('0');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  // Nạp form khi đổi khóa (mẫu render-adjust), tránh ghi đè lúc đang gõ.
  const [formCourseId, setFormCourseId] = useState<number | null>(null);
  if (course && formCourseId !== course.id) {
    setFormCourseId(course.id);
    setTitle(course.title);
    setGrade(course.grade);
    setDescription(course.description);
    setPrice(String(course.priceVnd));
    setStatus(course.status);
  }

  const [lessonTitle, setLessonTitle] = useState('');
  const [lessonSummary, setLessonSummary] = useState('');
  const [lessonDuration, setLessonDuration] = useState('10');
  const [lessonVideoUrl, setLessonVideoUrl] = useState('');

  const [questionLessonId, setQuestionLessonId] = useState<number | null>(null);
  const [prompt, setPrompt] = useState('');
  const [options, setOptions] = useState<string[]>(['', '', '', '']);
  const [correctIndex, setCorrectIndex] = useState(0);
  const [explanation, setExplanation] = useState('');
  const [topic, setTopic] = useState('');

  const [codeCount, setCodeCount] = useState('1');
  const [newCodes, setNewCodes] = useState<string[]>([]);

  const invalidateCourse = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['teacherCourse', scope, courseId] }),
      queryClient.invalidateQueries({ queryKey: ['teacherWorkspace', scope] }),
    ]);
  };
  const invalidateCodes = () =>
    queryClient.invalidateQueries({ queryKey: ['teacherActivationCodes', scope, courseId] });
  const onError = (titleText: string) => (err: unknown) => Alert.alert(titleText, errorMessage(err));

  const save = useMutation({
    mutationFn: () =>
      saveCourse(creds, {
        id: courseId,
        title: title.trim(),
        grade: grade.trim(),
        description: description.trim(),
        priceVnd: Number(price.replace(/[^\d]/g, '')) || 0,
        status,
      }),
    onSuccess: async () => {
      await invalidateCourse();
      Alert.alert('Đã lưu', 'Thông tin khóa học đã được cập nhật.');
    },
    onError: onError('Chưa lưu được khóa học'),
  });
  const removeCourse = useMutation({
    mutationFn: () => deleteCourse(creds, courseId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['teacherWorkspace', scope] });
      router.back();
    },
    onError: onError('Chưa xóa được khóa học'),
  });
  const createLesson = useMutation({
    mutationFn: () =>
      addLesson(creds, {
        courseId,
        title: lessonTitle.trim(),
        summary: lessonSummary.trim(),
        durationMinutes: Number(lessonDuration) || 0,
        videoUrl: lessonVideoUrl.trim() || undefined,
      }),
    onSuccess: async () => {
      setLessonTitle('');
      setLessonSummary('');
      setLessonVideoUrl('');
      await invalidateCourse();
      Alert.alert('Đã thêm bài', 'Bài học mới đã có trong khóa.');
    },
    onError: onError('Chưa thêm được bài'),
  });
  const removeLesson = useMutation({
    mutationFn: (lessonId: number) => deleteLesson(creds, lessonId),
    onSuccess: invalidateCourse,
    onError: onError('Chưa xóa được bài'),
  });
  const createQuestion = useMutation({
    mutationFn: () =>
      addQuestion(creds, {
        lessonId: questionLessonId as number,
        prompt: prompt.trim(),
        options: options.map((o) => o.trim()),
        correctIndex,
        explanation: explanation.trim(),
        topic: topic.trim(),
      }),
    onSuccess: async () => {
      setPrompt('');
      setOptions(['', '', '', '']);
      setCorrectIndex(0);
      setExplanation('');
      setTopic('');
      await invalidateCourse();
      Alert.alert('Đã thêm câu hỏi', 'Câu luyện đã gắn vào bài học.');
    },
    onError: onError('Chưa thêm được câu hỏi'),
  });
  const createCodes = useMutation({
    mutationFn: () => createActivationCodes(creds, courseId, Math.min(50, Math.max(1, Number(codeCount) || 1))),
    onSuccess: async (res) => {
      setNewCodes(res.codes);
      await invalidateCodes();
    },
    onError: onError('Chưa tạo được mã kích hoạt'),
  });
  const toggleCode = useMutation({
    mutationFn: (input: { id: number; disabled: boolean }) =>
      setActivationCodeDisabled(creds, input.id, input.disabled),
    onSuccess: invalidateCodes,
    onError: onError('Chưa đổi được trạng thái mã'),
  });

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }
  if (detail.isPending) {
    return (
      <Screen header keyboard>
        <LoadingState />
      </Screen>
    );
  }
  if (detail.isError) {
    return (
      <Screen header keyboard>
        <ErrorState message={errorMessage(detail.error)} onRetry={() => void detail.refetch()} />
      </Screen>
    );
  }

  const lessons = detail.data.lessons;
  const questionValid =
    questionLessonId !== null &&
    prompt.trim().length >= 3 &&
    options.every((o) => o.trim().length > 0) &&
    explanation.trim().length >= 3 &&
    topic.trim().length >= 2;

  return (
    <Screen header keyboard>
      <SectionTitle>Thông tin khóa học</SectionTitle>
      <Card>
        <Field label="Tên khóa học" value={title} onChangeText={setTitle} />
        <Text style={styles.fieldLabel}>Khối</Text>
        <View style={styles.chipRow}>
          {['10', '11', '12'].map((g) => (
            <Chip key={g} label={`Khối ${g}`} active={grade === g} onPress={() => setGrade(g)} />
          ))}
        </View>
        <Field label="Mô tả" value={description} onChangeText={setDescription} multiline />
        {!MOBILE_HIDE_COMMERCE ? (
          <Field label="Giá quản lý (đồng, 0 = miễn phí)" value={price} onChangeText={setPrice} keyboardType="number-pad" />
        ) : null}
        <Text style={styles.fieldLabel}>Trạng thái</Text>
        <View style={styles.chipRow}>
          <Chip label="Nháp" active={status === 'draft'} onPress={() => setStatus('draft')} />
          <Chip label="Công khai" active={status === 'published'} onPress={() => setStatus('published')} />
        </View>
        <PrimaryButton
          title={save.isPending ? 'Đang lưu…' : 'Lưu khóa học'}
          disabled={title.trim().length < 3 || save.isPending}
          onPress={() => save.mutate()}
        />
      </Card>

      <SectionTitle>Bài học ({lessons.length})</SectionTitle>
      {lessons.length === 0 ? (
        <EmptyState message="Khóa chưa có bài học nào." />
      ) : (
        lessons.map((lesson) => (
          <Card key={lesson.id}>
            <Text style={styles.cardTitle}>{typeof lesson.title === 'string' ? formatInlineTexForNativeText(lesson.title) : lesson.title}</Text>
            <Text style={styles.muted}>
              {lesson.durationMinutes} phút · {lesson.questions.length} câu luyện
              {lesson.hasVideo ? ' · Có video' : ''}
            </Text>
            {lesson.summary ? <Text style={styles.muted}>{lesson.summary}</Text> : null}
            <View style={styles.btnRow}>
              <SmallButton
                label={questionLessonId === lesson.id ? 'Đang thêm câu cho bài này' : 'Thêm câu luyện'}
                onPress={() => setQuestionLessonId(lesson.id)}
              />
              <SmallButton
                label="Xóa bài"
                danger
                disabled={removeLesson.isPending}
                onPress={() =>
                  Alert.alert('Xóa bài học?', `Xóa hẳn bài “${lesson.title}”?`, [
                    { text: 'Hủy', style: 'cancel' },
                    { text: 'Xóa', style: 'destructive', onPress: () => removeLesson.mutate(lesson.id) },
                  ])
                }
              />
            </View>
          </Card>
        ))
      )}

      {questionLessonId !== null ? (
        <Card>
          <Text style={styles.cardTitle}>
            Thêm câu luyện: {lessons.find((l) => l.id === questionLessonId)?.title ?? ''}
          </Text>
          <Field label="Câu hỏi" value={prompt} onChangeText={setPrompt} multiline />
          {options.map((option, index) => (
            <Field
              key={index}
              label={`Phương án ${'ABCD'[index]}`}
              value={option}
              onChangeText={(value) =>
                setOptions((prev) => prev.map((o, i) => (i === index ? value : o)))
              }
            />
          ))}
          <Text style={styles.fieldLabel}>Đáp án đúng</Text>
          <View style={styles.chipRow}>
            {[0, 1, 2, 3].map((index) => (
              <Chip
                key={index}
                label={'ABCD'[index]}
                active={correctIndex === index}
                onPress={() => setCorrectIndex(index)}
              />
            ))}
          </View>
          <Field label="Lời giải thích" value={explanation} onChangeText={setExplanation} multiline />
          <Field label="Chủ đề" value={topic} onChangeText={setTopic} />
          <PrimaryButton
            title={createQuestion.isPending ? 'Đang thêm…' : 'Thêm câu hỏi'}
            disabled={!questionValid || createQuestion.isPending}
            onPress={() => createQuestion.mutate()}
          />
        </Card>
      ) : null}

      <Card>
        <Text style={styles.cardTitle}>Thêm bài học</Text>
        <Field label="Tên bài" value={lessonTitle} onChangeText={setLessonTitle} />
        <Field label="Tóm tắt" value={lessonSummary} onChangeText={setLessonSummary} multiline />
        <Field label="Thời lượng (phút)" value={lessonDuration} onChangeText={setLessonDuration} keyboardType="number-pad" />
        <Field
          label="Link video (không bắt buộc)"
          value={lessonVideoUrl}
          onChangeText={setLessonVideoUrl}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="YouTube hoặc MP4"
        />
        <PrimaryButton
          title={createLesson.isPending ? 'Đang thêm…' : 'Thêm bài học'}
          disabled={lessonTitle.trim().length < 3 || createLesson.isPending}
          onPress={() => createLesson.mutate()}
        />
      </Card>

      <SectionTitle>Mã kích hoạt</SectionTitle>
      <Card>
        <Text style={styles.muted}>
          Đã ghi danh: {codes.data?.enrolledCount ?? 0} học sinh · {codes.data?.codes.length ?? 0} mã
        </Text>
        <Field label="Số mã muốn tạo (1–50)" value={codeCount} onChangeText={setCodeCount} keyboardType="number-pad" />
        <PrimaryButton
          title={createCodes.isPending ? 'Đang tạo…' : 'Tạo mã kích hoạt'}
          disabled={createCodes.isPending}
          onPress={() => createCodes.mutate()}
        />
        {newCodes.length > 0 ? (
          <>
            <Text style={styles.fieldLabel}>Mã vừa tạo (gửi cho học sinh):</Text>
            {newCodes.map((code) => (
              <Text key={code} selectable style={styles.codeText}>
                {code}
              </Text>
            ))}
          </>
        ) : null}
      </Card>
      {codes.isPending ? (
        <LoadingState />
      ) : codes.isError ? (
        <ErrorState message={errorMessage(codes.error)} onRetry={() => void codes.refetch()} />
      ) : codes.data.codes.length === 0 ? (
        <EmptyState message="Chưa có mã kích hoạt nào." />
      ) : (
        codes.data.codes.map((code) => (
          <Card key={code.id}>
            <View style={styles.rowBetween}>
              <Text selectable style={styles.codeText}>
                {code.code}
              </Text>
              <Text style={styles.muted}>
                {code.status === 'used'
                  ? `Đã dùng${code.usedByName ? ` · ${code.usedByName}` : ''}`
                  : code.status === 'disabled'
                    ? 'Đã tắt'
                    : 'Chưa dùng'}
              </Text>
            </View>
            {code.status !== 'used' ? (
              <View style={styles.rowBetween}>
                <Text style={styles.rowLabel}>{code.status === 'disabled' ? 'Mã đang tắt' : 'Mã đang bật'}</Text>
                <Switch
                  value={code.status !== 'disabled'}
                  disabled={toggleCode.isPending}
                  onValueChange={(enabled) => toggleCode.mutate({ id: code.id, disabled: !enabled })}
                  trackColor={{ true: ACCENT }}
                />
              </View>
            ) : null}
          </Card>
        ))
      )}

      <Pressable
        disabled={removeCourse.isPending}
        onPress={() =>
          Alert.alert('Xóa khóa học?', 'Xóa hẳn khóa này cùng bài học và mã kích hoạt?', [
            { text: 'Hủy', style: 'cancel' },
            { text: 'Xóa khóa', style: 'destructive', onPress: () => removeCourse.mutate() },
          ])
        }
        style={({ pressed }) => [styles.dangerBtn, pressed && styles.pressed]}
        accessibilityRole="button"
      >
        <Text style={styles.dangerText}>{removeCourse.isPending ? 'Đang xóa…' : 'Xóa khóa học'}</Text>
      </Pressable>
      {teacherAuth?.kind === 'owner' ? <MobileTeacherExamPackStudio courseId={courseId} creds={teacherAuth.creds} /> : null}
    </Screen>
  );
}

function SmallButton({
  label,
  onPress,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.smallBtn,
        danger && styles.smallBtnDanger,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={[styles.smallBtnText, danger && styles.smallBtnTextDanger]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420' },
  muted: { fontSize: 14, color: '#5a665e' },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: '#33413a' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLabel: { flex: 1, fontSize: 15, color: '#1c2420' },
  codeText: { fontSize: 16, fontWeight: '800', color: ACCENT },
  smallBtn: {
    borderWidth: 1.5,
    borderColor: ACCENT,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  smallBtnDanger: { borderColor: '#c0392b' },
  smallBtnText: { color: ACCENT, fontSize: 14, fontWeight: '700' },
  smallBtnTextDanger: { color: '#c0392b' },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.85 },
  dangerBtn: {
    borderWidth: 1.5,
    borderColor: '#c0392b',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  dangerText: { color: '#c0392b', fontSize: 15, fontWeight: '700' },
});

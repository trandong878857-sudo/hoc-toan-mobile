import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AdaptiveWrongHelp } from '../../../components/AdaptiveWrongHelp';
import { CasioHeaderButton } from '../../../components/CasioBottomSheet';
import { MathContent, type MathSection } from '../../../components/MathContent';
import { VideoPlayer } from '../../../components/VideoPlayer';
import {
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../../components/ui';
import {
  getCourse,
  submitQuiz,
  type CourseDetailResponse,
  type SubmitQuizResult,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatRatio } from '../../../lib/formatters';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

// Bài học: video + câu luyện trong MỘT WebView MathContent. Nạp lại chi tiết
// khóa (theo courseId) để lấy videoUrl ký mới và danh sách câu hỏi.
export default function LessonScreen() {
  const { id, courseId: courseIdParam } = useLocalSearchParams<{ id: string; courseId?: string }>();
  const lessonId = Number(id);
  const courseId = Number(courseIdParam);
  const { token, student } = useAuth();
  const queryClient = useQueryClient();

  // Gắn state theo lessonId để chuyển bài không lẫn đáp án/kết quả bài cũ.
  const [quizState, setQuizState] = useState<{
    lessonId: number;
    answers: number[];
    result: SubmitQuizResult | null;
  }>({ lessonId, answers: [], result: null });
  const answers = useMemo(
    () => (quizState.lessonId === lessonId ? quizState.answers : []),
    [quizState, lessonId],
  );
  const result = quizState.lessonId === lessonId ? quizState.result : null;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const lastPickAt = useRef(Date.now());
  const timePerQuestion = useRef<number[]>([]);

  const course = useQuery({
    queryKey: queryKeys.course(student?.id, courseId),
    queryFn: ({ signal }) => getCourse(courseId, token as string, signal),
    enabled: Boolean(token) && Number.isFinite(courseId) && courseId > 0,
    ...QUERY_PRESETS.signedMedia,
  });

  const lesson = useMemo(
    () => course.data?.lessons.find((item) => item.id === lessonId) ?? null,
    [course.data, lessonId],
  );
  const questions = useMemo(
    () => [...(lesson?.questions ?? [])].sort((a, b) => a.position - b.position),
    [lesson],
  );

  // answers thưa theo chỉ số câu; thiếu = bỏ trống (-1 khi nộp).
  const submit = useMutation({
    mutationFn: () =>
      submitQuiz(
        token as string,
        lessonId,
        questions.map((_, index) => answers[index] ?? -1),
        questions.map((_, index) => timePerQuestion.current[index] ?? 0),
      ),
    retry: false,
    onSuccess: (data) => {
      setQuizState((prev) => ({ lessonId, answers: prev.answers, result: data }));
      setSubmitError(null);
      // Ghi lượt làm vào cache tại chỗ, KHÔNG refetch khóa: URL ký video mới
      // sẽ làm VideoPlayer nạp lại từ đầu.
      queryClient.setQueryData<CourseDetailResponse>(
        queryKeys.course(student?.id, courseId),
        (prev) =>
          prev
            ? {
                ...prev,
                quizAttempts: [
                  ...prev.quizAttempts,
                  {
                    lessonId,
                    score: data.score,
                    total: data.total,
                    createdAt: new Date().toISOString(),
                  },
                ],
              }
            : prev,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
      void queryClient.invalidateQueries({ queryKey: ['adaptiveMastery', student?.id] });
    },
    onError: (err) => setSubmitError(errorMessage(err)),
  });

  const sections = useMemo<MathSection[]>(() => {
    const resultByQuestion = new Map((result?.results ?? []).map((r) => [r.questionId, r]));
    return questions.map((question, index) => {
      const graded = resultByQuestion.get(question.id);
      return {
        id: String(index),
        badge: `Câu ${index + 1}`,
        tex: question.prompt,
        options: question.options,
        selectedIndex: answers[index] !== undefined && answers[index] >= 0 ? answers[index] : null,
        correctIndex: graded ? graded.correctIndex : null,
        explanationTex: graded?.explanation || undefined,
      };
    });
  }, [questions, answers, result]);

  if (!Number.isFinite(courseId) || courseId <= 0) {
    return (
      <Screen header>
        <EmptyState message="Thiếu thông tin khóa học. Hãy mở bài từ trang khóa học." />
        <PrimaryButton title="Về danh sách khóa học" onPress={() => router.replace('/(app)/(tabs)/courses')} />
      </Screen>
    );
  }
  if (course.isPending) {
    return (
      <Screen header>
        <LoadingState />
      </Screen>
    );
  }
  if (course.isError || !course.data) {
    return (
      <Screen header>
        <ErrorState message={errorMessage(course.error)} onRetry={() => void course.refetch()} />
      </Screen>
    );
  }
  if (course.data.locked) {
    return (
      <Screen header>
        <EmptyState message="Khóa học chưa mở. Nhập mã kích hoạt giáo viên đã cấp để học bài này." />
        <PrimaryButton title="Về khóa học" onPress={() => router.replace(`/(app)/course/${courseId}`)} />
      </Screen>
    );
  }
  if (!lesson) {
    return (
      <Screen header>
        <EmptyState message="Không tìm thấy bài học." />
      </Screen>
    );
  }

  const answeredCount = answers.filter((value) => value >= 0).length;

  return (
    <Screen header>
      <Text style={styles.title}>{typeof lesson.title === 'string' ? formatInlineTexForNativeText(lesson.title) : lesson.title}</Text>
      {lesson.summary ? <Text style={styles.meta}>{lesson.summary}</Text> : null}

      <VideoPlayer
        url={lesson.videoUrl}
        onRefreshUrl={async () => {
          const fresh = await course.refetch();
          return fresh.data?.lessons.find((item) => item.id === lessonId)?.videoUrl ?? null;
        }}
      />

      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <SectionTitle>Câu luyện</SectionTitle>
        <CasioHeaderButton compact />
      </View>
      {questions.length === 0 ? (
        <EmptyState message="Bài này chưa có câu luyện." />
      ) : (
        <>
          {result ? (
            <Card>
              <Text style={styles.scoreText}>
                Đúng {formatRatio(result.score, result.total)} câu
              </Text>
            </Card>
          ) : null}
          <MathContent
            sections={sections}
            autoHeight
            onSelectOption={(sectionId, optionIndex) => {
              if (result || submit.isPending) return;
              const index = Number(sectionId);
              const now = Date.now();
              timePerQuestion.current[index] = now - lastPickAt.current;
              lastPickAt.current = now;
              setQuizState((prev) => {
                const next = [...(prev.lessonId === lessonId ? prev.answers : [])];
                next[index] = optionIndex;
                return { lessonId, answers: next, result: null };
              });
            }}
          />
          {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}
          {result ? (
            <>
              {result.results
                .map((item, idx) => ({ item, idx }))
                .filter(({ item }) => !item.correct && item.adaptive)
                .map(({ item, idx }) => (
                  <AdaptiveWrongHelp
                    key={item.questionId}
                    questionId={item.questionId}
                    questionLabel={`Câu ${idx + 1}`}
                    questionPromptTex={questions.find((q) => q.id === item.questionId)?.prompt}
                    adaptive={item.adaptive}
                  />
                ))}
              <PrimaryButton
                title="Làm lại"
                onPress={() => {
                  setQuizState({ lessonId, answers: [], result: null });
                  timePerQuestion.current = [];
                  lastPickAt.current = Date.now();
                  setSubmitError(null);
                }}
              />
            </>
          ) : (
            <PrimaryButton
              title={
                submit.isPending
                  ? 'Đang chấm…'
                  : `Nộp bài (${answeredCount}/${questions.length} câu)`
              }
              loading={submit.isPending}
              disabled={submit.isPending}
              onPress={() => submit.mutate()}
            />
          )}
        </>
      )}
      <View style={styles.bottomPad} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '800', color: '#0B6B4F' },
  meta: { fontSize: 14, color: '#5a665e' },
  scoreText: { fontSize: 17, fontWeight: '800', color: '#0B6B4F', textAlign: 'center' },
  errorText: { fontSize: 14, color: '#c0392b' },
  bottomPad: { height: 12 },
});

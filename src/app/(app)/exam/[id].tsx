import { useQuery } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import {
  Alert,
  StyleSheet,
  Text,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { CasioHeaderButton } from '../../../components/CasioBottomSheet';
import { MathContent, type MathSection } from '../../../components/MathContent';
import { ScrollToTopButton } from '../../../components/ScrollToTopButton';
import { StudentPlusModal, useStudentPlusStatus } from '../../../components/StudentPlusModal';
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
  getExamLibraryItem,
  getOrCreateSelfServiceExamLink,
  type ExamLibraryQuestion,
  type ExamQuestionType,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

const TYPE_LABELS: Record<ExamQuestionType, string> = {
  multiple_choice: 'Trắc nghiệm',
  true_false: 'Đúng/Sai',
  short_answer: 'Trả lời ngắn',
  essay: 'Tự luận',
};

const STATEMENT_LABELS = ['a', 'b', 'c', 'd', 'e', 'f'];

// Xem trước đề dài: chia thành cụm 5 câu, mỗi cụm một Card + MathContent
// (một WebView) riêng. Một WebView autoHeight cho cả đề 20+ câu cao hàng
// chục nghìn px làm Android trắng trang khi cuộn (giới hạn texture tiling)
// và render lại toàn bộ mỗi lần đổi; cụm nhỏ giữ mỗi WebView thấp. Đánh đổi:
// nhiều WebView tốn bộ nhớ hơn, vẫn có thể chớp nhẹ khi các cụm đo lại
// chiều cao lần đầu.
const PREVIEW_CHUNK_SIZE = 5;

// Đề chung (sharedStemTex) chỉ in một lần cho chuỗi câu liên tiếp dùng chung,
// tránh lặp lại đoạn văn dài trước từng câu khi xem trước cả đề.
function buildPreviewSections(questions: ExamLibraryQuestion[]): MathSection[] {
  let lastStem = '';
  return questions.map((q, index) => {
    const stem = q.sharedStemTex?.trim() ?? '';
    const showStem = stem.length > 0 && stem !== lastStem;
    lastStem = stem;
    let tex = showStem ? `${stem}\n\n${q.promptTex}` : q.promptTex;
    // Câu Đúng/Sai: các ý a–d là phát biểu, in trong đề chứ không phải
    // phương án A–D để chọn.
    if (q.questionType === 'true_false' && q.options.length > 0) {
      const statements = q.options
        .map((opt, i) => `${STATEMENT_LABELS[i] ?? i + 1}) ${opt}`)
        .join('\n\n');
      tex = `${tex}\n\n${statements}`;
    }
    const badge = q.section
      ? `${q.section} · Câu ${index + 1}`
      : `Câu ${index + 1} · ${TYPE_LABELS[q.questionType]}`;
    return {
      id: String(q.id),
      tex,
      badge,
      options: q.questionType === 'multiple_choice' ? q.options : undefined,
    };
  });
}

// Chi tiết đề thư viện: thông tin đề, số câu theo loại, xem trước toàn bộ
// câu hỏi (đáp án ẩn với học sinh) và nút Làm bài qua link tự phục vụ.
export default function ExamDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token, student } = useAuth();
  const examId = Number(id);
  const [starting, setStarting] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusReason, setPlusReason] = useState('');
  const plusStatus = useStudentPlusStatus(Boolean(token));
  // Nút lên đầu trang: hiện khi đã cuộn xuống quá ~600px.
  const [showScrollTop, setShowScrollTop] = useState(false);
  const showScrollTopRef = useRef(false);
  const scrollRef = useRef<ScrollViewInstance | null>(null);

  const detail = useQuery({
    queryKey: queryKeys.examLibraryItem(student?.id, examId),
    queryFn: ({ signal }) => getExamLibraryItem(examId, token as string, signal),
    enabled: Boolean(token) && Number.isFinite(examId) && examId > 0,
    ...QUERY_PRESETS.heavyExamDetail,
  });

  const questions = useMemo(() => detail.data?.questions ?? [], [detail.data]);
  const sections = useMemo(() => buildPreviewSections(questions), [questions]);
  const sectionChunks = useMemo(() => {
    const chunks: MathSection[][] = [];
    for (let i = 0; i < sections.length; i += PREVIEW_CHUNK_SIZE) {
      chunks.push(sections.slice(i, i + PREVIEW_CHUNK_SIZE));
    }
    return chunks;
  }, [sections]);
  const counts = useMemo(() => {
    const byType = new Map<ExamQuestionType, number>();
    for (const q of questions) byType.set(q.questionType, (byType.get(q.questionType) ?? 0) + 1);
    return [...byType.entries()];
  }, [questions]);

  if (!Number.isFinite(examId) || examId <= 0) {
    return (
      <Screen header>
        <EmptyState message="Đề không hợp lệ." />
      </Screen>
    );
  }
  if (detail.isPending) {
    return (
      <Screen header>
        <LoadingState />
      </Screen>
    );
  }
  if (detail.isError) {
    return (
      <Screen header>
        <ErrorState
          message={`Chưa tải được đề. ${errorMessage(detail.error)}`}
          onRetry={() => void detail.refetch()}
        />
      </Screen>
    );
  }

  const exam = detail.data.exam;
  if (!exam) {
    return (
      <Screen header>
        <EmptyState message="Không tìm thấy đề này." />
      </Screen>
    );
  }

  const meta = [exam.examType, exam.school, exam.province, exam.schoolYear]
    .filter((part) => part && part.trim().length > 0)
    .join(' · ');
  const countLine = [
    `${questions.length} câu`,
    ...counts.map(([type, n]) => `${n} ${TYPE_LABELS[type].toLowerCase()}`),
  ].join(' · ');

  const startExam = async (skipQuotaCheck = false) => {
    if (starting) return;
    const ps = plusStatus.data;
    if (
      !skipQuotaCheck &&
      ps &&
      ps.billingEnabled &&
      !ps.isPlus &&
      ps.quotasToday.selfExamsStarted >= ps.limits.freeExamsPerDay
    ) {
      setPlusReason(
        `Hôm nay em đã dùng hết ${ps.limits.freeExamsPerDay} lượt tự luyện đề miễn phí trong Thư viện. Nâng cấp Học Tốt Plus để luyện không giới hạn, hoặc hẹn ngày mai tiếp tục miễn phí nhé!`,
      );
      setPlusOpen(true);
      return;
    }
    setStarting(true);
    try {
      const link = await getOrCreateSelfServiceExamLink(examId);
      router.push(`/(app)/exam/take/${encodeURIComponent(link.token)}`);
    } catch (err) {
      Alert.alert('Chưa mở được bài làm', errorMessage(err));
    } finally {
      setStarting(false);
    }
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const visible = e.nativeEvent.contentOffset.y > 600;
    // Chỉ setState khi đổi trạng thái, tránh render lại theo từng sự kiện cuộn.
    if (visible !== showScrollTopRef.current) {
      showScrollTopRef.current = visible;
      setShowScrollTop(visible);
    }
  };

  // View flex:1 bọc ngoài để nút lên đầu trang nổi NGOÀI ScrollView của
  // Screen (không cuộn theo nội dung), neo góc dưới phải.
  return (
    <View style={styles.flex}>
      <Screen header onScroll={onScroll} scrollRef={scrollRef}>
        <Card>
          <Text style={styles.title}>{typeof exam.title === 'string' ? formatInlineTexForNativeText(exam.title) : exam.title}</Text>
          {meta ? <Text style={styles.meta}>{meta}</Text> : null}
          <Text style={styles.meta}>{countLine}</Text>
        </Card>

        <PrimaryButton
          title={starting ? 'Đang mở…' : 'Làm bài'}
          loading={starting}
          onPress={() => void startExam()}
          disabled={starting || questions.length === 0}
        />

        <View style={styles.sectionHeaderRow}>
          <SectionTitle>Xem trước đề</SectionTitle>
          <CasioHeaderButton compact />
        </View>
        {questions.length === 0 ? (
          <EmptyState message="Đề chưa có câu hỏi." />
        ) : (
          sectionChunks.map((chunk) => (
            <Card key={chunk[0]?.id ?? chunk.length}>
              <MathContent sections={chunk} autoHeight />
            </Card>
          ))
        )}
      </Screen>
      <ScrollToTopButton
        visible={showScrollTop}
        onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })}
      />
      <StudentPlusModal
        visible={plusOpen}
        reason={plusReason}
        onClose={() => setPlusOpen(false)}
        onUpgraded={() => {
          setPlusOpen(false);
          void startExam(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontSize: 20, fontWeight: '800', color: '#1c2420' },
  meta: { fontSize: 14, color: '#5a665e' },
});

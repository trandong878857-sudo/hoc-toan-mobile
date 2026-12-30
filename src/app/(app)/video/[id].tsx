import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MathContent } from '../../../components/MathContent';
import { formatVideoSec, SolutionStepTutor } from '../../../components/SolutionStepTutor';
import { StudentFeedbackButton } from '../../../components/StudentFeedbackButton';
import { VideoPlayer, type VideoPlayerHandle } from '../../../components/VideoPlayer';
import {
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../../components/ui';
import {
  getMyVideoMarks,
  queryVideoCatalogMobile,
  recordVideoProgress,
  setVideoMark,
  toSolutionVideoFromCatalogItem,
  type SolutionVideo,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

const VIDEO_KIND_LABELS: Record<SolutionVideo['kind'], string> = {
  solution: 'Chữa bài',
  lesson: 'Bài giảng',
  exam_prep: 'Ôn thi',
  vact: 'V-ACT',
  hsca: 'H-SCA (ĐHSP)',
  sat: 'Digital SAT',
};

// Chi tiết video: nạp lại danh sách để URL ký còn tươi; ghi tiến độ đúng
// 1 lần khi bắt đầu xem và 1 lần khi xem xong (mỗi lần gọi tăng watchCount).
export default function VideoDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const videoId = Number(id);
  const { token, student } = useAuth();
  const queryClient = useQueryClient();
  const startedRef = useRef(false);
  const completedRef = useRef(false);
  const playerRef = useRef<VideoPlayerHandle | null>(null);
  const [completed, setCompleted] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [tutorOpen, setTutorOpen] = useState(false);
  const [tutorTimestampSec, setTutorTimestampSec] = useState(0);

  const detailQueryKey = ['solutionVideoDetailK7', videoId, Boolean(token)] as const;
  const videos = useQuery({
    queryKey: detailQueryKey,
    queryFn: async ({ signal }) => {
      const res = await queryVideoCatalogMobile(
        {
          videoId,
          limit: 12,
          sessionToken: token || undefined,
        },
        signal,
      );
      const hit = res.items.find((it) => it.cardKind === 'solution_video' && it.id === videoId);
      return { video: hit ? toSolutionVideoFromCatalogItem(hit) : null };
    },
    enabled: Number.isFinite(videoId) && videoId > 0,
    ...QUERY_PRESETS.signedMedia,
  });
  const marks = useQuery({
    queryKey: queryKeys.videoMarks(student?.id),
    queryFn: ({ signal }) => getMyVideoMarks(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const video = videos.data?.video ?? null;
  const mark = marks.data?.marks.find((item) => item.videoId === videoId);
  const liked = mark?.liked ?? false;
  const saved = mark?.saved ?? false;

  const toggleMark = useMutation({
    mutationFn: (patch: { liked?: boolean; saved?: boolean }) =>
      setVideoMark(token as string, videoId, patch),
    retry: false,
    onSuccess: (data) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.videoMarks(student?.id) });
      // Cập nhật likeCount tại chỗ, KHÔNG refetch danh sách: URL ký mới sẽ
      // làm VideoPlayer nạp lại video từ đầu.
      queryClient.setQueryData<{ video: SolutionVideo | null }>(detailQueryKey, (prev) =>
        prev && prev.video
          ? { video: { ...prev.video, likeCount: data.likeCount } }
          : prev,
      );
    },
  });

  const complete = useMutation({
    mutationFn: () => recordVideoProgress(token as string, videoId, true),
    retry: false,
    onSuccess: () => setCompleted(true),
    onError: () => {
      completedRef.current = false;
    },
  });

  const markCompleted = () => {
    if (!token || completedRef.current || complete.isPending) return;
    completedRef.current = true;
    complete.mutate();
  };

  if (videos.isPending) {
    return (
      <Screen header>
        <LoadingState />
      </Screen>
    );
  }
  if (videos.isError) {
    return (
      <Screen header>
        <ErrorState message={errorMessage(videos.error)} onRetry={() => void videos.refetch()} />
      </Screen>
    );
  }
  if (!video) {
    return (
      <Screen header>
        <EmptyState message="Không tìm thấy video." />
      </Screen>
    );
  }

  return (
    <Screen header>
      <Text style={styles.title}>{typeof video.title === 'string' ? formatInlineTexForNativeText(video.title) : video.title}</Text>
      <Text style={styles.meta}>
        {[VIDEO_KIND_LABELS[video.kind], video.track, `${video.likeCount} lượt thích`]
          .filter(Boolean)
          .join(' · ')}
      </Text>

      <VideoPlayer
        ref={playerRef}
        url={video.url}
        onRefreshUrl={async () => {
          const fresh = await videos.refetch();
          return fresh.data?.video?.url ?? null;
        }}
        onFirstPlay={() => {
          if (!token || startedRef.current) return;
          startedRef.current = true;
          void recordVideoProgress(token, videoId, false).catch(() => undefined);
        }}
        onTimeUpdate={setCurrentSec}
        onEnded={markCompleted}
      />

      {token ? (
        <View style={styles.tutorWrap}>
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              const sec = playerRef.current?.pauseAndGetTime() ?? currentSec;
              setTutorTimestampSec(sec);
              setTutorOpen(true);
            }}
            style={({ pressed }) => [styles.askVideoBtn, pressed && styles.pressed]}
          >
            <Text style={styles.askVideoBtnText}>
              🙋 Chưa hiểu khúc này? Hỏi Trợ giảng
              {currentSec > 0 ? ` [${formatVideoSec(currentSec)}]` : ''}
            </Text>
          </Pressable>
          {tutorOpen ? (
            <SolutionStepTutor
              targetKind="video"
              targetId={video.id}
              videoTimestampSec={tutorTimestampSec}
              defaultExpanded
              onClose={() => setTutorOpen(false)}
            />
          ) : null}
        </View>
      ) : null}

      <View style={[styles.row, { flexWrap: 'wrap', alignItems: 'center' }]}>
        <Chip
          label={liked ? 'Đã thích' : 'Thích'}
          active={liked}
          onPress={() => {
            if (!toggleMark.isPending) toggleMark.mutate({ liked: !liked });
          }}
        />
        <Chip
          label={saved ? 'Đã lưu' : 'Lưu'}
          active={saved}
          onPress={() => {
            if (!toggleMark.isPending) toggleMark.mutate({ saved: !saved });
          }}
        />
        <StudentFeedbackButton
          targetKind="solution_video"
          targetId={video.id}
          defaultCategory="video_issue"
          compact
        />
      </View>
      {toggleMark.isError ? (
        <Text style={styles.errorText}>{errorMessage(toggleMark.error)}</Text>
      ) : null}

      {video.summary ? <Text style={styles.summary}>{video.summary}</Text> : null}

      {video.questionTex?.trim() ? (
        <>
          <SectionTitle>Đề bài</SectionTitle>
          <MathContent tex={video.questionTex} autoHeight />
        </>
      ) : null}

      <PrimaryButton
        title={completed ? 'Đã xem xong' : complete.isPending ? 'Đang ghi…' : 'Đã xem xong'}
        disabled={completed || complete.isPending}
        onPress={markCompleted}
      />
      {complete.isError ? (
        <Text style={styles.errorText}>{errorMessage(complete.error)}</Text>
      ) : null}
      <View style={styles.bottomPad} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 20, fontWeight: '800', color: '#0B6B4F' },
  meta: { fontSize: 14, color: '#5a665e' },
  summary: { fontSize: 15, color: '#33413a', lineHeight: 22 },
  row: { flexDirection: 'row', gap: 8 },
  errorText: { fontSize: 14, color: '#c0392b' },
  tutorWrap: { gap: 4 },
  askVideoBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#e7f2ec',
    borderWidth: 1,
    borderColor: '#9ac7b0',
  },
  askVideoBtnText: { fontSize: 13.5, fontWeight: '700', color: '#0B6B4F' },
  pressed: { opacity: 0.75 },
  bottomPad: { height: 12 },
});

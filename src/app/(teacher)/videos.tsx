import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { CasioTwinVideoCard } from '../../components/CasioSkillComponents';
import { VideoPlayer } from '../../components/VideoPlayer';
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
} from '../../components/ui';
import {
  deleteSolutionVideo,
  listSolutionVideosTeacher,
  saveSolutionVideo,
  type SolutionVideo,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';

const KIND_OPTIONS: { value: SolutionVideo['kind']; label: string }[] = [
  { value: 'solution', label: 'Chữa bài' },
  { value: 'lesson', label: 'Bài giảng' },
  { value: 'exam_prep', label: 'Ôn thi' },
  { value: 'vact', label: 'V-ACT' },
];

// Kho video: danh sách, xem thử, thêm/sửa/xóa video bằng link.
export default function TeacherVideosScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const [editingId, setEditingId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<SolutionVideo['kind']>('solution');
  const [videoUrl, setVideoUrl] = useState('');
  const [summary, setSummary] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [playingId, setPlayingId] = useState<number | null>(null);
  const [playingCourseLessonId, setPlayingCourseLessonId] = useState<number | null>(null);
  const [categoryTab, setCategoryTab] = useState<'all' | 'casio' | 'solution' | 'lesson'>('all');
  // Giữ nguyên các trường không sửa trên mobile để không bị xóa khi lưu.
  const [keptFields, setKeptFields] = useState<{ track: string; questionTex: string; bankQuestionId: number | null }>({ track: '', questionTex: '', bankQuestionId: null });

  const videos = useQuery({
    queryKey: ['teacherVideos', scope],
    queryFn: ({ signal }) => listSolutionVideosTeacher(teacherToken, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 60_000,
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['teacherVideos', scope] });
  const onError = (titleText: string) => (err: unknown) => Alert.alert(titleText, errorMessage(err));

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setKind('solution');
    setVideoUrl('');
    setSummary('');
    setVisibility('public');
    setKeptFields({ track: '', questionTex: '', bankQuestionId: null });
  };

  const save = useMutation({
    mutationFn: () =>
      saveSolutionVideo(creds, {
        id: editingId ?? undefined,
        title: title.trim(),
        kind,
        summary: summary.trim(),
        visibility,
        track: keptFields.track,
        questionTex: keptFields.questionTex,
        bankQuestionId: keptFields.bankQuestionId,
        videoUrl: videoUrl.trim() || undefined,
      }),
    onSuccess: async () => {
      resetForm();
      await invalidate();
      Alert.alert('Đã lưu video', 'Kho video đã được cập nhật.');
    },
    onError: onError('Chưa lưu được video'),
  });
  const remove = useMutation({
    mutationFn: (id: number) => deleteSolutionVideo(creds, id),
    onSuccess: invalidate,
    onError: onError('Chưa xóa được video'),
  });

  const startEdit = (video: SolutionVideo) => {
    setEditingId(video.id);
    setTitle(video.title);
    setKind(video.kind);
    setSummary(video.summary);
    setVisibility(video.visibility);
    // URL hiện tại có thể là link ký hết hạn — để trống nghĩa là giữ nguyên.
    setVideoUrl('');
    setKeptFields({ track: video.track, questionTex: video.questionTex, bankQuestionId: video.bankQuestionId });
  };

  if (!teacherAuth) {
    return (
      <Screen header keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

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

  const filteredSol = solList.filter((v) => {
    if (categoryTab === 'casio') return false;
    if (categoryTab === 'solution') return v.kind === 'solution';
    if (categoryTab === 'lesson') return v.kind !== 'solution';
    return true;
  });
  const showCasio = categoryTab === 'all' || categoryTab === 'casio';
  const showCourseLessons = categoryTab === 'all' || categoryTab === 'lesson';
  const hasAnyVisible =
    (showCasio && casioList.length > 0) ||
    (showCourseLessons && courseLessonList.length > 0) ||
    filteredSol.length > 0;

  return (
    <Screen
      header
      keyboard
      refreshing={videos.isRefetching}
      onRefresh={() => void videos.refetch()}
    >
      <SectionTitle>Kho video ({totalVideoCount})</SectionTitle>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 4 }}>
        <Chip label={`Tất cả (${totalVideoCount})`} active={categoryTab === 'all'} onPress={() => setCategoryTab('all')} />
        <Chip label={`🧮 Casio 580 & 880 (${casioClipCount})`} active={categoryTab === 'casio'} onPress={() => setCategoryTab('casio')} />
        <Chip label={`📝 Bài giải (${solutionCount})`} active={categoryTab === 'solution'} onPress={() => setCategoryTab('solution')} />
        <Chip label={`📘 Bài học (${lessonCount})`} active={categoryTab === 'lesson'} onPress={() => setCategoryTab('lesson')} />
      </ScrollView>

      {videos.isPending ? (
        <LoadingState />
      ) : videos.isError ? (
        <ErrorState message={errorMessage(videos.error)} onRetry={() => void videos.refetch()} />
      ) : !hasAnyVisible ? (
        <EmptyState message="Chưa có video nào trong mục này." />
      ) : (
        <View style={{ gap: 12 }}>
          {showCasio && casioList.length > 0 ? (
            <View style={{ gap: 10 }}>
              <Text style={styles.fieldLabel}>🧮 Chuyên đề bấm máy Casio ({casioList.length} cặp 580/880)</Text>
              {casioList.map((item) => (
                <CasioTwinVideoCard key={item.code} item={item} />
              ))}
            </View>
          ) : null}

          {showCourseLessons && courseLessonList.length > 0 ? (
            <View style={{ gap: 10 }}>
              <Text style={styles.fieldLabel}>📘 Video bài giảng Khóa học ({courseLessonList.length})</Text>
              {courseLessonList.map((lv) => (
                <Card key={`t-course-lv-${lv.id}`}>
                  <Text style={styles.cardTitle}>{lv.title}</Text>
                  <Text style={styles.muted}>{lv.grade} · {lv.courseTitle}</Text>
                  {lv.summary ? <Text style={styles.muted}>{lv.summary}</Text> : null}
                  {playingCourseLessonId === lv.id ? <VideoPlayer url={lv.url} /> : null}
                  <View style={styles.btnRow}>
                    <SmallButton
                      label={playingCourseLessonId === lv.id ? 'Đóng video' : 'Xem video'}
                      onPress={() => setPlayingCourseLessonId(playingCourseLessonId === lv.id ? null : lv.id)}
                    />
                  </View>
                </Card>
              ))}
            </View>
          ) : null}

          {filteredSol.map((video) => (
            <Card key={video.id}>
              <Text style={styles.cardTitle}>{video.title}</Text>
              <Text style={styles.muted}>
                {KIND_OPTIONS.find((k) => k.value === video.kind)?.label ?? video.kind}
                {video.lessonTitle ? ` · ${video.lessonTitle}` : ''}
                {video.visibility === 'private' ? ' · Riêng tư' : ' · Công khai'}
                {video.likeCount > 0 ? ` · ${video.likeCount} lượt thích` : ''}
              </Text>
              {video.summary ? <Text style={styles.muted}>{video.summary}</Text> : null}
              {playingId === video.id && video.url ? <VideoPlayer url={video.url} /> : null}
              <View style={styles.btnRow}>
                {video.url ? (
                  <SmallButton
                    label={playingId === video.id ? 'Đóng video' : 'Xem video'}
                    onPress={() => setPlayingId(playingId === video.id ? null : video.id)}
                  />
                ) : null}
                <SmallButton label="Sửa" onPress={() => startEdit(video)} />
                <SmallButton
                  label="Xóa"
                  danger
                  disabled={remove.isPending}
                  onPress={() =>
                    Alert.alert('Xóa video?', `Xóa hẳn video “${video.title}”?`, [
                      { text: 'Hủy', style: 'cancel' },
                      { text: 'Xóa', style: 'destructive', onPress: () => remove.mutate(video.id) },
                    ])
                  }
                />
              </View>
            </Card>
          ))}
        </View>
      )}

      <SectionTitle>{editingId ? 'Sửa video' : 'Thêm video'}</SectionTitle>
      <Card>
        <Field label="Tiêu đề" value={title} onChangeText={setTitle} />
        <Text style={styles.fieldLabel}>Loại video</Text>
        <View style={styles.chipRow}>
          {KIND_OPTIONS.map((option) => (
            <Chip
              key={option.value}
              label={option.label}
              active={kind === option.value}
              onPress={() => setKind(option.value)}
            />
          ))}
        </View>
        <Field
          label={editingId ? 'Link video mới (trống = giữ nguyên)' : 'Link video (YouTube hoặc MP4)'}
          value={videoUrl}
          onChangeText={setVideoUrl}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Field label="Tóm tắt" value={summary} onChangeText={setSummary} multiline />
        <Text style={styles.fieldLabel}>Hiển thị</Text>
        <View style={styles.chipRow}>
          <Chip label="Công khai" active={visibility === 'public'} onPress={() => setVisibility('public')} />
          <Chip label="Riêng tư" active={visibility === 'private'} onPress={() => setVisibility('private')} />
        </View>
        <PrimaryButton
          title={save.isPending ? 'Đang lưu…' : editingId ? 'Lưu video' : 'Thêm video'}
          disabled={title.trim().length < 3 || save.isPending}
          onPress={() => save.mutate()}
        />
        {editingId ? (
          <Pressable onPress={resetForm} accessibilityRole="button" style={styles.cancelBtn}>
            <Text style={styles.cancelText}>Hủy sửa</Text>
          </Pressable>
        ) : null}
      </Card>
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
  cancelBtn: { alignItems: 'center', paddingVertical: 8 },
  cancelText: { color: '#5a665e', fontSize: 15, fontWeight: '600' },
});

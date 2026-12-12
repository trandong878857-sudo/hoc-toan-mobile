import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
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
  forkExamByShareCode,
  listExamLibraryTeacher,
  listQuestionBank,
  previewExamByShareCode,
  setExamPublished,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { normalizeVietnamese } from '../../../lib/formatters';

type Segment = 'generated' | 'library';

// Tab Đề: đề đã tạo (kèm bật/tắt công khai), thư viện đề (tìm + lọc loại),
// nhận đề từ giáo viên khác bằng mã chia sẻ.
export default function TeacherExamsScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const [segment, setSegment] = useState<Segment>('generated');
  const [search, setSearch] = useState('');
  const [examType, setExamType] = useState('');
  const [shareCode, setShareCode] = useState('');
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewExamByShareCode>> | null>(null);

  const bank = useQuery({
    queryKey: ['teacherBankExams', scope],
    queryFn: ({ signal }) => listQuestionBank(creds, { limit: 1, offset: 0 }, signal),
    enabled: Boolean(teacherAuth) && segment === 'generated',
    staleTime: 30_000,
  });
  const library = useQuery({
    queryKey: ['teacherLibrary', scope],
    queryFn: ({ signal }) => listExamLibraryTeacher(teacherToken, signal),
    enabled: Boolean(teacherAuth) && segment === 'library',
    staleTime: 60_000,
  });

  const publish = useMutation({
    mutationFn: (input: { id: number; published: boolean }) =>
      setExamPublished(creds, input.id, input.published),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['teacherBankExams', scope] }),
    onError: (err) => Alert.alert('Chưa đổi được trạng thái đề', errorMessage(err)),
  });
  const previewCode = useMutation({
    mutationFn: () => previewExamByShareCode(creds, shareCode.trim()),
    onSuccess: (res) => setPreview(res),
    onError: (err) => Alert.alert('Chưa xem được đề', errorMessage(err)),
  });
  const fork = useMutation({
    mutationFn: () => forkExamByShareCode(creds, shareCode.trim()),
    onSuccess: async (res) => {
      setShareCode('');
      setPreview(null);
      await queryClient.invalidateQueries({ queryKey: ['teacherLibrary', scope] });
      Alert.alert('Đã nhận đề', `Đề đã vào thư viện của bạn (${res.questionCount} câu).`);
    },
    onError: (err) => Alert.alert('Chưa nhận được đề', errorMessage(err)),
  });

  const libraryExams = useMemo(() => {
    const all = library.data?.exams ?? [];
    const q = normalizeVietnamese(search);
    return all.filter((exam) => {
      if (examType && exam.examType !== examType) return false;
      if (!q) return true;
      return (
        normalizeVietnamese(exam.title).includes(q) ||
        normalizeVietnamese(exam.school).includes(q) ||
        normalizeVietnamese(exam.lessonSummary ?? '').includes(q)
      );
    });
  }, [library.data, search, examType]);

  if (!teacherAuth) {
    return (
      <Screen tab keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  return (
    <Screen tab
      keyboard
      refreshing={bank.isRefetching || library.isRefetching}
      onRefresh={() => {
        void bank.refetch();
        void library.refetch();
      }}
    >
      <View style={styles.chipRow}>
        <Chip label="Đề đã tạo" active={segment === 'generated'} onPress={() => setSegment('generated')} />
        <Chip label="Thư viện" active={segment === 'library'} onPress={() => setSegment('library')} />
      </View>

      {segment === 'generated' ? (
        bank.isPending ? (
          <LoadingState />
        ) : bank.isError ? (
          <ErrorState message={errorMessage(bank.error)} onRetry={() => void bank.refetch()} />
        ) : bank.data.exams.length === 0 ? (
          <EmptyState message="Chưa có đề đã tạo nào." />
        ) : (
          bank.data.exams.map((exam) => (
            <Card key={exam.id}>
              <Pressable onPress={() => router.push(`/(teacher)/exam/${exam.id}`)} accessibilityRole="button">
                <Text style={styles.cardTitle}>{exam.title}</Text>
                <Text style={styles.muted}>
                  Mã đề {exam.versionCode} · {exam.questionCount} câu · {exam.durationMinutes} phút
                  {exam.shareCode ? ` · Mã chia sẻ ${exam.shareCode}` : ''}
                </Text>
              </Pressable>
              <View style={styles.rowBetween}>
                <Text style={styles.rowLabel}>{exam.published ? 'Đang công khai' : 'Đang ẩn'}</Text>
                <Switch
                  value={exam.published}
                  disabled={publish.isPending}
                  onValueChange={(value) => publish.mutate({ id: exam.id, published: value })}
                  trackColor={{ true: ACCENT }}
                />
              </View>
            </Card>
          ))
        )
      ) : library.isPending ? (
        <LoadingState />
      ) : library.isError ? (
        <ErrorState message={errorMessage(library.error)} onRetry={() => void library.refetch()} />
      ) : (
        <>
          <Field label="Tìm đề thư viện" value={search} onChangeText={setSearch} placeholder="Tên đề, trường, bài học" />
          <View style={styles.chipRow}>
            <Chip label="Tất cả" active={!examType} onPress={() => setExamType('')} />
            {(library.data.facets.examTypes ?? []).map((type) => (
              <Chip
                key={type}
                label={type}
                active={examType === type}
                onPress={() => setExamType(examType === type ? '' : type)}
              />
            ))}
          </View>
          <Text style={styles.muted}>{libraryExams.length} đề</Text>
          {libraryExams.length === 0 ? (
            <EmptyState message="Không thấy đề nào khớp." />
          ) : (
            libraryExams.slice(0, 100).map((exam) => (
              <Card key={exam.id} onPress={() => router.push(`/(teacher)/library/${exam.id}`)}>
                <Text style={styles.cardTitle}>{exam.title}</Text>
                <Text style={styles.muted}>
                  {exam.examType} · {exam.questionCount} câu · {exam.schoolYear}
                  {exam.status === 'published' ? ' · Công khai' : ' · Nháp'}
                </Text>
                {exam.lessonSummary ? <Text style={styles.muted}>{exam.lessonSummary}</Text> : null}
              </Card>
            ))
          )}
          {libraryExams.length > 100 ? (
            <Text style={styles.muted}>Đang hiện 100 đề đầu, hãy tìm kiếm để thu hẹp.</Text>
          ) : null}
        </>
      )}

      <SectionTitle>Nhận đề bằng mã chia sẻ</SectionTitle>
      <Card>
        <Field
          label="Mã chia sẻ"
          value={shareCode}
          onChangeText={(value) => {
            setShareCode(value);
            setPreview(null);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="Vd: QFCUC5"
        />
        <PrimaryButton
          title={previewCode.isPending ? 'Đang xem…' : 'Xem đề'}
          disabled={!shareCode.trim() || previewCode.isPending}
          onPress={() => previewCode.mutate()}
        />
        {preview ? (
          <>
            <Text style={styles.cardTitle}>{preview.title}</Text>
            <Text style={styles.muted}>
              {preview.label} · {preview.questionCount} câu · của {preview.ownerName}
            </Text>
            <PrimaryButton
              title={fork.isPending ? 'Đang nhận…' : 'Nhận đề về thư viện của tôi'}
              disabled={fork.isPending}
              onPress={() =>
                Alert.alert('Nhận đề?', `Sao chép “${preview.title}” về thư viện của bạn?`, [
                  { text: 'Hủy', style: 'cancel' },
                  { text: 'Nhận đề', onPress: () => fork.mutate() },
                ])
              }
            />
          </>
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420' },
  muted: { fontSize: 14, color: '#5a665e' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  rowLabel: { flex: 1, fontSize: 15, color: '#1c2420' },
});

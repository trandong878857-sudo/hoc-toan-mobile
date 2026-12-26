import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import {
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
import { getWorkspaceTeacher, MOBILE_HIDE_COMMERCE, saveCourse } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';

// Tab Khóa học: danh sách khóa của giáo viên + form tạo khóa mới.
// Giá là dữ liệu giáo viên nhập để quản lý, không có luồng mua trong app.
export default function TeacherCoursesScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const [showCreate, setShowCreate] = useState(false);
  const [title, setTitle] = useState('');
  const [grade, setGrade] = useState('12');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('0');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');

  const workspace = useQuery({
    queryKey: ['teacherWorkspace', scope],
    queryFn: ({ signal }) => getWorkspaceTeacher(teacherToken, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 30_000,
  });

  const create = useMutation({
    mutationFn: () =>
      saveCourse(creds, {
        title: title.trim(),
        grade: grade.trim(),
        description: description.trim(),
        priceVnd: Number(price.replace(/[^\d]/g, '')) || 0,
        status,
      }),
    onSuccess: async () => {
      setTitle('');
      setDescription('');
      setPrice('0');
      setStatus('draft');
      setShowCreate(false);
      await queryClient.invalidateQueries({ queryKey: ['teacherWorkspace', scope] });
      Alert.alert('Đã tạo khóa học', 'Khóa học mới đã có trong danh sách.');
    },
    onError: (err) => Alert.alert('Chưa tạo được khóa học', errorMessage(err)),
  });

  if (!teacherAuth) {
    return (
      <Screen tab keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  return (
    <Screen tab keyboard refreshing={workspace.isRefetching} onRefresh={() => void workspace.refetch()}>
      <SectionTitle>Khóa học của tôi</SectionTitle>
      {workspace.isPending ? (
        <LoadingState />
      ) : workspace.isError ? (
        <ErrorState message={errorMessage(workspace.error)} onRetry={() => void workspace.refetch()} />
      ) : workspace.data.courses.length === 0 ? (
        <EmptyState message="Chưa có khóa học nào." />
      ) : (
        workspace.data.courses.map((course) => (
          <Card key={course.id} onPress={() => router.push(`/(teacher)/course/${course.id}`)}>
            <Text style={styles.cardTitle}>{typeof course.title === 'string' ? formatInlineTexForNativeText(course.title) : course.title}</Text>
            <Text style={styles.muted}>
              Khối {course.grade} · {course.lessonCount} bài · {course.questionCount} câu luyện ·{' '}
              {course.status === 'published' ? 'Đang mở' : 'Nháp'}
            </Text>
            {!MOBILE_HIDE_COMMERCE || course.classCode ? (
              <Text style={styles.muted}>
                {course.classCode ? `Mã lớp: ${course.classCode}` : 'Học liệu nội bộ lớp'}
              </Text>
            ) : null}
          </Card>
        ))
      )}

      <PrimaryButton
        title={showCreate ? 'Đóng form tạo khóa' : 'Tạo khóa học'}
        onPress={() => setShowCreate((v) => !v)}
      />
      {showCreate ? (
        <Card>
          <Field label="Tên khóa học" value={title} onChangeText={setTitle} />
          <Text style={styles.fieldLabel}>Khối</Text>
          <View style={styles.chipRow}>
            {['10', '11', '12'].map((g) => (
              <Chip key={g} label={`Khối ${g}`} active={grade === g} onPress={() => setGrade(g)} />
            ))}
          </View>
          <Field label="Mô tả" value={description} onChangeText={setDescription} multiline />
          {!MOBILE_HIDE_COMMERCE ? <Field label="Chế độ truy cập" value={price} onChangeText={setPrice} keyboardType="number-pad" /> : null}
          <Text style={styles.fieldLabel}>Trạng thái</Text>
          <View style={styles.chipRow}>
            <Chip label="Nháp" active={status === 'draft'} onPress={() => setStatus('draft')} />
            <Chip label="Công khai" active={status === 'published'} onPress={() => setStatus('published')} />
          </View>
          <PrimaryButton
            title={create.isPending ? 'Đang tạo…' : 'Tạo khóa học'}
            disabled={title.trim().length < 3 || create.isPending}
            onPress={() => create.mutate()}
          />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420' },
  muted: { fontSize: 14, color: '#5a665e' },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: '#33413a' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});

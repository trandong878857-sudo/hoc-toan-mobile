import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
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
import { createStudent, getWorkspaceTeacher, listStudentInsights } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { normalizeVietnamese } from '../../../lib/formatters';

// Tab Lớp học: các khóa học đóng vai lớp (mã lớp, duyệt tự động) và
// danh sách học sinh kèm tìm kiếm + tạo học sinh mới.
export default function TeacherClassesScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [className, setClassName] = useState('');
  const [email, setEmail] = useState('');
  const [grade, setGrade] = useState<'10' | '11' | '12' | ''>('');

  const workspace = useQuery({
    queryKey: ['teacherWorkspace', scope],
    queryFn: ({ signal }) => getWorkspaceTeacher(teacherToken, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 30_000,
  });
  const insights = useQuery({
    queryKey: ['teacherInsights', scope],
    queryFn: ({ signal }) => listStudentInsights(creds, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 30_000,
  });

  const create = useMutation({
    mutationFn: () =>
      createStudent(creds, {
        name: name.trim(),
        className: className.trim(),
        email: email.trim() || undefined,
        grade: grade || undefined,
      }),
    onSuccess: async () => {
      setName('');
      setClassName('');
      setEmail('');
      setGrade('');
      setShowCreate(false);
      await queryClient.invalidateQueries({ queryKey: ['teacherInsights', scope] });
      Alert.alert('Đã tạo học sinh', 'Học sinh mới đã có trong danh sách.');
    },
    onError: (err) => Alert.alert('Chưa tạo được học sinh', errorMessage(err)),
  });

  const students = useMemo(() => {
    const all = insights.data?.students ?? [];
    const q = normalizeVietnamese(search);
    const filtered = q
      ? all.filter(
          (s) =>
            normalizeVietnamese(s.name).includes(q) ||
            normalizeVietnamese(s.className).includes(q) ||
            normalizeVietnamese(s.email ?? '').includes(q),
        )
      : all;
    return [...filtered].sort((a, b) => Number(b.careNeeded) - Number(a.careNeeded));
  }, [insights.data, search]);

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
      refreshing={workspace.isRefetching || insights.isRefetching}
      onRefresh={() => {
        void workspace.refetch();
        void insights.refetch();
      }}
    >
      <SectionTitle>Lớp học</SectionTitle>
      {workspace.isPending ? (
        <LoadingState />
      ) : workspace.isError ? (
        <ErrorState message={errorMessage(workspace.error)} onRetry={() => void workspace.refetch()} />
      ) : workspace.data.courses.length === 0 ? (
        <EmptyState message="Chưa có lớp nào. Tạo khóa học ở tab Khóa học trước nhé." />
      ) : (
        workspace.data.courses.map((course) => (
          <Card key={course.id} onPress={() => router.push(`/(teacher)/class/${course.id}`)}>
            <Text style={styles.cardTitle}>{typeof course.title === 'string' ? formatInlineTexForNativeText(course.title) : course.title}</Text>
            <Text style={styles.muted}>
              Khối {course.grade}
              {course.classCode ? ` · Mã lớp ${course.classCode}` : ' · Chưa có mã lớp'}
              {course.autoApprove ? ' · Duyệt tự động' : ''}
            </Text>
          </Card>
        ))
      )}

      <SectionTitle>Học sinh ({insights.data?.students.length ?? 0})</SectionTitle>
      <Field label="Tìm học sinh" value={search} onChangeText={setSearch} placeholder="Tên, lớp hoặc email" />
      {insights.isPending ? (
        <LoadingState />
      ) : insights.isError ? (
        <ErrorState message={errorMessage(insights.error)} onRetry={() => void insights.refetch()} />
      ) : students.length === 0 ? (
        <EmptyState message={search ? 'Không thấy học sinh nào khớp.' : 'Chưa có học sinh nào.'} />
      ) : (
        students.map((student) => (
          <Card key={student.id} onPress={() => router.push(`/(teacher)/student/${student.id}`)}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{student.name}</Text>
              {student.careNeeded ? <Text style={styles.careBadge}>Cần quan tâm</Text> : null}
            </View>
            <Text style={styles.muted}>
              {student.className || 'Chưa ghi lớp'}
              {student.grade ? ` · Khối ${student.grade}` : ''}
              {student.overallPercent !== null ? ` · Đúng ${Math.round(student.overallPercent)}%` : ''}
            </Text>
          </Card>
        ))
      )}

      <PrimaryButton
        title={showCreate ? 'Đóng form tạo học sinh' : 'Tạo học sinh'}
        onPress={() => setShowCreate((v) => !v)}
      />
      {showCreate ? (
        <Card>
          <Field label="Họ tên" value={name} onChangeText={setName} />
          <Field label="Lớp" value={className} onChangeText={setClassName} placeholder="Vd: 12A1" />
          <Field
            label="Email (không bắt buộc)"
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <Text style={styles.fieldLabel}>Khối</Text>
          <View style={styles.chipRow}>
            {(['10', '11', '12'] as const).map((g) => (
              <Chip key={g} label={`Khối ${g}`} active={grade === g} onPress={() => setGrade(grade === g ? '' : g)} />
            ))}
          </View>
          <PrimaryButton
            title={create.isPending ? 'Đang tạo…' : 'Tạo học sinh'}
            disabled={!name.trim() || create.isPending}
            onPress={() => create.mutate()}
          />
        </Card>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420', flex: 1 },
  muted: { fontSize: 14, color: '#5a665e' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  careBadge: {
    backgroundColor: '#fdecea',
    color: '#c0392b',
    fontSize: 12,
    fontWeight: '800',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  fieldLabel: { fontSize: 14, fontWeight: '700', color: '#33413a' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  accent: { color: ACCENT },
});

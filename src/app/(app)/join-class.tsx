import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../components/MobileInlineMathTitle';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import {
  Card,
  EmptyState,
  Field,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../components/ui';
import {
  getClassByCode,
  listMyClasses,
  requestClassJoin,
  type ClassLookupResult,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { formatGradeLabel } from '../../lib/formatters';
import { QUERY_PRESETS, queryKeys } from '../../lib/queryKeys';

// Vào lớp bằng mã 6 ký tự giáo viên cấp: kiểm tra mã trước, rồi mới xin vào.
export default function JoinClassScreen() {
  const { token, student } = useAuth();
  const queryClient = useQueryClient();
  const [code, setCode] = useState('');
  const [lookup, setLookup] = useState<ClassLookupResult | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [joinResult, setJoinResult] = useState<'pending' | 'approved' | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);

  const myClasses = useQuery({
    queryKey: queryKeys.myClasses(student?.id),
    queryFn: ({ signal }) => listMyClasses(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const check = useMutation({
    mutationFn: () => getClassByCode(code.trim().toUpperCase()),
    retry: false,
    onSuccess: (data) => {
      setLookup(data);
      setLookupError(null);
      setJoinResult(null);
      setJoinError(null);
    },
    onError: (err) => {
      setLookup(null);
      setLookupError(errorMessage(err));
    },
  });

  const join = useMutation({
    mutationFn: () => requestClassJoin(token as string, code.trim().toUpperCase()),
    retry: false,
    onSuccess: (data) => {
      setJoinResult(data.status);
      setJoinError(null);
      void queryClient.invalidateQueries({ queryKey: queryKeys.myClasses(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.enrollments(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
    },
    onError: (err) => setJoinError(errorMessage(err)),
  });

  const classes = myClasses.data?.classes ?? [];

  return (
    <Screen header keyboard>
      <Card>
        <Field
          label="Mã lớp (6 ký tự)"
          placeholder="VD: HJ4394"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={6}
          value={code}
          onChangeText={(value) => {
            setCode(value.toUpperCase());
            setLookup(null);
            setLookupError(null);
            setJoinResult(null);
            setJoinError(null);
          }}
          error={lookupError ?? undefined}
          editable={!check.isPending && !join.isPending}
        />
        <PrimaryButton
          title={check.isPending ? 'Đang kiểm tra…' : 'Kiểm tra mã'}
          disabled={check.isPending || join.isPending || code.trim().length !== 6}
          onPress={() => check.mutate()}
        />
      </Card>

      {lookup && !lookup.found ? (
        <Text style={styles.errorText}>Không tìm thấy lớp với mã này. Em kiểm tra lại nhé.</Text>
      ) : null}

      {lookup?.found && lookup.course ? (
        <Card>
          <Text style={styles.courseTitle}>{lookup.course.title}</Text>
          <Text style={styles.meta}>
            {[formatGradeLabel(lookup.course.grade), lookup.course.teacherName]
              .filter(Boolean)
              .join(' · ')}
          </Text>
          {joinResult ? (
            <Text style={styles.doneText}>
              {joinResult === 'approved'
                ? 'Đã vào lớp. Chúc em học tốt!'
                : 'Đã gửi yêu cầu, chờ giáo viên duyệt.'}
            </Text>
          ) : (
            <PrimaryButton
              title={join.isPending ? 'Đang gửi…' : 'Xin vào lớp'}
              disabled={join.isPending}
              onPress={() => join.mutate()}
            />
          )}
          {joinError ? <Text style={styles.errorText}>{joinError}</Text> : null}
        </Card>
      ) : null}

      <SectionTitle>Lớp của tôi</SectionTitle>
      {myClasses.isPending ? (
        <LoadingState />
      ) : classes.length === 0 ? (
        <EmptyState message="Em chưa vào lớp nào." />
      ) : (
        classes.map((item) => (
          <Card key={item.courseId} onPress={() => router.push(`/(app)/course/${item.courseId}`)}>
            <Text style={styles.courseTitle}>{typeof item.title === 'string' ? formatInlineTexForNativeText(item.title) : item.title}</Text>
            <Text style={styles.meta}>
              {[
                formatGradeLabel(item.grade),
                item.teacherName,
                item.status === 'approved' ? 'Đã vào lớp' : 'Chờ duyệt',
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
          </Card>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  courseTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420' },
  meta: { fontSize: 14, color: '#5a665e' },
  doneText: { fontSize: 15, fontWeight: '700', color: '#0B6B4F' },
  errorText: { fontSize: 14, color: '#c0392b' },
});

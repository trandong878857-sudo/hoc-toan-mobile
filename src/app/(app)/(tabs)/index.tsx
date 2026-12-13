import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ACCENT, PrimaryButton } from '../../../components/PrimaryButton';
import { AdaptiveForecast } from '../../../components/AdaptiveForecast';
import { PaperScanPanel } from '../../../components/PaperScanPanel';
import TrangNguyenAvatar, { noteTrangNguyenActivity } from '../../../components/TrangNguyenAvatar';
import { getStudentDashboardBySession } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { daysUntilExam, EXAM_DATES, formatHundredths } from '../../../lib/formatters';
import { QUERY_PRESETS, queryKeys } from '../../../lib/queryKeys';

// Tab Tổng quan (GĐ 1 bản đầu): chào học sinh, đếm ngược kỳ thi, điểm gần đây.
// Các khối Làm tiếp / nhiệm vụ / gợi ý luyện sẽ bổ sung khi dựng đủ màn hình.
export default function DashboardScreen() {
  const { token, student, syncStudent } = useAuth();
  const queryClient = useQueryClient();

  const dashboard = useQuery({
    queryKey: queryKeys.dashboard(student?.id),
    queryFn: ({ signal }) => getStudentDashboardBySession(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  const freshStudent = dashboard.data?.student;
  useEffect(() => {
    if (freshStudent) syncStudent(freshStudent);
  }, [freshStudent, syncStudent]);

  // Hồ sơ học tập chưa hoàn thành: chuyển sang onboarding đúng 1 lần, trừ khi
  // học sinh đã bấm "Để sau" (cờ AsyncStorage theo từng học sinh).
  const profileCompleted = dashboard.data?.profile.profileCompleted;
  const onboardingCheckedRef = useRef(false);
  useEffect(() => {
    if (profileCompleted !== false || onboardingCheckedRef.current) return;
    onboardingCheckedRef.current = true;
    let cancelled = false;
    void AsyncStorage.getItem('ht-onboarding-skipped')
      .catch(() => null)
      .then((skippedFor) => {
        if (!cancelled && skippedFor !== String(student?.id ?? '')) {
          router.replace('/(app)/onboarding');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [profileCompleted, student?.id]);

  const scores = dashboard.data?.scores.slice(0, 5) ?? [];
  const weakTopics = dashboard.data?.weakTopics.slice(0, 3) ?? [];

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={dashboard.isRefetching}
            onRefresh={() => { noteTrangNguyenActivity(); void dashboard.refetch(); void queryClient.invalidateQueries({ queryKey: ['adaptiveMastery', student?.id] }); }}
            colors={[ACCENT]}
            tintColor={ACCENT}
          />
        }
      >
        <View style={styles.greetingRow}><TrangNguyenAvatar size={44} /><View style={styles.greetingText}><Text style={styles.greeting}>Xin chào, {student?.name ?? 'bạn'}.</Text></View></View>
        {student?.className ? <Text style={styles.sub}>Lớp: {student.className}</Text> : null}

        <View style={styles.row}>
          {EXAM_DATES.map((exam) => (
            <View key={exam.id} style={styles.countCard}>
              <Text style={styles.countDays}>{daysUntilExam(exam.dateIso)}</Text>
              <Text style={styles.countLabel}>
                ngày tới {exam.label}
                {exam.tentative ? ' (dự kiến)' : ''}
              </Text>
            </View>
          ))}
        </View>

        {dashboard.isPending ? (
          <ActivityIndicator color={ACCENT} size="large" style={styles.spinner} />
        ) : dashboard.isError ? (
          <View style={styles.block}>
            <Text style={styles.errorText}>
              Chưa tải được dữ liệu học tập. Kiểm tra mạng rồi thử lại nhé.
            </Text>
            <PrimaryButton title="Thử lại" onPress={() => void dashboard.refetch()} />
          </View>
        ) : (
          <>
            <Text style={styles.sectionTitle}>Điểm gần đây</Text>
            {scores.length === 0 ? (
              <Text style={styles.sub}>Chưa có điểm nào. Làm một đề để bắt đầu nhé.</Text>
            ) : (
              scores.map((s) => (
                <View key={s.id} style={styles.scoreRow}>
                  <Text style={styles.scoreName} numberOfLines={1}>
                    {s.testName}
                  </Text>
                  <Text style={styles.scoreValue}>
                    {formatHundredths(s.score)}/{formatHundredths(s.maxScore)}
                  </Text>
                </View>
              ))
            )}

            {weakTopics.length > 0 ? (
              <>
                <Text style={styles.sectionTitle}>Chủ đề cần ôn thêm</Text>
                {weakTopics.map((w) => (
                  <Text key={w.topic} style={styles.sub}>
                    • {w.topic} (sai {w.wrong}/{w.total} câu)
                  </Text>
                ))}
              </>
            ) : null}

            <AdaptiveForecast />
            <PaperScanPanel />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F4F5F3' },
  // Màn hình rộng (tablet ngang): giới hạn chiều rộng nội dung, căn giữa.
  container: { padding: 20, gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  greetingRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  greetingText: { flex: 1 },
  greeting: { fontSize: 24, fontWeight: '800', color: ACCENT },
  sub: { fontSize: 15, color: '#444' },
  row: { flexDirection: 'row', gap: 10 },
  countCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 12,
    alignItems: 'center',
  },
  countDays: { fontSize: 26, fontWeight: '800', color: ACCENT },
  countLabel: { fontSize: 12, color: '#555', textAlign: 'center' },
  spinner: { marginTop: 32 },
  block: { gap: 12, marginTop: 16 },
  errorText: { fontSize: 15, color: '#b00020' },
  sectionTitle: { fontSize: 17, fontWeight: '700', color: '#1a1a1a', marginTop: 12 },
  scoreRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  scoreName: { flex: 1, fontSize: 15, color: '#1a1a1a', marginRight: 12 },
  scoreValue: { fontSize: 15, fontWeight: '700', color: ACCENT },
});

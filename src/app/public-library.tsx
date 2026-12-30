import { useMutation, useQuery } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../components/MobileInlineMathTitle';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { CasioHeaderButton } from '../components/CasioBottomSheet';
import { CasioBentoShowcase } from '../components/CasioSkillComponents';
import {
  ACCENT,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  Screen,
  errorMessage,
} from '../components/ui';
import {
  getOrCreateSelfServiceExamLink,
  listPublicExamLibrary,
  type ExamLibrarySummary,
} from '../lib/api';
import { useCasioSheetInset } from '../lib/casioControl';
import { normalizeVietnamese } from '../lib/formatters';
import { EXAM_TYPE_GROUP_OPTIONS, matchesExamTypeFilter, uncoveredExamTypes } from '../lib/examTypeTaxonomy';

const GRADE_OPTIONS: { value: '' | '10' | '11' | '12'; label: string }[] = [
  { value: '', label: 'Tất cả khối' },
  { value: '12', label: 'Lớp 12' },
  { value: '11', label: 'Lớp 11' },
  { value: '10', label: 'Lớp 10' },
];

export default function PublicLibraryScreen() {
  const casioInset = useCasioSheetInset();
  const [grade, setGrade] = useState<'' | '10' | '11' | '12'>('');
  const [examType, setExamType] = useState('');
  const [search, setSearch] = useState('');
  const [openingId, setOpeningId] = useState<number | null>(null);

  const library = useQuery({
    queryKey: ['publicExamLibrary'],
    queryFn: ({ signal }) => listPublicExamLibrary(signal),
    staleTime: 60_000,
  });

  const openTrial = useMutation({
    mutationFn: async (exam: ExamLibrarySummary) => {
      setOpeningId(exam.id);
      return getOrCreateSelfServiceExamLink(exam.id);
    },
    onSuccess: (res) => {
      setOpeningId(null);
      router.push(`/public-exam/${encodeURIComponent(res.token)}`);
    },
    onError: (err) => {
      setOpeningId(null);
      Alert.alert('Chưa mở được đề thi thử', errorMessage(err));
    },
  });

  const allExams = useMemo(() => library.data?.exams ?? [], [library.data?.exams]);
  const examTypes = useMemo(() => {
    const set = new Set<string>();
    for (const e of allExams) {
      if (e.examType?.trim()) set.add(e.examType.trim());
    }
    return uncoveredExamTypes(Array.from(set));
  }, [allExams]);

  const filtered = useMemo(() => {
    const q = normalizeVietnamese(search);
    return allExams.filter((exam) => {
      if (grade && exam.grade !== grade) return false;
      if (examType && !matchesExamTypeFilter(examType, exam.title, exam.examType)) return false;
      if (q) {
        const hay = normalizeVietnamese(
          `${exam.title} ${exam.examType} ${exam.school} ${exam.province} ${exam.lessonSummary ?? ''}`,
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allExams, examType, grade, search]);

  return (
    <Screen header>
      <Card>
        <View style={styles.heroTopRow}>
          <View style={styles.heroTextCol}>
            <Text style={styles.heroTitle}>Thư viện Đề thi Chuẩn ({allExams.length} đề)</Text>
            <Text style={styles.heroSub}>
              100% đề đã qua Admin kiểm duyệt · Làm thử trực tiếp kèm Máy tính cầm tay fx-580/880, không bắt đăng nhập trước.
            </Text>
          </View>
          <CasioHeaderButton compact />
        </View>

        <View style={styles.heroActions}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/login?register=1')}
            style={({ pressed }) => [styles.registerPill, pressed && styles.pressed]}
          >
            <Text style={styles.registerPillText}>✨ Đăng ký miễn phí lưu điểm</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.replace('/login')}
            style={({ pressed }) => [styles.loginPill, pressed && styles.pressed]}
          >
            <Text style={styles.loginPillText}>Đăng nhập</Text>
          </Pressable>
        </View>
      </Card>

      <CasioBentoShowcase />

      <TextInput
        style={styles.searchInput}
        value={search}
        onChangeText={setSearch}
        placeholder="Tìm tên đề, trường THPT, tỉnh thành, chủ đề…"
        placeholderTextColor="#8B9691"
        clearButtonMode="while-editing"
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {GRADE_OPTIONS.map((opt) => (
          <Chip
            key={opt.value || 'all'}
            label={opt.label}
            active={grade === opt.value}
            onPress={() => setGrade(opt.value)}
          />
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {[
          { value: '', label: 'Tất cả kỳ thi' },
          { value: 'TERM:THPT', label: '🎓 TN THPT' },
          { value: 'TERM:VACT', label: '🧭 V-ACT (ĐHQG)' },
          { value: 'TERM:HSCA', label: '🏛️ H-SCA (ĐHSP)' },
          { value: 'TERM:SAT', label: '🌐 Digital SAT' },
        ].map((q) => (
          <Chip
            key={`quick-${q.value || 'all'}`}
            label={q.label}
            active={examType === q.value}
            onPress={() => {
              const next = q.value && examType === q.value ? '' : q.value;
              setExamType(next);
              if (next === 'TERM:HSCA' || next === 'TERM:VACT' || next === 'TERM:THPT' || next === 'TERM:SAT') {
                if (grade === '10' || grade === '11') setGrade('');
              }
            }}
          />
        ))}
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {EXAM_TYPE_GROUP_OPTIONS.filter(
            (item) => !['TERM:THPT', 'TERM:VACT', 'TERM:HSCA', 'TERM:SAT'].includes(item.value),
          ).map((item) => (
            <Chip
              key={item.value}
              label={item.label}
              active={examType === item.value}
              onPress={() => setExamType(examType === item.value ? '' : item.value)}
            />
          ))}
          {examTypes.map((type) => (
            <Chip
              key={type}
              label={type}
              active={examType === type}
              onPress={() => setExamType(examType === type ? '' : type)}
            />
          ))}
      </ScrollView>

      {library.isPending ? (
        <LoadingState />
      ) : library.isError ? (
        <ErrorState
          message={errorMessage(library.error)}
          onRetry={() => void library.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState message="Không có đề nào khớp bộ lọc. Em thử bỏ bớt bộ lọc nhé." />
      ) : (
        <View style={{ gap: 10 }}>
          <Text style={styles.countText}>Hiển thị {filtered.length} đề chuẩn đã kiểm duyệt</Text>
          {filtered.map((exam) => {
            const busy = openTrial.isPending && openingId === exam.id;
            return (
              <Card key={exam.id}>
                <View style={styles.badgeRow}>
                  {exam.grade ? (
                    <Text style={styles.gradeBadge}>Khối {exam.grade}</Text>
                  ) : null}
                  <Text style={styles.typeBadge}>{exam.examType}</Text>
                  <Text style={styles.countBadge}>{exam.questionCount} câu</Text>
                </View>
                <Text style={styles.examTitle}>{typeof exam.title === 'string' ? formatInlineTexForNativeText(exam.title) : exam.title}</Text>
                {exam.school || exam.province || exam.schoolYear ? (
                  <Text style={styles.examMeta}>
                    {[exam.school, exam.province, exam.schoolYear].filter(Boolean).join(' · ')}
                  </Text>
                ) : null}
                {exam.lessonSummary ? (
                  <Text style={styles.examSummary} numberOfLines={2}>
                    {exam.lessonSummary}
                  </Text>
                ) : null}
                <PrimaryButton
                  title={busy ? 'Đang mở phòng thi…' : '⚡ Làm thử ngay (Kèm Casio)'}
                  loading={busy}
                  disabled={openTrial.isPending}
                  onPress={() => openTrial.mutate(exam)}
                />
              </Card>
            );
          })}
        </View>
      )}
      <View style={{ height: Math.max(24, casioInset + 16) }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  heroTextCol: { flex: 1, gap: 4 },
  heroTitle: { fontSize: 17, fontWeight: '800', color: '#0B533D' },
  heroSub: { fontSize: 13, lineHeight: 19, color: '#475751' },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  registerPill: {
    backgroundColor: '#E3EFE9',
    borderWidth: 1,
    borderColor: '#9ACAB6',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  registerPillText: { fontSize: 12.5, fontWeight: '800', color: ACCENT },
  loginPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CFD8D3',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  loginPillText: { fontSize: 12.5, fontWeight: '700', color: '#33413A' },
  pressed: { opacity: 0.78 },
  searchInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D4DDD8',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#1C2420',
  },
  chipRow: { flexDirection: 'row', gap: 8, paddingVertical: 2 },
  countText: { fontSize: 12.5, fontWeight: '700', color: '#5A665E' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  gradeBadge: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0B533D',
    backgroundColor: '#E3EFE9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  typeBadge: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#1D4ED8',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  countBadge: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#5A665E',
    backgroundColor: '#F1F5F2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  examTitle: { fontSize: 15.5, fontWeight: '800', color: '#1C2420', lineHeight: 22 },
  examMeta: { fontSize: 12.5, color: '#5A665E' },
  examSummary: { fontSize: 12.5, color: '#475751', lineHeight: 18 },
});

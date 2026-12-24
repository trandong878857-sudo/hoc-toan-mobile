import AsyncStorage from '@react-native-async-storage/async-storage';
import { formatInlineTexForNativeText } from '../../components/MobileInlineMathTitle';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  ACCENT,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  LoadingState,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../components/ui';
import { listStudentInsights, type StudentInsight } from '../../lib/api';
import { useAuth } from '../../lib/auth';

type ViewMode = 'row' | 'grid';
type SortMode = 'score_desc' | 'score_asc' | 'attempts_desc' | 'recent_login' | 'name_asc';

const STORAGE_KEY = 'ht-mobile-scores-view-mode';

function fmtScore10(overallPercent: number | null): string {
  if (overallPercent === null || !Number.isFinite(overallPercent)) return 'Chưa có điểm';
  return `${(overallPercent / 10).toFixed(2).replace('.', ',')}/10`;
}

export default function TeacherScoresMobileScreen() {
  const { teacherAuth } = useAuth();
  const creds = teacherAuth?.creds ?? {};
  const [viewMode, setViewMode] = useState<ViewMode>('row');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('');
  const [onlyCare, setOnlyCare] = useState(false);
  const [sortBy, setSortBy] = useState<SortMode>('score_desc');
  const [selected, setSelected] = useState<StudentInsight | null>(null);

  useEffect(() => {
    void AsyncStorage.getItem(STORAGE_KEY)
      .then((v) => {
        if (v === 'grid' || v === 'row') setViewMode(v);
      })
      .catch(() => undefined);
  }, []);

  const toggleView = (next: ViewMode) => {
    setViewMode(next);
    void AsyncStorage.setItem(STORAGE_KEY, next).catch(() => undefined);
  };

  const insights = useQuery({
    queryKey: ['mobile-teacher-scores', teacherAuth?.kind],
    queryFn: ({ signal }) => listStudentInsights(creds, signal),
    enabled: Boolean(teacherAuth),
  });

  const students = insights.data?.students ?? [];

  const classes = useMemo(() => {
    const s = new Set<string>();
    for (const st of students) s.add(st.className || 'Chưa xếp lớp');
    return [...s].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true }));
  }, [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = students.filter((s) => {
      const cls = s.className || 'Chưa xếp lớp';
      if (classFilter && cls !== classFilter) return false;
      if (onlyCare && !s.careNeeded) return false;
      if (q) {
        const hay = `${s.name} ${s.schoolName} ${s.className} ${s.email ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      if (sortBy === 'score_asc') return (a.overallPercent ?? 999) - (b.overallPercent ?? 999);
      if (sortBy === 'attempts_desc') {
        return b.attempts.length + b.scores.length - (a.attempts.length + a.scores.length);
      }
      if (sortBy === 'recent_login') {
        return (b.lastLoginAt ? Date.parse(b.lastLoginAt) : 0) - (a.lastLoginAt ? Date.parse(a.lastLoginAt) : 0);
      }
      if (sortBy === 'name_asc') return a.name.localeCompare(b.name, 'vi');
      return (b.overallPercent ?? -1) - (a.overallPercent ?? -1);
    });
    return list;
  }, [students, search, classFilter, onlyCare, sortBy]);

  if (!teacherAuth) {
    return (
      <Screen header>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  return (
    <Screen
      header
      refreshing={insights.isRefetching}
      onRefresh={() => {
        void insights.refetch();
      }}
    >
      {insights.isPending ? (
        <LoadingState />
      ) : insights.isError ? (
        <ErrorState message={errorMessage(insights.error)} onRetry={() => void insights.refetch()} />
      ) : (
        <>
          <View style={styles.kpiRow}>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiVal}>{students.length}</Text>
              <Text style={styles.kpiLbl}>Học sinh</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.kpiVal}>
                {students.reduce((acc, s) => acc + s.attempts.length + s.scores.length, 0)}
              </Text>
              <Text style={styles.kpiLbl}>Điểm &amp; lượt luyện</Text>
            </View>
            <View style={styles.kpiCard}>
              <Text style={[styles.kpiVal, { color: '#d97706' }]}>
                {students.filter((s) => s.careNeeded).length}
              </Text>
              <Text style={styles.kpiLbl}>Cần củng cố</Text>
            </View>
          </View>

          <View style={styles.topControls}>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Tìm tên học sinh, trường, lớp…"
              placeholderTextColor="#9aa39c"
              style={styles.searchInput}
            />
            <View style={styles.viewToggle}>
              <Chip label="☰ Hàng ngang" active={viewMode === 'row'} onPress={() => toggleView('row')} />
              <Chip label="⊞ Ô lưới" active={viewMode === 'grid'} onPress={() => toggleView('grid')} />
            </View>
          </View>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.chipStrip}>
              <Chip label="Tất cả lớp" active={!classFilter} onPress={() => setClassFilter('')} />
              {classes.map((c) => (
                <Chip
                  key={c}
                  label={c}
                  active={classFilter === c}
                  onPress={() => setClassFilter(classFilter === c ? '' : c)}
                />
              ))}
              <Chip
                label="Cần củng cố sát"
                active={onlyCare}
                onPress={() => setOnlyCare((v) => !v)}
              />
            </View>
          </ScrollView>

          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            <View style={styles.chipStrip}>
              <Chip label="Điểm Cao → Thấp" active={sortBy === 'score_desc'} onPress={() => setSortBy('score_desc')} />
              <Chip label="Điểm Thấp → Cao" active={sortBy === 'score_asc'} onPress={() => setSortBy('score_asc')} />
              <Chip label="Lượt luyện nhiều" active={sortBy === 'attempts_desc'} onPress={() => setSortBy('attempts_desc')} />
              <Chip label="Vào học gần nhất" active={sortBy === 'recent_login'} onPress={() => setSortBy('recent_login')} />
              <Chip label="Tên A → Z" active={sortBy === 'name_asc'} onPress={() => setSortBy('name_asc')} />
            </View>
          </ScrollView>

          {filtered.length === 0 ? (
            <EmptyState message="Không có học sinh khớp bộ lọc hiện tại." />
          ) : viewMode === 'row' ? (
            <View style={{ gap: 8 }}>
              {filtered.map((s) => {
                const doneVids = s.videoProgress.filter((v) => v.completed).length;
                const doneTasks = s.tasks.filter((t) => t.completedAt !== null).length;
                return (
                  <Pressable key={s.id} style={styles.rowItem} onPress={() => setSelected(s)}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={styles.name}>{s.name}</Text>
                      <Text style={styles.sub}>
                        {[s.className || 'Chưa xếp lớp', s.grade ? `K${s.grade}` : '', s.schoolName]
                          .filter(Boolean)
                          .join(' · ')}
                      </Text>
                      <Text style={styles.metrics}>
                        📝 {s.scores.length} KT · 🎯 {s.attempts.length} luyện · 🎬 {doneVids}/
                        {s.videoProgress.length} video · ✅ {doneTasks}/{s.tasks.length} NV
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', gap: 4 }}>
                      <Text style={[styles.score, s.careNeeded && styles.scoreWarn]}>
                        {fmtScore10(s.overallPercent)}
                      </Text>
                      <Text style={styles.detailLink}>Chi tiết ›</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View style={styles.gridWrap}>
              {filtered.map((s) => {
                const doneVids = s.videoProgress.filter((v) => v.completed).length;
                return (
                  <View key={s.id} style={styles.gridCol}>
                    <Card onPress={() => setSelected(s)}>
                      <Text style={styles.name} numberOfLines={1}>
                        {s.name}
                      </Text>
                      <Text style={styles.sub} numberOfLines={1}>
                        {s.className || 'Chưa xếp lớp'} {s.grade ? `· K${s.grade}` : ''}
                      </Text>
                      <Text style={[styles.score, s.careNeeded && styles.scoreWarn]}>
                        {fmtScore10(s.overallPercent)}
                      </Text>
                      <Text style={styles.metrics}>
                        📝 {s.scores.length} KT · 🎯 {s.attempts.length} luyện
                      </Text>
                      <Text style={styles.metrics}>
                        🎬 {doneVids} video · {s.weakTopics.length} chủ đề cần ôn
                      </Text>
                    </Card>
                  </View>
                );
              })}
            </View>
          )}
        </>
      )}

      {/* Modal hồ sơ quá trình học tập chi tiết của học sinh */}
      <Modal visible={Boolean(selected)} animationType="slide" onRequestClose={() => setSelected(null)}>
        {selected ? (
          <View style={styles.modalWrap}>
            <View style={styles.modalHead}>
              <Text style={styles.modalTitle}>{selected.name}</Text>
              <Pressable onPress={() => setSelected(null)}>
                <Text style={styles.closeText}>Đóng ✕</Text>
              </Pressable>
            </View>
            <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
              <Card>
                <Text style={styles.score}>{fmtScore10(selected.overallPercent)}</Text>
                <Text style={styles.sub}>
                  {[
                    selected.className || 'Chưa xếp lớp',
                    selected.grade ? `Khối ${selected.grade}` : '',
                    selected.schoolName,
                    selected.province,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
                <Text style={styles.metrics}>
                  Đăng nhập {selected.loginCount} lần · Gần nhất: {selected.lastLoginAt ?? 'Chưa ghi nhận'}
                </Text>
              </Card>

              <SectionTitle>Điểm kiểm tra đã ghi ({selected.scores.length})</SectionTitle>
              {selected.scores.length === 0 ? (
                <Text style={styles.sub}>Chưa có bài kiểm tra ghi điểm.</Text>
              ) : (
                selected.scores.map((sc) => (
                  <Card key={sc.id}>
                    <Text style={styles.name}>
                      {sc.testName}: {sc.score}/{sc.maxScore}
                    </Text>
                    <Text style={styles.sub}>
                      Ngày {sc.takenOn} {sc.weakTopic ? `· Cần ôn: ${sc.weakTopic}` : ''}
                    </Text>
                  </Card>
                ))
              )}

              <SectionTitle>Lượt luyện bài &amp; khóa học ({selected.attempts.length})</SectionTitle>
              {selected.attempts.slice(-10).reverse().map((at) => (
                <Card key={at.id}>
                  <Text style={styles.name}>{typeof at.lessonTitle === 'string' ? formatInlineTexForNativeText(at.lessonTitle) : at.lessonTitle}</Text>
                  <Text style={styles.sub}>
                    {typeof at.courseTitle === 'string' ? formatInlineTexForNativeText(at.courseTitle) : at.courseTitle} · Đúng {at.score}/{at.total} câu
                  </Text>
                </Card>
              ))}

              <SectionTitle>Chủ đề cần củng cố ({selected.weakTopics.length})</SectionTitle>
              {selected.weakTopics.length === 0 ? (
                <Text style={styles.sub}>Chưa phát hiện chủ đề sai lặp lại.</Text>
              ) : (
                <View style={styles.chipStrip}>
                  {selected.weakTopics.map((w) => (
                    <Chip
                      key={w.topic}
                      label={`${w.topic} (${w.wrong}/${w.total})`}
                      onPress={() => undefined}
                    />
                  ))}
                </View>
              )}
            </ScrollView>
          </View>
        ) : null}
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  kpiRow: { flexDirection: 'row', gap: 8 },
  kpiCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#dfe5df',
    paddingVertical: 10,
    alignItems: 'center',
  },
  kpiVal: { fontSize: 20, fontWeight: '800', color: ACCENT },
  kpiLbl: { fontSize: 11, color: '#5a665e' },
  topControls: { gap: 8 },
  searchInput: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#1c2420',
  },
  viewToggle: { flexDirection: 'row', gap: 8 },
  chipStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  rowItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#dfe5df',
    borderRadius: 12,
    padding: 12,
  },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridCol: { width: '48%' },
  name: { fontSize: 15, fontWeight: '700', color: '#1c2420' },
  sub: { fontSize: 12, color: '#5a665e' },
  metrics: { fontSize: 12, color: '#33413a', marginTop: 2 },
  score: { fontSize: 16, fontWeight: '800', color: ACCENT },
  scoreWarn: { color: '#d97706' },
  detailLink: { fontSize: 12, fontWeight: '700', color: ACCENT },
  modalWrap: { flex: 1, backgroundColor: '#F4F5F3', padding: 16, paddingTop: 48, gap: 12 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#1c2420' },
  closeText: { fontSize: 15, fontWeight: '800', color: ACCENT },
});

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../components/MobileInlineMathTitle';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ACCENT,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PrimaryButton,
  errorMessage,
} from '../../components/ui';
import {
  generateExamFromMatrix,
  listQuestionBank,
  type ExamMatrixSummary,
  type ExamQuestionType,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { normalizeVietnamese } from '../../lib/formatters';

const DEFAULT_SECTION_POINTS: Record<ExamQuestionType, number> = {
  multiple_choice: 3,
  true_false: 4,
  short_answer: 3,
  essay: 0,
};

const TYPE_LABELS: Record<ExamQuestionType, string> = {
  multiple_choice: 'Trắc nghiệm',
  true_false: 'Đúng/Sai',
  short_answer: 'Trả lời ngắn',
  essay: 'Tự luận',
};

function computeMatrixStats(matrix: ExamMatrixSummary): {
  totalQuestions: number;
  totalPoints: number;
} {
  const rows = matrix.rows ?? [];
  let totalQuestions = 0;
  const presentTypes = new Set<ExamQuestionType>();
  for (const r of rows) {
    const qty = Number(r.quantity) || 0;
    if (qty > 0) {
      totalQuestions += qty;
      presentTypes.add(r.questionType);
    }
  }
  const sp = matrix.sectionPoints ?? DEFAULT_SECTION_POINTS;
  let totalPoints = 0;
  for (const t of presentTypes) {
    const val = Number(sp[t] ?? DEFAULT_SECTION_POINTS[t] ?? 0);
    if (Number.isFinite(val) && val > 0) totalPoints += val;
  }
  return { totalQuestions, totalPoints };
}

function fmtPoints(value: number): string {
  return (Math.round(value * 100) / 100).toLocaleString('vi-VN', { maximumFractionDigits: 2 });
}

function extractGradeNumber(raw: string): string {
  const m = /\b(10|11|12)\b/.exec(String(raw ?? ''));
  return m ? m[1]! : String(raw ?? '').trim();
}

// Danh sách Ma trận đề dạng hàng ngang gọn (FlatList): tìm kiếm, lọc theo khối,
// xem chi tiết bảng đặc tả và sinh đề trực tiếp từ ma trận.
export default function TeacherMatricesScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const [search, setSearch] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'all' | '10' | '11' | '12'>('all');
  const [detailTarget, setDetailTarget] = useState<ExamMatrixSummary | null>(null);
  const [generateTarget, setGenerateTarget] = useState<ExamMatrixSummary | null>(null);
  const [versionCount, setVersionCount] = useState('1');
  const [firstCode, setFirstCode] = useState('');
  const [publishNow, setPublishNow] = useState(false);

  const bank = useQuery({
    queryKey: ['teacherBankExams', scope],
    queryFn: ({ signal }) => listQuestionBank(creds, { limit: 1, offset: 0 }, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 30_000,
  });

  const generateMut = useMutation({
    mutationFn: async () => {
      if (!generateTarget) throw new Error('Chưa chọn ma trận.');
      const cnt = Math.max(1, Math.min(8, Number(versionCount) || 1));
      const parsedFirst =
        firstCode.trim() && /^\d+$/.test(firstCode.trim()) ? Number(firstCode.trim()) : undefined;
      return generateExamFromMatrix(creds, {
        matrixId: generateTarget.id,
        versionCount: cnt,
        firstCode: parsedFirst,
        publish: publishNow,
      });
    },
    onSuccess: async (res) => {
      if (!res.ok) {
        const shortageLines = (res.shortages ?? [])
          .slice(0, 5)
          .map(
            (s) =>
              `• ${s.lesson} (${TYPE_LABELS[s.questionType] ?? s.questionType}, Mức ${s.level}): cần ${s.required}, hiện có ${s.available}`,
          )
          .join('\n');
        Alert.alert(
          'Chưa đủ câu hỏi để sinh đề',
          [res.blockedReason, shortageLines].filter(Boolean).join('\n\n') ||
            'Ngân hàng chưa đủ câu đã duyệt cho các ô của ma trận này.',
        );
        return;
      }
      setGenerateTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['teacherBankExams', scope] });
      Alert.alert(
        'Đã sinh đề thành công',
        `Tạo ${res.codes.length} mã đề: ${res.codes.join(', ')}.`,
        [
          { text: 'Ở lại', style: 'cancel' },
          ...(res.id
            ? [{ text: 'Xem đề vừa sinh', onPress: () => router.push(`/(teacher)/exam/${res.id}`) }]
            : []),
        ],
      );
    },
    onError: (err) => Alert.alert('Không sinh được đề', errorMessage(err)),
  });

  const allMatrices = bank.data?.matrices ?? [];
  const filtered = useMemo(() => {
    const q = normalizeVietnamese(search);
    return allMatrices.filter((m) => {
      if (gradeFilter !== 'all' && extractGradeNumber(m.grade) !== gradeFilter) return false;
      if (!q) return true;
      const lessonsHay = (m.rows ?? []).map((r) => r.lesson).join(' ');
      return (
        normalizeVietnamese(m.title).includes(q) ||
        normalizeVietnamese(m.grade).includes(q) ||
        normalizeVietnamese(lessonsHay).includes(q)
      );
    });
  }, [allMatrices, gradeFilter, search]);

  if (!teacherAuth) {
    return (
      <View style={styles.center}>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </View>
    );
  }

  const openGenerate = (matrix: ExamMatrixSummary) => {
    setVersionCount('1');
    setFirstCode('');
    setPublishNow(false);
    setGenerateTarget(matrix);
  };

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      {/* Bộ lọc cố định trên đầu: Tìm kiếm + Khối */}
      <View style={styles.filterBar}>
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm tên ma trận hoặc bài học…"
          placeholderTextColor="#8B968F"
          style={styles.searchInput}
          returnKeyType="search"
        />
        <View style={styles.chipRow}>
          <Chip label={`Tất cả (${allMatrices.length})`} active={gradeFilter === 'all'} onPress={() => setGradeFilter('all')} />
          {(['10', '11', '12'] as const).map((g) => (
            <Chip
              key={g}
              label={`Khối ${g}`}
              active={gradeFilter === g}
              onPress={() => setGradeFilter(gradeFilter === g ? 'all' : g)}
            />
          ))}
        </View>
      </View>

      {bank.isPending ? (
        <View style={styles.center}>
          <LoadingState />
        </View>
      ) : bank.isError ? (
        <View style={styles.center}>
          <ErrorState message={errorMessage(bank.error)} onRetry={() => void bank.refetch()} />
        </View>
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          refreshing={bank.isRefetching}
          onRefresh={() => void bank.refetch()}
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <EmptyState
              message={
                allMatrices.length === 0
                  ? 'Chưa có ma trận đề nào.'
                  : 'Không tìm thấy ma trận khớp bộ lọc.'
              }
            />
          }
          renderItem={({ item }) => {
            const { totalQuestions, totalPoints } = computeMatrixStats(item);
            const gradeLabel = item.grade.startsWith('Lớp') || item.grade.startsWith('Khối')
              ? item.grade
              : `Khối ${item.grade}`;
            return (
              <Pressable
                onPress={() => setDetailTarget(item)}
                style={({ pressed }) => [styles.rowCard, pressed && styles.pressed]}
              >
                <View style={styles.rowMain}>
                  <Text style={styles.rowTitle} numberOfLines={2}>
                    {typeof item.title === 'string' ? formatInlineTexForNativeText(item.title) : item.title}
                  </Text>
                  <Text style={styles.rowMeta} numberOfLines={1}>
                    {gradeLabel} · {item.durationMinutes} phút
                  </Text>
                  <Text style={styles.rowScale} numberOfLines={1}>
                    {totalQuestions} câu · {fmtPoints(totalPoints)} điểm
                  </Text>
                </View>
                <View style={styles.rowActions}>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      openGenerate(item);
                    }}
                    style={({ pressed }) => [styles.btnPrimarySm, pressed && styles.pressed]}
                    accessibilityRole="button"
                  >
                    <Text style={styles.btnPrimarySmText}>Sinh đề</Text>
                  </Pressable>
                  <Pressable
                    onPress={(e) => {
                      e.stopPropagation();
                      setDetailTarget(item);
                    }}
                    style={({ pressed }) => [styles.btnOutlineSm, pressed && styles.pressed]}
                    accessibilityRole="button"
                  >
                    <Text style={styles.btnOutlineSmText}>Chi tiết</Text>
                  </Pressable>
                </View>
              </Pressable>
            );
          }}
        />
      )}

      {/* Modal Chi tiết Ma trận */}
      <Modal
        visible={Boolean(detailTarget)}
        animationType="slide"
        onRequestClose={() => setDetailTarget(null)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle} numberOfLines={2}>
              {typeof detailTarget?.title === 'string' ? formatInlineTexForNativeText(detailTarget?.title) : detailTarget?.title}
            </Text>
            <Pressable onPress={() => setDetailTarget(null)} style={styles.modalCloseBtn}>
              <Text style={styles.modalCloseText}>Đóng</Text>
            </Pressable>
          </View>
          {detailTarget ? (() => {
            const stats = computeMatrixStats(detailTarget);
            return (
              <ScrollView contentContainerStyle={styles.modalBody}>
                <View style={styles.detailSummary}>
                  <Text style={styles.detailMeta}>
                    {detailTarget.grade} · {detailTarget.durationMinutes} phút · {stats.totalQuestions} câu ·{' '}
                    {fmtPoints(stats.totalPoints)} điểm
                  </Text>
                  <Text style={styles.rowMeta}>
                    {detailTarget.shuffleQuestions ? 'Có đảo câu' : 'Giữ thứ tự câu'} ·{' '}
                    {detailTarget.shuffleOptions ? 'Có đảo phương án' : 'Giữ phương án'}
                  </Text>
                </View>

                <Text style={styles.sectionLabel}>Cấu trúc dòng đặc tả ({detailTarget.rows.length} dòng)</Text>
                {detailTarget.rows.length === 0 ? (
                  <Text style={styles.rowMeta}>Ma trận chưa có dòng bài học nào.</Text>
                ) : (
                  detailTarget.rows.map((r, idx) => (
                    <View key={r.id ?? idx} style={styles.specRow}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={styles.specLesson}>{r.lesson}</Text>
                        <Text style={styles.rowMeta}>
                          {TYPE_LABELS[r.questionType] ?? r.questionType} · Mức {r.level}
                        </Text>
                      </View>
                      <View style={styles.qtyBadge}>
                        <Text style={styles.qtyBadgeText}>{r.quantity} câu</Text>
                      </View>
                    </View>
                  ))
                )}

                <View style={{ marginTop: 8 }}>
                  <PrimaryButton
                    title="⚡ Sinh đề từ ma trận này"
                    onPress={() => {
                      const target = detailTarget;
                      setDetailTarget(null);
                      openGenerate(target);
                    }}
                  />
                </View>
              </ScrollView>
            );
          })() : null}
        </SafeAreaView>
      </Modal>

      {/* Modal Sinh đề nhanh */}
      <Modal
        visible={Boolean(generateTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setGenerateTarget(null)}
      >
        <View style={styles.dialogBackdrop}>
          <View style={styles.dialogCard}>
            <Text style={styles.modalTitle} numberOfLines={2}>
              Sinh đề: {typeof generateTarget?.title === 'string' ? formatInlineTexForNativeText(generateTarget?.title) : generateTarget?.title}
            </Text>
            <Field
              label="Số mã đề cần sinh (1–8)"
              keyboardType="number-pad"
              value={versionCount}
              onChangeText={setVersionCount}
            />
            <Field
              label="Mã đề bắt đầu (tùy chọn, vd 101)"
              keyboardType="number-pad"
              value={firstCode}
              onChangeText={setFirstCode}
              placeholder="Để trống = ngẫu nhiên"
            />
            <View style={styles.switchRow}>
              <Text style={styles.switchLabel}>Mở ngay cho học sinh sau khi sinh</Text>
              <Switch value={publishNow} onValueChange={setPublishNow} trackColor={{ true: ACCENT }} />
            </View>
            <View style={styles.dialogBtns}>
              <Pressable
                onPress={() => setGenerateTarget(null)}
                style={styles.cancelBtn}
                disabled={generateMut.isPending}
              >
                <Text style={styles.cancelBtnText}>Hủy</Text>
              </Pressable>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title={generateMut.isPending ? 'Đang sinh…' : 'Sinh đề ngay'}
                  disabled={generateMut.isPending}
                  onPress={() => generateMut.mutate()}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F4F5F3' },
  center: { flex: 1, justifyContent: 'center', padding: 16 },
  filterBar: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E1E6E3',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  searchInput: {
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD9D2',
    backgroundColor: '#F9FBFA',
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#141917',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  listContent: { padding: 12, gap: 8, paddingBottom: 24 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE4DF',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  rowMain: { flex: 1, minWidth: 0, gap: 2 },
  rowTitle: { fontSize: 14.5, fontWeight: '800', color: '#141917' },
  rowMeta: { fontSize: 12.5, color: '#5A665E' },
  rowScale: { fontSize: 12.5, fontWeight: '700', color: ACCENT },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  btnPrimarySm: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: ACCENT,
  },
  btnPrimarySmText: { fontSize: 12.5, fontWeight: '800', color: '#FFFFFF' },
  btnOutlineSm: {
    paddingHorizontal: 10,
    paddingVertical: 6.5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#C5D4CB',
    backgroundColor: '#F7FAF8',
  },
  btnOutlineSmText: { fontSize: 12.5, fontWeight: '700', color: '#2B3A32' },
  pressed: { opacity: 0.78 },
  modalSafe: { flex: 1, backgroundColor: '#F4F5F3' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E1E6E3',
  },
  modalTitle: { flex: 1, fontSize: 16, fontWeight: '800', color: '#141917' },
  modalCloseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#EEF2EF',
  },
  modalCloseText: { fontSize: 13, fontWeight: '700', color: '#2B3A32' },
  modalBody: { padding: 14, gap: 10 },
  detailSummary: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE4DF',
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  detailMeta: { fontSize: 14, fontWeight: '800', color: ACCENT },
  sectionLabel: { fontSize: 14, fontWeight: '800', color: '#2B3A32', marginTop: 4 },
  specRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DCE4DF',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  specLesson: { fontSize: 13.5, fontWeight: '700', color: '#141917' },
  qtyBadge: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#E5F4EC',
  },
  qtyBadgeText: { fontSize: 12, fontWeight: '800', color: ACCENT },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 20, 0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  dialogCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    gap: 10,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  switchLabel: { flex: 1, fontSize: 13.5, color: '#1C2420' },
  dialogBtns: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#EEF2EF',
  },
  cancelBtnText: { fontSize: 14, fontWeight: '700', color: '#33413A' },
});

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { MathContent } from '../../../components/MathContent';
import {
  ACCENT,
  Card,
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
  aiGradeEssayAnswer,
  getExamAttemptEssayDetail,
  getExamLinkResults,
  resolveMediaUrl,
  saveTeacherEssayGrades,
  type TeacherCreds,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { formatHundredths } from '../../../lib/formatters';

const STATUS_LABELS: Record<string, string> = {
  in_progress: 'Đang làm',
  submitted: 'Đã nộp',
  auto_submitted: 'Tự nộp (hết giờ)',
};

function EssayGradingModal({
  creds,
  scope,
  linkId,
  attemptId,
  onClose,
}: {
  creds: TeacherCreds;
  scope: string;
  linkId: number;
  attemptId: number;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const detail = useQuery({
    queryKey: ['teacherAttemptEssay', scope, attemptId],
    queryFn: ({ signal }) => getExamAttemptEssayDetail(creds, attemptId, signal),
    staleTime: 10_000,
  });

  const [activeIdx, setActiveIdx] = useState(0);
  const [photoIdx, setPhotoIdx] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [zoomed, setZoomed] = useState(false);
  const [drafts, setDrafts] = useState<Record<number, { scoreText: string; comment: string }>>({});

  useEffect(() => {
    const essays = detail.data?.essays;
    if (!essays) return;
    setDrafts((prev) => {
      const next = { ...prev };
      for (const e of essays) {
        if (!next[e.questionId]) {
          next[e.questionId] = {
            scoreText:
              e.awardedPointsHundredths !== null
                ? String(Number((e.awardedPointsHundredths / 100).toFixed(2)))
                : '',
            comment: e.comment ?? '',
          };
        }
      }
      return next;
    });
  }, [detail.data]);

  useEffect(() => {
    setPhotoIdx(0);
    setRotation(0);
    setZoomed(false);
  }, [activeIdx]);

  const essays = detail.data?.essays ?? [];
  const current = essays[activeIdx] ?? essays[0] ?? null;

  const aiSuggest = useMutation({
    mutationFn: (questionId: number) => aiGradeEssayAnswer(creds, { attemptId, questionId }),
    onSuccess: (res, questionId) => {
      setDrafts((prev) => ({
        ...prev,
        [questionId]: {
          scoreText: String(Number((res.suggestedPointsHundredths / 100).toFixed(2))),
          comment: res.comment,
        },
      }));
      Alert.alert(
        'AI đã gợi ý điểm',
        `Đề xuất ${formatHundredths(res.suggestedPointsHundredths)}/${formatHundredths(res.maxPointsHundredths)}đ — thầy/cô kiểm tra lại trước khi chốt.`,
      );
    },
    onError: (err) => Alert.alert('AI chưa gợi ý được điểm', errorMessage(err)),
  });

  const saveAll = useMutation({
    mutationFn: () => {
      const grades = essays.map((e) => {
        const d = drafts[e.questionId] ?? { scoreText: '0', comment: '' };
        const parsed = Number(String(d.scoreText).replace(',', '.'));
        const rawH = Number.isFinite(parsed) && parsed >= 0 ? Math.round(parsed * 100) : 0;
        const clampedH = Math.max(0, Math.min(e.maxPointsHundredths, rawH));
        return {
          questionId: e.questionId,
          pointsHundredths: clampedH,
          comment: d.comment.trim(),
        };
      });
      return saveTeacherEssayGrades(creds, { attemptId, grades });
    },
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['teacherLinkResults', scope, linkId] }),
        queryClient.invalidateQueries({ queryKey: ['teacherAttemptEssay', scope, attemptId] }),
      ]);
      Alert.alert(
        'Đã chốt điểm Tự luận',
        `Tổng điểm mới: ${formatHundredths(res.score)} / ${formatHundredths(res.total)}đ.`,
      );
      onClose();
    },
    onError: (err) => Alert.alert('Chưa lưu được điểm Tự luận', errorMessage(err)),
  });

  const objScore = detail.data?.objectiveScore ?? 0;
  const objTotal = detail.data?.objectiveTotal ?? 0;
  const essayDraftSum = essays.reduce((sum, e) => {
    const d = drafts[e.questionId];
    const parsed = Number(String(d?.scoreText ?? '').replace(',', '.'));
    const h =
      Number.isFinite(parsed) && parsed >= 0
        ? Math.min(e.maxPointsHundredths, Math.round(parsed * 100))
        : 0;
    return sum + h;
  }, 0);
  const essayMaxSum = essays.reduce((sum, e) => sum + e.maxPointsHundredths, 0);
  const previewTotal = Math.min(1000, objScore + essayDraftSum);
  const previewMax = Math.min(1000, objTotal + essayMaxSum);

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.modalSafe}>
        <View style={styles.modalHeader}>
          <View style={{ flex: 1 }}>
            <Text style={styles.modalTitle} numberOfLines={1}>
              Chấm TL · {detail.data?.studentName || 'Học sinh'}
            </Text>
            <Text style={styles.modalSub}>
              TN {formatHundredths(objScore)}/{formatHundredths(objTotal)} · TL {formatHundredths(essayDraftSum)}/
              {formatHundredths(essayMaxSum)} · Tổng {formatHundredths(previewTotal)}/{formatHundredths(previewMax)}đ
            </Text>
          </View>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeBtnText}>Đóng</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
          {detail.isPending ? (
            <LoadingState />
          ) : detail.error || !detail.data ? (
            <ErrorState message={errorMessage(detail.error)} onRetry={() => void detail.refetch()} />
          ) : !current ? (
            <EmptyState message="Bài nộp này không có câu Tự luận." />
          ) : (
            <>
              {essays.length > 1 ? (
                <View style={styles.chipRow}>
                  {essays.map((e, i) => (
                    <Chip
                      key={e.questionId}
                      label={`Câu ${e.position}`}
                      active={i === activeIdx}
                      onPress={() => setActiveIdx(i)}
                    />
                  ))}
                </View>
              ) : null}

              {/* Ảnh bài làm của học sinh (phóng to / xoay 90° chỉ 1 chạm) */}
              <Card>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionLabel}>Ảnh bài làm ({current.photos.length})</Text>
                  {current.photos.length > 0 ? (
                    <View style={styles.toolBtns}>
                      <Pressable onPress={() => setZoomed((z) => !z)} style={styles.miniToolBtn}>
                        <Text style={styles.miniToolText}>{zoomed ? 'Thu nhỏ' : '🔍 Phóng to'}</Text>
                      </Pressable>
                      <Pressable onPress={() => setRotation((r) => (r + 90) % 360)} style={styles.miniToolBtn}>
                        <Text style={styles.miniToolText}>↻ Xoay 90°</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
                {current.photos.length > 0 ? (
                  <>
                    <ScrollView horizontal={zoomed} style={styles.photoStageWrap}>
                      <Image
                        source={{
                          uri:
                            resolveMediaUrl(
                              current.photos[photoIdx]?.url ?? current.photos[0]?.url ?? '',
                            ) ?? '',
                        }}
                        style={[
                          styles.photoStageImg,
                          zoomed && styles.photoStageImgZoomed,
                          { transform: [{ rotate: `${rotation}deg` }] },
                        ]}
                        resizeMode="contain"
                      />
                    </ScrollView>
                    {current.photos.length > 1 ? (
                      <View style={styles.chipRow}>
                        {current.photos.map((p, idx) => (
                          <Chip
                            key={p.key || idx}
                            label={`Ảnh ${idx + 1}`}
                            active={idx === photoIdx}
                            onPress={() => {
                              setPhotoIdx(idx);
                              setRotation(0);
                            }}
                          />
                        ))}
                      </View>
                    ) : null}
                  </>
                ) : (
                  <Text style={styles.muted}>Học sinh không gửi ảnh chụp cho câu này.</Text>
                )}
                {current.studentText.trim() ? (
                  <View style={styles.studentTextBox}>
                    <Text style={styles.sectionLabel}>Lời giải gõ chữ:</Text>
                    <Text style={styles.bodyText}>{current.studentText}</Text>
                  </View>
                ) : null}
              </Card>

              {/* Đề bài & Biểu điểm chuẩn */}
              <Card>
                <Text style={styles.sectionLabel}>
                  Đề bài Câu {current.position} (tối đa {formatHundredths(current.maxPointsHundredths)}đ)
                </Text>
                <MathContent tex={current.promptTex} autoHeight />
                <Text style={[styles.sectionLabel, { marginTop: 8, color: ACCENT }]}>
                  Biểu điểm &amp; Đáp án chuẩn
                </Text>
                {current.explanationTex ? (
                  <MathContent tex={current.explanationTex} autoHeight />
                ) : (
                  <Text style={styles.muted}>Chưa nhập biểu điểm.</Text>
                )}
              </Card>

              {/* Nhập điểm + Nhận xét + AI gợi ý + Chốt điểm */}
              <Card>
                <Text style={styles.sectionLabel}>
                  Điểm câu {current.position} (tối đa {formatHundredths(current.maxPointsHundredths)}đ)
                </Text>
                <View style={styles.scoreInputRow}>
                  <TextInput
                    style={styles.scoreInput}
                    keyboardType="decimal-pad"
                    value={drafts[current.questionId]?.scoreText ?? ''}
                    placeholder="0"
                    onChangeText={(raw) => {
                      const maxF = current.maxPointsHundredths / 100;
                      const num = Number(raw.replace(',', '.'));
                      const val =
                        raw !== '' && Number.isFinite(num) && num > maxF
                          ? String(Number(maxF.toFixed(2)))
                          : raw;
                      setDrafts((prev) => ({
                        ...prev,
                        [current.questionId]: {
                          scoreText: val,
                          comment: prev[current.questionId]?.comment ?? '',
                        },
                      }));
                    }}
                  />
                  <Text style={styles.scoreCapText}>
                    / {formatHundredths(current.maxPointsHundredths)}đ
                  </Text>
                </View>

                <Text style={styles.sectionLabel}>Nhận xét ngắn (1–2 dòng)</Text>
                <TextInput
                  style={styles.commentInput}
                  multiline
                  numberOfLines={2}
                  maxLength={600}
                  value={drafts[current.questionId]?.comment ?? ''}
                  placeholder="Vd: Tìm đúng q = 3 (+0,5đ), thiếu điều kiện kết luận."
                  placeholderTextColor="#8b968e"
                  onChangeText={(text) =>
                    setDrafts((prev) => ({
                      ...prev,
                      [current.questionId]: {
                        scoreText: prev[current.questionId]?.scoreText ?? '',
                        comment: text,
                      },
                    }))
                  }
                />

                <Pressable
                  disabled={aiSuggest.isPending}
                  onPress={() => aiSuggest.mutate(current.questionId)}
                  style={({ pressed }) => [styles.aiBtn, pressed && { opacity: 0.75 }]}
                >
                  <Text style={styles.aiBtnText}>
                    {aiSuggest.isPending ? 'Đang phân tích ảnh…' : '✨ AI chấm gợi ý'}
                  </Text>
                </Pressable>

                <PrimaryButton
                  title={saveAll.isPending ? 'Đang lưu…' : 'Chốt điểm'}
                  disabled={saveAll.isPending}
                  onPress={() => saveAll.mutate()}
                />
              </Card>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

// Kết quả một link thi: tổng hợp + danh sách lượt làm + chấm Tự luận.
export default function TeacherLinkResultsScreen() {
  const { linkId: linkIdParam } = useLocalSearchParams<{ linkId: string }>();
  const linkId = Number(linkIdParam);
  const { teacherAuth } = useAuth();
  const creds = teacherAuth?.creds ?? {};
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';
  const [gradingAttemptId, setGradingAttemptId] = useState<number | null>(null);

  const results = useQuery({
    queryKey: ['teacherLinkResults', scope, linkId],
    queryFn: ({ signal }) => getExamLinkResults(creds, linkId, signal),
    enabled: Boolean(teacherAuth) && Number.isFinite(linkId),
    staleTime: 15_000,
  });

  const summary = useMemo(() => {
    const all = results.data?.results ?? [];
    const submitted = all.filter((r) => r.status !== 'in_progress');
    const scored = submitted.filter((r) => r.score !== null);
    const pendingEssays = all.filter((r) => r.essayStatus === 'pending_essay').length;
    const average =
      scored.length > 0 ? scored.reduce((sum, r) => sum + (r.score ?? 0), 0) / scored.length : null;
    return {
      total: all.length,
      submitted: submitted.length,
      inProgress: all.length - submitted.length,
      pendingEssays,
      average,
    };
  }, [results.data]);

  if (!teacherAuth) {
    return (
      <Screen header>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }
  if (results.isPending) {
    return (
      <Screen header>
        <LoadingState />
      </Screen>
    );
  }
  if (results.isError) {
    return (
      <Screen header>
        <ErrorState message={errorMessage(results.error)} onRetry={() => void results.refetch()} />
      </Screen>
    );
  }

  const sorted = [...results.data.results].sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  return (
    <Screen header refreshing={results.isRefetching} onRefresh={() => void results.refetch()}>
      <View style={styles.row}>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{summary.total}</Text>
          <Text style={styles.statLabel}>Lượt bắt đầu</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{summary.submitted}</Text>
          <Text style={styles.statLabel}>Đã nộp</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={[styles.statValue, summary.pendingEssays > 0 && { color: '#c2410c' }]}>
            {summary.pendingEssays > 0 ? summary.pendingEssays : summary.inProgress}
          </Text>
          <Text style={styles.statLabel}>
            {summary.pendingEssays > 0 ? 'Chờ chấm TL' : 'Đang làm'}
          </Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statValue}>{formatHundredths(summary.average)}</Text>
          <Text style={styles.statLabel}>Điểm TB</Text>
        </View>
      </View>

      <SectionTitle>Chi tiết lượt làm</SectionTitle>
      {sorted.length === 0 ? (
        <EmptyState message="Chưa có học sinh nào vào link này." />
      ) : (
        sorted.map((result) => (
          <Card key={result.attemptId}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>
                {result.studentName}
                {result.isGuest ? ' (khách)' : ''}
              </Text>
              <Text style={styles.scoreValue}>
                {result.score !== null
                  ? `${formatHundredths(result.score)}${result.total !== null ? `/${formatHundredths(result.total)}` : ''}${result.essayStatus === 'pending_essay' ? ' (TN)' : ''}`
                  : '—'}
              </Text>
            </View>
            <View style={styles.rowBetween}>
              <Text style={[styles.muted, { flex: 1 }]}>
                {result.studentClass ? `${result.studentClass} · ` : ''}
                {STATUS_LABELS[result.status] ?? result.status}
                {result.tabSwitchCount > 0 ? ` · Chuyển tab ${result.tabSwitchCount} lần` : ''}
              </Text>
              {result.essayStatus === 'pending_essay' ? (
                <Pressable
                  onPress={() => setGradingAttemptId(result.attemptId)}
                  style={styles.pendingTlBadge}
                >
                  <Text style={styles.pendingTlText}>Chờ chấm TL</Text>
                </Pressable>
              ) : result.essayStatus === 'graded' ? (
                <Pressable
                  onPress={() => setGradingAttemptId(result.attemptId)}
                  style={styles.gradedTlBadge}
                >
                  <Text style={styles.gradedTlText}>Đã chấm TL</Text>
                </Pressable>
              ) : null}
            </View>
            {result.studentEmail ? <Text style={styles.muted}>{result.studentEmail}</Text> : null}
          </Card>
        ))
      )}

      {gradingAttemptId !== null ? (
        <EssayGradingModal
          creds={creds}
          scope={scope}
          linkId={linkId}
          attemptId={gradingAttemptId}
          onClose={() => setGradingAttemptId(null)}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  statCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#dfe5df',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 2,
  },
  statValue: { fontSize: 20, fontWeight: '800', color: ACCENT },
  statLabel: { fontSize: 11, color: '#5a665e', textAlign: 'center' },
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420', flex: 1 },
  muted: { fontSize: 13.5, color: '#5a665e' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  scoreValue: { fontSize: 15.5, fontWeight: '800', color: ACCENT },
  pendingTlBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#ffedd5',
    borderWidth: 1,
    borderColor: '#fb923c',
  },
  pendingTlText: { fontSize: 12, fontWeight: '800', color: '#c2410c' },
  gradedTlBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#e3efe9',
    borderWidth: 1,
    borderColor: '#86c5ab',
  },
  gradedTlText: { fontSize: 12, fontWeight: '800', color: ACCENT },

  modalSafe: { flex: 1, backgroundColor: '#f7f5f0' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#dce3de',
  },
  modalTitle: { fontSize: 16, fontWeight: '800', color: '#1c2420' },
  modalSub: { fontSize: 12.5, color: '#5a665e', marginTop: 2 },
  closeBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, backgroundColor: '#eef3ef' },
  closeBtnText: { fontSize: 13.5, fontWeight: '700', color: '#1c2420' },
  modalBody: { padding: 14, gap: 12 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  sectionLabel: { fontSize: 13.5, fontWeight: '700', color: '#1c2420' },
  toolBtns: { flexDirection: 'row', gap: 6 },
  miniToolBtn: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cbd6cf',
    backgroundColor: '#f5f8f6',
  },
  miniToolText: { fontSize: 12, fontWeight: '700', color: '#1c2420' },
  photoStageWrap: {
    backgroundColor: '#eef3ef',
    borderRadius: 10,
    minHeight: 240,
  },
  photoStageImg: { width: '100%', height: 300, borderRadius: 8 },
  photoStageImgZoomed: { width: 620, height: 520 },
  studentTextBox: {
    backgroundColor: '#f7faf8',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#dce4df',
    gap: 4,
  },
  bodyText: { fontSize: 14, color: '#1c2420', lineHeight: 20 },
  scoreInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scoreInput: {
    width: 100,
    borderWidth: 1.5,
    borderColor: ACCENT,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
    backgroundColor: '#fff',
    color: '#1c2420',
  },
  scoreCapText: { fontSize: 15, fontWeight: '700', color: '#5a665e' },
  commentInput: {
    borderWidth: 1,
    borderColor: '#cfd8d1',
    borderRadius: 10,
    padding: 10,
    minHeight: 62,
    textAlignVertical: 'top',
    fontSize: 14,
    color: '#1c2420',
    backgroundColor: '#fff',
  },
  aiBtn: {
    paddingVertical: 11,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#ea580c',
    backgroundColor: '#fff7ed',
    alignItems: 'center',
  },
  aiBtnText: { fontSize: 14.5, fontWeight: '800', color: '#c2410c' },
});

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from './MobileInlineMathTitle';
import { useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import type { TeacherCreds } from '../lib/api';
import {
  bindExamQuestionVideoAdminMobile,
  cloneExamWithNumberSwapMobile,
  getCourseExamPackStudioMobile,
  getExamSlotQuestionsAdminMobile,
  linkExamToShowroomSlotMobile,
  unlinkExamFromShowroomSlotMobile,
} from '../lib/todaySyncApi';
import { ACCENT, Card, Chip, PrimaryButton, errorMessage } from './ui';

export function MobileTeacherExamPackStudio({
  courseId,
  creds,
}: {
  courseId: number;
  creds: TeacherCreds;
}) {
  const queryClient = useQueryClient();
  const [pickingSlot, setPickingSlot] = useState<{
    slotNumber: number;
    variantRole: 'original' | 'twin';
  } | null>(null);
  const [pickSource, setPickSource] = useState<'generated' | 'library'>('generated');
  const [examSearch, setExamSearch] = useState('');

  const [videoDrawer, setVideoDrawer] = useState<{
    slotNumber: number;
    sourceKind: 'generated' | 'library';
    examId: number;
    title: string;
  } | null>(null);
  const [onlyHard, setOnlyHard] = useState<boolean>(true);
  const [editingQPos, setEditingQPos] = useState<number | null>(null);
  const [customUrl, setCustomUrl] = useState<string>('');
  const [customTitle, setCustomTitle] = useState<string>('');

  const studioQuery = useQuery({
    queryKey: ['mobile-exam-pack-studio', courseId],
    queryFn: ({ signal }) => getCourseExamPackStudioMobile(creds, courseId, signal),
    enabled: courseId > 0,
  });

  const slotQsQuery = useQuery({
    queryKey: ['mobile-slot-qs', videoDrawer?.sourceKind, videoDrawer?.examId],
    queryFn: () =>
      getExamSlotQuestionsAdminMobile(creds, {
        sourceKind: videoDrawer!.sourceKind,
        examId: videoDrawer!.examId,
      }),
    enabled: Boolean(videoDrawer),
  });

  const linkMut = useMutation({
    mutationFn: (examId: number) =>
      linkExamToShowroomSlotMobile(creds, {
        courseId,
        slotNumber: pickingSlot!.slotNumber,
        variantRole: pickingSlot!.variantRole,
        sourceKind: pickSource,
        examId,
        durationMinutes: 90,
        isFreePreview: pickingSlot!.slotNumber === 1 && pickingSlot!.variantRole === 'original',
      }),
    onSuccess: async () => {
      setPickingSlot(null);
      await queryClient.invalidateQueries({ queryKey: ['mobile-exam-pack-studio', courseId] });
      Alert.alert('Thành công', 'Đã gắn đề vào Slot và cấp link thi trực tuyến.');
    },
    onError: (err) => Alert.alert('Lỗi gắn đề', errorMessage(err)),
  });

  const unlinkMut = useMutation({
    mutationFn: (p: { slotNumber: number; variantRole: 'original' | 'twin' }) =>
      unlinkExamFromShowroomSlotMobile(creds, { courseId, ...p }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['mobile-exam-pack-studio', courseId] });
    },
    onError: (err) => Alert.alert('Lỗi gỡ đề', errorMessage(err)),
  });

  const cloneMut = useMutation({
    mutationFn: (p: { sourceGeneratedExamId: number; slotNumber: number; title: string }) =>
      cloneExamWithNumberSwapMobile(creds, {
        sourceGeneratedExamId: p.sourceGeneratedExamId,
        targetTitle: `${p.title} — Đề tương tự đổi số 1–1`,
        autoLinkCourseId: courseId,
        slotNumber: p.slotNumber,
        approveImmediately: true,
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['mobile-exam-pack-studio', courseId] });
      Alert.alert('Đã nhân bản Đề đổi số 1–1', 'Toàn bộ câu đổi số đã tự động kế thừa video giải của câu gốc.');
    },
    onError: (err) => Alert.alert('Chưa nhân bản được', errorMessage(err)),
  });

  const bindVideoMut = useMutation({
    mutationFn: (p: {
      bankQuestionId: number | null;
      libraryQuestionId: number | null;
      solutionVideoId?: number | null;
      videoTitle?: string;
      videoUrl?: string;
      clearVideo?: boolean;
    }) => bindExamQuestionVideoAdminMobile(creds, p),
    onSuccess: async () => {
      setEditingQPos(null);
      setCustomUrl('');
      await queryClient.invalidateQueries({ queryKey: ['mobile-slot-qs'] });
      await queryClient.invalidateQueries({ queryKey: ['mobile-exam-pack-studio', courseId] });
      Alert.alert('Đã lưu video cho câu hỏi', 'Mọi đề dùng chung câu này và đề đổi số 1–1 đều tự động có video.');
    },
    onError: (err) => Alert.alert('Lỗi gắn video', errorMessage(err)),
  });

  const studio = studioQuery.data;
  if (!studio) return null;

  const candidates = (pickSource === 'generated' ? studio.generatedExams : studio.libraryExams).filter(
    (c) =>
      !examSearch.trim() ||
      `${c.title} ${c.subtitle}`.toLowerCase().includes(examSearch.trim().toLowerCase()),
  );

  const visibleQs = (slotQsQuery.data?.questions ?? []).filter((q) => (!onlyHard ? true : q.level >= 3));

  return (
    <Card>
      <Text style={styles.title}>
        🎯 Bộ đề {studio.recommendedSlotCount}+{studio.recommendedSlotCount} &amp; Đấu nối Video từng câu hỏi
      </Text>
      <Text style={styles.note}>
        Video được gắn 1 lần duy nhất trực tiếp lên thực thể Câu hỏi và tự động kế thừa sang Đề đổi số 1–1.
      </Text>

      <View style={{ gap: 10, marginTop: 6 }}>
        {studio.slots.map((slot) => (
          <View key={slot.slotNumber} style={styles.slotCard}>
            <Text style={styles.slotLabel}>
              CẶP ĐỀ #{String(slot.slotNumber).padStart(2, '0')}
            </Text>

            {/* Đề gốc */}
            <View style={styles.block}>
              <Text style={styles.roleTitle}>
                1. Đề chuẩn gốc: {slot.original ? slot.original.title : 'Chưa chọn'}
              </Text>
              {slot.original ? (
                <Text style={styles.meta}>
                  {slot.original.questionCount} câu · 🎬 {slot.original.videoBoundCount}/
                  {slot.original.questionCount} câu có video (M3–M4: {slot.original.hardVideoBoundCount}/
                  {slot.original.hardQuestionCount})
                </Text>
              ) : null}
              <View style={styles.btnRow}>
                <Chip
                  label={slot.original ? 'Đổi đề gốc' : '＋ Chọn đề gốc'}
                  onPress={() => setPickingSlot({ slotNumber: slot.slotNumber, variantRole: 'original' })}
                />
                {slot.original ? (
                  <>
                    <Chip
                      label={`🎬 Gắn video câu (${slot.original.videoBoundCount})`}
                      active
                      onPress={() =>
                        setVideoDrawer({
                          slotNumber: slot.slotNumber,
                          sourceKind: slot.original!.sourceKind,
                          examId: slot.original!.examId,
                          title: slot.original!.title,
                        })
                      }
                    />
                    <Chip
                      label="Gỡ"
                      onPress={() =>
                        unlinkMut.mutate({ slotNumber: slot.slotNumber, variantRole: 'original' })
                      }
                    />
                  </>
                ) : null}
              </View>
            </View>

            {/* Đề đổi số 1-1 */}
            <View style={[styles.block, styles.twinBlock]}>
              <Text style={styles.roleTitle}>
                2. Đề đổi số 1–1: {slot.twin ? slot.twin.title : 'Chưa gắn'}
              </Text>
              {slot.twin ? (
                <Text style={styles.meta}>
                  {slot.twin.questionCount} câu · 🎬 Kế thừa {slot.twin.videoBoundCount} video
                </Text>
              ) : null}
              <View style={styles.btnRow}>
                {slot.original?.sourceKind === 'generated' ? (
                  <Chip
                    label={cloneMut.isPending ? 'Đang nhân bản…' : '✨ AI Nhân bản đổi số 1–1'}
                    active={!slot.twin}
                    onPress={() =>
                      cloneMut.mutate({
                        sourceGeneratedExamId: slot.original!.examId,
                        slotNumber: slot.slotNumber,
                        title: slot.original!.title,
                      })
                    }
                  />
                ) : null}
                <Chip
                  label={slot.twin ? 'Đổi đề 1–1' : '＋ Chọn đề có sẵn'}
                  onPress={() => setPickingSlot({ slotNumber: slot.slotNumber, variantRole: 'twin' })}
                />
                {slot.twin ? (
                  <Chip
                    label="Gỡ"
                    onPress={() =>
                      unlinkMut.mutate({ slotNumber: slot.slotNumber, variantRole: 'twin' })
                    }
                  />
                ) : null}
              </View>
            </View>
          </View>
        ))}
      </View>

      {/* Modal chọn đề */}
      <Modal visible={Boolean(pickingSlot)} animationType="slide" onRequestClose={() => setPickingSlot(null)}>
        <View style={styles.modalWrap}>
          <View style={styles.modalHead}>
            <Text style={styles.title}>
              Chọn đề cho Cặp #{String(pickingSlot?.slotNumber ?? 1).padStart(2, '0')}
            </Text>
            <Pressable onPress={() => setPickingSlot(null)}>
              <Text style={styles.closeBtn}>Đóng ✕</Text>
            </Pressable>
          </View>
          <View style={styles.btnRow}>
            <Chip
              label={`Đề Ma trận (${studio.generatedExams.length})`}
              active={pickSource === 'generated'}
              onPress={() => setPickSource('generated')}
            />
            <Chip
              label={`Thư viện đề (${studio.libraryExams.length})`}
              active={pickSource === 'library'}
              onPress={() => setPickSource('library')}
            />
          </View>
          <TextInput
            value={examSearch}
            onChangeText={setExamSearch}
            placeholder="Tìm tên đề hoặc trường…"
            placeholderTextColor="#9aa39c"
            style={styles.input}
          />
          <ScrollView style={{ flex: 1 }}>
            {candidates.slice(0, 80).map((c) => (
              <Pressable
                key={`${c.sourceKind}-${c.id}`}
                style={styles.candidateRow}
                onPress={() => linkMut.mutate(c.id)}
              >
                <Text style={styles.roleTitle}>{typeof c.title === 'string' ? formatInlineTexForNativeText(c.title) : c.title}</Text>
                <Text style={styles.meta}>{typeof c.subtitle === 'string' ? formatInlineTexForNativeText(c.subtitle) : c.subtitle}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </Modal>

      {/* Modal đấu nối Video từng câu */}
      <Modal visible={Boolean(videoDrawer)} animationType="slide" onRequestClose={() => setVideoDrawer(null)}>
        <View style={styles.modalWrap}>
          <View style={styles.modalHead}>
            <Text style={styles.title}>🎬 Video từng câu — {typeof videoDrawer?.title === 'string' ? formatInlineTexForNativeText(videoDrawer?.title) : videoDrawer?.title}</Text>
            <Pressable onPress={() => setVideoDrawer(null)}>
              <Text style={styles.closeBtn}>Đóng ✕</Text>
            </Pressable>
          </View>
          <View style={styles.btnRow}>
            <Chip
              label="Chỉ câu chốt điểm (M3–M4)"
              active={onlyHard}
              onPress={() => setOnlyHard(true)}
            />
            <Chip label="Tất cả câu" active={!onlyHard} onPress={() => setOnlyHard(false)} />
          </View>
          <ScrollView style={{ flex: 1 }}>
            {visibleQs.map((q) => (
              <View key={q.position} style={styles.qItem}>
                <Text style={styles.roleTitle}>
                  Câu {q.position} (M{q.level}) ·{' '}
                  {q.hasSolutionVideo ? `🎬 ${q.videoTitle || 'Đã có video'}` : 'Chưa gắn video'}
                </Text>
                <Text style={styles.meta} numberOfLines={2}>
                  {q.promptTex}
                </Text>
                <View style={styles.btnRow}>
                  <Chip
                    label={q.hasSolutionVideo ? 'Đổi video' : '＋ Gắn video'}
                    onPress={() => {
                      setEditingQPos(editingQPos === q.position ? null : q.position);
                      setCustomTitle(q.videoTitle ?? `Video chữa Câu ${q.position}`);
                      setCustomUrl(q.videoUrl ?? '');
                    }}
                  />
                  {q.hasSolutionVideo ? (
                    <Chip
                      label="Gỡ video"
                      onPress={() =>
                        bindVideoMut.mutate({
                          bankQuestionId: q.bankQuestionId,
                          libraryQuestionId: q.libraryQuestionId,
                          clearVideo: true,
                        })
                      }
                    />
                  ) : null}
                </View>

                {editingQPos === q.position ? (
                  <View style={{ gap: 8, marginTop: 6 }}>
                    <TextInput
                      value={customTitle}
                      onChangeText={setCustomTitle}
                      placeholder="Tiêu đề video"
                      placeholderTextColor="#9aa39c"
                      style={styles.input}
                    />
                    <TextInput
                      value={customUrl}
                      onChangeText={setCustomUrl}
                      placeholder="Dán URL video hoặc chọn nhanh từ kho bên dưới"
                      placeholderTextColor="#9aa39c"
                      style={styles.input}
                    />
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {studio.solutionVideos.slice(0, 20).map((v) => (
                          <Chip
                            key={v.id}
                            label={`#${v.id} ${v.title.slice(0, 24)}`}
                            onPress={() =>
                              bindVideoMut.mutate({
                                bankQuestionId: q.bankQuestionId,
                                libraryQuestionId: q.libraryQuestionId,
                                solutionVideoId: v.id,
                                videoTitle: v.title,
                              })
                            }
                          />
                        ))}
                      </View>
                    </ScrollView>
                    <PrimaryButton
                      title={bindVideoMut.isPending ? 'Đang lưu…' : 'Lưu URL video này'}
                      disabled={!customUrl.trim() || bindVideoMut.isPending}
                      onPress={() =>
                        bindVideoMut.mutate({
                          bankQuestionId: q.bankQuestionId,
                          libraryQuestionId: q.libraryQuestionId,
                          videoTitle: customTitle,
                          videoUrl: customUrl,
                        })
                      }
                    />
                  </View>
                ) : null}
              </View>
            ))}
          </ScrollView>
        </View>
      </Modal>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '800', color: '#1c2420', flex: 1 },
  note: { fontSize: 12, color: '#5a665e', lineHeight: 17 },
  slotCard: {
    borderWidth: 1,
    borderColor: '#dfe5df',
    borderRadius: 11,
    padding: 11,
    gap: 8,
    backgroundColor: '#F8FAF8',
  },
  slotLabel: { fontSize: 12, fontWeight: '800', color: ACCENT },
  block: { gap: 4 },
  twinBlock: { borderTopWidth: 1, borderTopColor: '#e2e8e4', paddingTop: 8 },
  roleTitle: { fontSize: 14, fontWeight: '700', color: '#1c2420' },
  meta: { fontSize: 12, color: '#5a665e' },
  btnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  modalWrap: { flex: 1, backgroundColor: '#F4F5F3', padding: 16, paddingTop: 48, gap: 12 },
  modalHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  closeBtn: { fontSize: 15, fontWeight: '800', color: ACCENT },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#1c2420',
  },
  candidateRow: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#dfe5df',
    gap: 2,
  },
  qItem: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#dfe5df',
    gap: 4,
  },
});

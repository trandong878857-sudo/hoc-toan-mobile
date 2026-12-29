import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { callAction } from '../lib/api';
import { formatGradeLabel } from '../lib/formatters';
import {
  MOBILE_TRIPWIRE_SWITCH_OPTIONS,
  getCourseCommercialDetailMobile,
  setStudentTripwireTarget,
  type MobileTripwirePassInfo,
  type MobileTripwireTargetKey,
} from '../lib/todaySyncApi';
import { MathContent } from './MathContent';
import { formatInlineTexForNativeText } from './MobileInlineMathTitle';
import { ACCENT, Card, Chip, PrimaryButton, errorMessage } from './ui';

function formatVnDateDeterministic(epochMs: number): string {
  if (!Number.isFinite(epochMs) || epochMs <= 0) return '';
  const d = new Date(epochMs);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function formatTripwireValidityMobile(pass: MobileTripwirePassInfo): string {
  if (!pass.active || pass.remainingHours <= 0) return 'Đã hết hạn 7 ngày';
  const days = Math.floor(pass.remainingHours / 24);
  const hrs = pass.remainingHours % 24;
  const remText = days > 0 ? `Còn ${days} ngày${hrs > 0 ? ` ${hrs} giờ` : ''}` : `Còn ${hrs} giờ`;
  const dateStr = formatVnDateDeterministic(pass.expiresAt);
  return dateStr ? `${remText} (đến ${dateStr})` : remText;
}

export function MobileCourseCommercialPanel({
  courseId,
  activeLessonId,
  sessionToken,
  hideLockedCard = false,
  onOpenStudyRoom,
}: {
  courseId: number;
  activeLessonId?: number | null;
  sessionToken?: string | null;
  hideLockedCard?: boolean;
  onOpenStudyRoom?: (linkedCourseId: number) => void;
}) {
  const queryClient = useQueryClient();
  const [sbtTab, setSbtTab] = useState<'sgk' | 'sbt'>('sgk');
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});
  const [mobileCode, setMobileCode] = useState('');

  const detailQuery = useQuery({
    queryKey: ['mobile-course-commercial-detail', courseId, sessionToken ?? ''],
    queryFn: ({ signal }) =>
      getCourseCommercialDetailMobile(courseId, sessionToken ?? undefined, signal),
    enabled: courseId > 0 && Boolean(sessionToken),
  });

  const redeemMobileMut = useMutation({
    mutationFn: (rawCode: string) =>
      callAction<{ ok: true; courseId: number; courseTitle: string }>('redeemAnyActivationCode', {
        code: rawCode.trim(),
        expectedCourseId: courseId,
        sessionToken: sessionToken ?? undefined,
      }),
    onSuccess: async (res) => {
      setMobileCode('');
      await queryClient.invalidateQueries({ queryKey: ['mobile-course-commercial-detail'] });
      Alert.alert('Đã mở khóa thành công', `Gói "${res.courseTitle}" đã mở trọn bộ cho tài khoản của em!`);
    },
    onError: (err) => {
      Alert.alert('Chưa mở được mã', err instanceof Error ? err.message : String(err));
    },
  });

  const switchTargetMut = useMutation({
    mutationFn: (target: MobileTripwireTargetKey) =>
      setStudentTripwireTarget({ target, sessionToken }),
    retry: false,
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ['mobile-course-commercial-detail', courseId],
      });
    },
    onError: (err) => {
      Alert.alert('Chưa đổi được mục tiêu', errorMessage(err));
    },
  });

  const data = detailQuery.data;
  if (!data) return null;
  if (!data.enrolled) {
    if (hideLockedCard) return null;
    return (
      <Card>
        <Text style={styles.heading}>🔑 Mở Phòng Luyện Đề Bằng Mã Kích Hoạt</Text>
        <Text style={styles.sub}>
          Nếu thầy đã thêm Email của em vào danh sách lớp học thêm thực tế, em chỉ cần đăng nhập đúng Email đó là gói tự mở sẵn! Nếu thầy cấp mã kích hoạt riêng lẻ, nhập mã dưới đây để mở ngay:
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 10, alignItems: 'center' }}>
          <TextInput
            value={mobileCode}
            onChangeText={(t) => setMobileCode(t.toUpperCase())}
            placeholder="HT-XXXXXX-XXXXXX"
            autoCapitalize="characters"
            autoCorrect={false}
            style={{
              flex: 1,
              borderWidth: 1,
              borderColor: 'rgba(148,163,184,0.45)',
              borderRadius: 10,
              paddingHorizontal: 12,
              paddingVertical: 9,
              fontWeight: '800',
            }}
          />
          <Pressable
            style={[
              styles.primaryMiniBtn,
              { opacity: mobileCode.trim().length < 6 || redeemMobileMut.isPending ? 0.5 : 1 },
            ]}
            disabled={mobileCode.trim().length < 6 || redeemMobileMut.isPending}
            onPress={() => redeemMobileMut.mutate(mobileCode)}
          >
            <Text style={styles.primaryMiniText}>
              {redeemMobileMut.isPending ? 'Đang mở…' : 'Kích hoạt'}
            </Text>
          </Pressable>
        </View>
      </Card>
    );
  }

  const openExamByShareToken = (token: string) => {
    try {
      router.push(`/(app)/exam/take/${encodeURIComponent(token)}` as never);
    } catch {
      void Linking.openURL(`https://hocgihocdi.online/?exam=${encodeURIComponent(token)}`);
    }
  };

  const openLinkedStudyRoom = (linkedCourseId: number) => {
    if (onOpenStudyRoom) {
      onOpenStudyRoom(linkedCourseId);
      return;
    }
    router.push(`/(app)/course/study/${linkedCourseId}` as never);
  };

  const tripwirePass = data.productKind === 'tripwire_pack' ? (data.tripwirePass ?? null) : null;

  // Thanh trạng thái Vé 7 ngày thuần học tập trên Native (tuân thủ Apple 3.1.1, chỉ hiện mục tiêu & thời hạn).
  const tripwireStatusCard = tripwirePass ? (
    <Card>
      <View style={styles.tripwireBadgeRow}>
        <View style={[styles.tripwirePill, styles.tripwirePillTarget]}>
          <Text style={styles.tripwirePillTargetText}>
            🎯 Mục tiêu: {tripwirePass.targetShortLabel || tripwirePass.targetLabel}
          </Text>
        </View>
        <View style={[styles.tripwirePill, styles.tripwirePillTime]}>
          <Text style={styles.tripwirePillTimeText}>
            ⏳ Vé 7 ngày: {formatTripwireValidityMobile(tripwirePass)}
          </Text>
        </View>
      </View>
      <Text style={styles.tripwireSwitchLabel}>
        {switchTargetMut.isPending || detailQuery.isFetching
          ? 'Đang nạp lộ trình mục tiêu…'
          : 'Đổi mục tiêu kỳ thi:'}
      </Text>
      <View style={styles.tripwireChipRow}>
        {MOBILE_TRIPWIRE_SWITCH_OPTIONS.map((opt) => {
          const active = tripwirePass.target === opt.key;
          return (
            <Chip
              key={opt.key}
              label={opt.label}
              active={active}
              onPress={() => {
                if (!active && !switchTargetMut.isPending) {
                  switchTargetMut.mutate(opt.key);
                }
              }}
            />
          );
        })}
      </View>
    </Card>
  ) : null;

  // Phương án A: Khi Vé 7 ngày đang chọn mục tiêu SGK 10–11–12 -> mở Phòng học 4 bước của linkedCourseId
  if (tripwirePass && tripwirePass.target === 'sgk') {
    const sgkGradeText = formatGradeLabel(tripwirePass.studentGrade);
    return (
      <View style={styles.stackGap}>
        {tripwireStatusCard}
        <Card>
          <Text style={styles.heading}>
            📖{' '}
            {tripwirePass.linkedCourseTitle
              ? formatInlineTexForNativeText(tripwirePass.linkedCourseTitle)
              : `Phòng học 4 bước SGK ${sgkGradeText}`}
          </Text>
          <Text style={styles.sub}>
            Học trọn quy trình 4 bước chuẩn SGK Kết nối tri thức: Video phân cảnh · Phiếu công thức PDF 1 trang · Chốt lý thuyết · Bài tập SGK &amp; đổi số 1–1.
          </Text>
          {tripwirePass.linkedCourseId && tripwirePass.linkedHasFourStepContent !== false ? (
            <View style={{ marginTop: 6 }}>
              <PrimaryButton
                title="📖 Vào Phòng học 4 bước (Video · PDF · Bài tập SGK)"
                onPress={() => openLinkedStudyRoom(tripwirePass.linkedCourseId!)}
              />
            </View>
          ) : (
            <Text style={styles.empty}>
              Khóa học này chưa có bài học 4 bước cho {sgkGradeText}.
            </Text>
          )}
        </Card>
      </View>
    );
  }

  if (data.productKind === 'exam_pack' || data.productKind === 'tripwire_pack') {
    const isVact20 =
      data.targetSegment === 'vact_20' || (!tripwirePass && /20\s*đề.*v-?act/i.test(data.title));
    const isLivingTn = data.targetSegment === 'tn_7plus';

    if (isVact20) {
      return (
        <View style={styles.stackGap}>
          {tripwireStatusCard}
          <Card>
            <Text style={styles.heading}>
              🧭 Phòng Luyện {data.examSlots.length || 20} Đề ĐGNL V-ACT Thực Chiến Độc Lập
            </Text>
            <Text style={styles.sub}>
              Đề #01–#10 ôn Chặng Đợt 1 (28/03/2027) · Đề #11–#20 tăng tốc Chặng Đợt 2 (23/05/2027) kèm video 16:9 giải sâu Toán, Logic &amp; Số liệu.
            </Text>
            {data.examSlots.length === 0 ? (
              <Text style={styles.empty}>20 đề V-ACT thực chiến đang được kích hoạt lên phòng thi.</Text>
            ) : (
              <View style={styles.slotList}>
                {data.examSlots.map((slot) => (
                  <View key={slot.slotNumber} style={styles.slotBox}>
                    <View style={styles.variantRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.twinKicker}>
                          {slot.slotNumber <= 10 ? 'CHẶNG ĐỢT 1' : 'CHẶNG ĐỢT 2'} · ĐỀ V-ACT #
                          {String(slot.slotNumber).padStart(2, '0')}
                        </Text>
                        <Text style={styles.examName}>
                          {slot.original?.title
                            ? formatInlineTexForNativeText(slot.original.title)
                            : `Đề thực chiến V-ACT số ${String(slot.slotNumber).padStart(2, '0')}`}
                        </Text>
                        {slot.original ? (
                          <Text style={styles.meta}>
                            {slot.original.durationMinutes} phút · Có video TikZ &amp; BBT
                          </Text>
                        ) : null}
                      </View>
                      {slot.original?.shareToken ? (
                        <Pressable
                          style={styles.primaryMiniBtn}
                          onPress={() => openExamByShareToken(slot.original!.shareToken!)}
                        >
                          <Text style={styles.primaryMiniText}>Thi ngay</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            )}
          </Card>
        </View>
      );
    }

    if (isLivingTn) {
      return (
        <View style={styles.stackGap}>
          {tripwireStatusCard}
          <Card>
            <Text style={styles.heading}>
              🔥 Kho Đề Sống Tốt Nghiệp THPT 2026–2027 ({data.examSlots.length} đề)
            </Text>
            <Text style={styles.sub}>
              Tổng hợp đề thi thử mới nhất từ các Trường THPT &amp; Sở GD&amp;ĐT năm học 2026–2027, kèm lời giải chi tiết và video câu hay bẫy.
            </Text>
            {data.examSlots.length === 0 ? (
              <Text style={styles.empty}>Đề Trường &amp; Sở 2026–2027 đang được thầy cập nhật vào kho.</Text>
            ) : (
              <View style={styles.slotList}>
                {data.examSlots.map((slot) => (
                  <View key={slot.slotNumber} style={styles.slotBox}>
                    <View style={styles.variantRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.livingKicker}>
                          ĐỀ TRƯỜNG &amp; SỞ #{String(slot.slotNumber).padStart(2, '0')}
                        </Text>
                        <Text style={styles.examName}>
                          {slot.original?.title
                            ? formatInlineTexForNativeText(slot.original.title)
                            : `Đề Trường & Sở 2026–2027 #${String(slot.slotNumber).padStart(2, '0')}`}
                        </Text>
                        {slot.original ? (
                          <Text style={styles.meta}>
                            {slot.original.durationMinutes} phút · Lời giải chi tiết · Video câu hay bẫy
                          </Text>
                        ) : null}
                      </View>
                      {slot.original?.shareToken ? (
                        <Pressable
                          style={styles.primaryMiniBtn}
                          onPress={() => openExamByShareToken(slot.original!.shareToken!)}
                        >
                          <Text style={styles.primaryMiniText}>Làm đề</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    {slot.twin?.shareToken ? (
                      <View style={[styles.variantRow, styles.twinBorder]}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.twinKicker}>
                            ĐỀ TƯƠNG TỰ ĐỔI SỐ #{String(slot.slotNumber).padStart(2, '0')}B
                          </Text>
                          <Text style={styles.examName}>
                            {formatInlineTexForNativeText(slot.twin.title)}
                          </Text>
                          <Text style={styles.meta}>
                            {slot.twin.durationMinutes} phút · Kế thừa video phương pháp
                          </Text>
                        </View>
                        <Pressable
                          style={styles.outlineMiniBtn}
                          onPress={() => openExamByShareToken(slot.twin!.shareToken!)}
                        >
                          <Text style={styles.outlineMiniText}>Làm đổi số</Text>
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
            )}
          </Card>
        </View>
      );
    }

    const hasAnyTwin = data.examSlots.some((s) => Boolean(s.twin));

    return (
      <View style={styles.stackGap}>
        {tripwireStatusCard}
        <Card>
          <Text style={styles.heading}>
            {tripwirePass
              ? `🎯 Phòng Luyện ${tripwirePass.targetLabel}${data.examSlots.length > 0 ? ` (${data.examSlots.length} đề)` : ''}`
              : '🎯 Phòng Đề Thực Chiến Cặp Song Sinh (Gốc & Đổi Số 1–1)'}
          </Text>
          <Text style={styles.sub}>
            Làm Đề chuẩn bấm giờ → Xem video thầy chữa các câu chốt điểm → Làm ngay Đề tương tự đổi số 1–1 để khóa chắc phản xạ.
          </Text>

          {data.examSlots.length === 0 ? (
            <Text style={styles.empty}>Các cặp đề thực chiến đang được thầy cập nhật lên kệ.</Text>
          ) : (
            <View style={styles.slotList}>
              {data.examSlots.map((slot) => (
                <View key={slot.slotNumber} style={styles.slotBox}>
                  <View style={styles.variantRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.origKicker}>
                        CHẶNG 1 · ĐỀ GỐC #{String(slot.slotNumber).padStart(2, '0')}
                      </Text>
                      <Text style={styles.examName}>
                        {slot.original?.title
                          ? formatInlineTexForNativeText(slot.original.title)
                          : 'Chưa gắn đề gốc'}
                      </Text>
                      {slot.original ? (
                        <Text style={styles.meta}>
                          {slot.original.durationMinutes} phút · Có video câu khó
                        </Text>
                      ) : null}
                    </View>
                    {slot.original?.shareToken ? (
                      <Pressable
                        style={styles.primaryMiniBtn}
                        onPress={() => openExamByShareToken(slot.original!.shareToken!)}
                      >
                        <Text style={styles.primaryMiniText}>Làm đề gốc</Text>
                      </Pressable>
                    ) : null}
                  </View>

                  {slot.twin || hasAnyTwin ? (
                    <View style={[styles.variantRow, styles.twinBorder]}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.twinKicker}>
                          CHẶNG 2 · ĐỀ ĐỔI SỐ #{String(slot.slotNumber).padStart(2, '0')}B
                        </Text>
                        <Text style={styles.examName}>
                          {slot.twin?.title
                            ? formatInlineTexForNativeText(slot.twin.title)
                            : 'Đề tương tự đổi số 1–1'}
                        </Text>
                        {slot.twin ? (
                          <Text style={styles.meta}>
                            {slot.twin.durationMinutes} phút · Kế thừa video phương pháp
                          </Text>
                        ) : null}
                      </View>
                      {slot.twin?.shareToken ? (
                        <Pressable
                          style={styles.outlineMiniBtn}
                          onPress={() => openExamByShareToken(slot.twin!.shareToken!)}
                        >
                          <Text style={styles.outlineMiniText}>Làm đổi số</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              ))}
            </View>
          )}
        </Card>
      </View>
    );
  }

  const fallbackLessonKey =
    activeLessonId ??
    (Object.keys(data.lessonItemsByLesson).length > 0
      ? Number(Object.keys(data.lessonItemsByLesson)[0])
      : undefined);
  const bundle = fallbackLessonKey ? data.lessonItemsByLesson[fallbackLessonKey] : undefined;
  if (!bundle) return null;
  const hasSbt = bundle.advancedPreviewAndUnlocked.length > 0 || bundle.lockedAdvancedCount > 0;
  if (!hasSbt && bundle.basicQuestions.length === 0) return null;

  const listToShow = sbtTab === 'sgk' ? bundle.basicQuestions : bundle.advancedPreviewAndUnlocked;

  return (
    <Card>
      <View style={styles.tabRow}>
        <Chip
          label={`Ngăn 1: Cơ bản SGK (${bundle.basicQuestions.length})`}
          active={sbtTab === 'sgk'}
          onPress={() => setSbtTab('sgk')}
        />
        <Chip
          label={`Ngăn 2: Nâng cao SBT (${bundle.advancedPreviewAndUnlocked.length + bundle.lockedAdvancedCount})`}
          active={sbtTab === 'sbt'}
          onPress={() => setSbtTab('sbt')}
        />
      </View>

      {listToShow.map((q, idx) => {
        const shown = Boolean(revealedIds[q.questionId]);
        return (
          <View key={q.questionId} style={styles.qBox}>
            <Text style={styles.qTitle}>Bài tập {idx + 1}</Text>
            <MathContent tex={q.promptTex} autoHeight />
            <Pressable
              style={styles.outlineMiniBtn}
              onPress={() =>
                setRevealedIds((p) => ({ ...p, [q.questionId]: !p[q.questionId] }))
              }
            >
              <Text style={styles.outlineMiniText}>
                {shown ? 'Ẩn lời giải' : 'Xem đáp án & lời giải'}
              </Text>
            </Pressable>
            {shown ? (
              <MathContent
                tex={`**Đáp án:** ${q.answerTex}\n\n${q.explanationTex}`}
                autoHeight
              />
            ) : null}
          </View>
        );
      })}

      {sbtTab === 'sbt' && bundle.lockedAdvancedCount > 0 ? (
        <Text style={styles.lockedNote}>
          Còn {bundle.lockedAdvancedCount} bài vận dụng Sách bài tập thuộc tầng Nâng cao của chương này.
        </Text>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  stackGap: { gap: 12 },
  tripwireBadgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tripwirePill: {
    borderRadius: 999,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderWidth: 1,
  },
  tripwirePillTarget: {
    backgroundColor: '#E3EFE9',
    borderColor: '#BFDCD0',
  },
  tripwirePillTargetText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: ACCENT,
  },
  tripwirePillTime: {
    backgroundColor: '#EFF6FF',
    borderColor: '#BFDBFE',
  },
  tripwirePillTimeText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  tripwireSwitchLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#33413A',
    marginTop: 4,
  },
  tripwireChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  heading: { fontSize: 16, fontWeight: '800', color: '#1c2420' },
  sub: { fontSize: 13, color: '#4b5563', lineHeight: 18 },
  empty: { fontSize: 13, color: '#6b7280', fontStyle: 'italic', marginTop: 4 },
  slotList: { gap: 10, marginTop: 8 },
  slotBox: {
    borderWidth: 1,
    borderColor: '#dfe5df',
    borderRadius: 11,
    padding: 11,
    gap: 10,
    backgroundColor: '#F9FBF9',
  },
  variantRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  twinBorder: { borderTopWidth: 1, borderTopColor: '#e5ebe6', paddingTop: 10 },
  origKicker: { fontSize: 11, fontWeight: '800', color: '#2563eb' },
  livingKicker: { fontSize: 11, fontWeight: '800', color: '#c2410c' },
  twinKicker: { fontSize: 11, fontWeight: '800', color: ACCENT },
  examName: { fontSize: 14, fontWeight: '700', color: '#1c2420' },
  meta: { fontSize: 12, color: '#5a665e' },
  primaryMiniBtn: {
    backgroundColor: ACCENT,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  primaryMiniText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  outlineMiniBtn: {
    borderWidth: 1,
    borderColor: ACCENT,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  outlineMiniText: { color: ACCENT, fontSize: 12, fontWeight: '700' },
  tabRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 6 },
  qBox: {
    borderTopWidth: 1,
    borderTopColor: '#e5ebe6',
    paddingTop: 10,
    gap: 6,
  },
  qTitle: { fontSize: 13, fontWeight: '800', color: ACCENT },
  lockedNote: { fontSize: 12, color: '#b45309', fontWeight: '600', marginTop: 6 },
});

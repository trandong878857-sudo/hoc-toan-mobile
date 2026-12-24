import Ionicons from '@expo/vector-icons/Ionicons';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { useQuery } from '@tanstack/react-query';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CasioStepsChips } from '../../../components/CasioSkillComponents';
import { formatMathPlainLabel, MathContent } from '../../../components/MathContent';
import { ShareFrameButton } from '../../../components/ShareFrameButton';
import { StudentPlusModal } from '../../../components/StudentPlusModal';
import { VideoPlayer } from '../../../components/VideoPlayer';
import { ACCENT, Card, ErrorState, LoadingState, PrimaryButton, errorMessage } from '../../../components/ui';
import { getSharedFrame, type SharedFrameType } from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import {
  highlightCasioKeys,
  openCasioSheet,
  useCasioEnabled,
  useCasioSheetInset,
  type CasioModel,
} from '../../../lib/casioControl';

const STATEMENT_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f'];

function normalizeType(raw?: string): SharedFrameType | null {
  if (raw === 'casio' || raw === 'cau-hoi' || raw === 'kien-thuc') return raw;
  return null;
}

export default function SharedFrameScreen() {
  const params = useLocalSearchParams<{ type?: string; slug?: string; calc?: string }>();
  const { token, teacherAuth, role } = useAuth();
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : null;
  const casioVisible = useCasioEnabled();
  const casioInset = useCasioSheetInset();

  const frameType = normalizeType(params.type);
  const frameSlug = typeof params.slug === 'string' ? params.slug.trim() : '';
  const initialCalc: CasioModel = params.calc === '880' ? '880' : '580';

  const [activeCalc, setActiveCalc] = useState<CasioModel>(initialCalc);
  const [plusOpen, setPlusOpen] = useState(false);

  const query = useQuery({
    queryKey: ['sharedFrame', frameType ?? '', frameSlug, params.calc ?? '', token ?? '', teacherToken ?? ''],
    queryFn: ({ signal }) =>
      getSharedFrame(
        {
          type: frameType as SharedFrameType,
          slug: frameSlug,
          calc: params.calc === '580' || params.calc === '880' ? params.calc : undefined,
          sessionToken: token,
          teacherToken,
        },
        signal,
      ),
    enabled: Boolean(frameType && frameSlug),
  });

  const data = query.data;

  useEffect(() => {
    if (data && data.found && !params.calc) {
      setActiveCalc(data.activeCalc);
    }
  }, [data, params.calc]);

  const handleLoginUnlock = () => {
    const returnTo = `/s/${frameType}/${encodeURIComponent(frameSlug)}${activeCalc ? `?calc=${activeCalc}` : ''}`;
    router.push({ pathname: '/login', params: { returnTo } });
  };

  const handlePaidUnlock = () => {
    if (!role) {
      handleLoginUnlock();
      return;
    }
    setPlusOpen(true);
  };

  const handlePracticeMore = () => {
    if (role === 'student') {
      router.replace('/(app)/(tabs)');
    } else if (role === 'teacher') {
      router.replace('/(teacher)/(tabs)');
    } else {
      router.push('/public-library');
    }
  };

  if (!frameType || !frameSlug) {
    return (
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <Stack.Screen options={{ title: 'Không tìm thấy nội dung' }} />
        <View style={styles.centerBox}>
          <Card>
            <Text style={styles.title}>Liên kết chia sẻ không hợp lệ</Text>
            <Text style={styles.meta}>Kiểm tra lại đường dẫn hoặc mở Thư viện đề chuẩn để tiếp tục học.</Text>
            <PrimaryButton title="Mở Thư viện đề chuẩn" onPress={handlePracticeMore} />
          </Card>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['bottom']}>
      <Stack.Screen
        options={{
          title:
            frameType === 'casio'
              ? 'Hướng dẫn bấm máy cầm tay'
              : frameType === 'cau-hoi'
                ? 'Bài tập chia sẻ'
                : 'Khung kiến thức',
        }}
      />

      {query.isPending ? (
        <LoadingState />
      ) : query.isError ? (
        <ErrorState message={errorMessage(query.error)} onRetry={() => void query.refetch()} />
      ) : !data || !data.found ? (
        <View style={styles.centerBox}>
          <Card>
            <Text style={styles.title}>Không tìm thấy nội dung này</Text>
            <Text style={styles.meta}>
              {data && !data.found
                ? data.reason
                : 'Liên kết sai ký tự hoặc thuộc đề nội bộ chưa duyệt công khai.'}
            </Text>
            <PrimaryButton title="Quay lại học tập" onPress={handlePracticeMore} />
          </Card>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            casioInset > 0 && { paddingBottom: casioInset + 32 },
          ]}
        >
          <Card>
            <View style={styles.headerRow}>
              <View style={styles.badgesRow}>
                {data.grade ? (
                  <View style={styles.badgePrimary}>
                    <Text style={styles.badgePrimaryText}>{data.grade}</Text>
                  </View>
                ) : null}
                {data.topicName ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{data.topicName}</Text>
                  </View>
                ) : null}
                {data.badge ? (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>{typeof data.badge === 'string' ? formatInlineTexForNativeText(data.badge) : data.badge}</Text>
                  </View>
                ) : null}
              </View>
              <ShareFrameButton
                type={data.type}
                slug={data.slug}
                calc={data.type === 'casio' || Boolean(data.steps580 || data.steps880) ? activeCalc : undefined}
                title={data.title}
                compact
              />
            </View>

            <Text style={styles.title}>{formatMathPlainLabel(data.title)}</Text>

            {data.sharedStemTex ? <MathContent tex={data.sharedStemTex} /> : null}
            {data.stem ? (
              <View style={styles.stemBox}>
                <MathContent
                  tex={
                    data.choices.length > 0 && data.questionType === 'true_false'
                      ? `${data.stem}\n\n${data.choices
                          .map((c, i) => `${STATEMENT_LETTERS[i] ?? i + 1}) ${c}`)
                          .join('\n\n')}`
                      : data.stem
                  }
                  sections={
                    data.choices.length > 0 && data.questionType !== 'true_false'
                      ? [
                          {
                            id: 'shared-q',
                            tex: data.stem,
                            options: data.choices,
                          },
                        ]
                      : undefined
                  }
                />
              </View>
            ) : null}

            {data.unlocked ? (
              <View style={styles.unlockedWrap}>
                {data.correctAnswer ? (
                  <View style={styles.answerBox}>
                    <Text style={styles.sectionLabel}>Đáp án</Text>
                    <MathContent tex={data.correctAnswer} />
                  </View>
                ) : null}

                {data.solution ? (
                  <View style={styles.solutionBox}>
                    <Text style={styles.sectionLabel}>
                      {data.type === 'kien-thuc' ? 'Công thức & Trọng tâm' : 'Lời giải & Mẹo làm bài'}
                    </Text>
                    <MathContent tex={data.solution} />
                  </View>
                ) : null}

                {data.formulaCards && data.formulaCards.length > 0 ? (
                  <View style={{ gap: 8 }}>
                    {data.formulaCards.map((fc) => (
                      <View key={fc.slug} style={styles.solutionBox}>
                        <Text style={styles.sectionLabel}>{typeof fc.title === 'string' ? formatInlineTexForNativeText(fc.title) : fc.title}</Text>
                        <MathContent
                          tex={`${fc.formulaTex}${fc.tipTex ? `\n\n💡 Mẹo nhớ: ${fc.tipTex}` : ''}`}
                        />
                      </View>
                    ))}
                  </View>
                ) : null}

                {Boolean(
                  data.steps580 ||
                    data.steps880 ||
                    data.videoUrl580 ||
                    data.videoUrl880 ||
                    (data.keys580 && data.keys580.length > 0) ||
                    (data.keys880 && data.keys880.length > 0),
                ) ? (() => {
                  const currentSteps =
                    activeCalc === '880' ? data.steps880 || data.steps580 || '' : data.steps580 || data.steps880 || '';
                  const currentKeys =
                    activeCalc === '880'
                      ? data.keys880?.length
                        ? data.keys880
                        : data.keys580 ?? []
                      : data.keys580?.length
                        ? data.keys580
                        : data.keys880 ?? [];
                  const currentVideo =
                    activeCalc === '880'
                      ? data.videoUrl880 || data.videoUrl580 || ''
                      : data.videoUrl580 || data.videoUrl880 || '';
                  return (
                    <View style={styles.casioBox}>
                      <View style={styles.casioHead}>
                        <Text style={styles.sectionLabel}>Hướng dẫn bấm máy Casio</Text>
                        <View style={styles.modelSwitch}>
                          {(['580', '880'] as const).map((m) => (
                            <Pressable
                              key={m}
                              onPress={() => setActiveCalc(m)}
                              style={[styles.modelBtn, activeCalc === m && styles.modelBtnActive]}
                            >
                              <Text style={[styles.modelBtnText, activeCalc === m && styles.modelBtnTextActive]}>
                                {m === '580' ? '580VN X' : '880BTG'}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>

                      {currentSteps ? (
                        <CasioStepsChips
                          label={`Thao tác ${activeCalc === '880' ? 'fx-880BTG' : 'fx-580VN X'}`}
                          stepsTex={currentSteps}
                        />
                      ) : null}

                      {data.warningNote ? (
                        <View style={styles.warningBox}>
                          <Text style={styles.warningTitle}>⚠️ Cảnh báo giới hạn của phép bấm dò</Text>
                          <MathContent
                            tex={data.warningNote
                              .trim()
                              .replace(/^Cảnh\s+báo\s+giới\s+hạn\s*(?:\\?&|và)\s*miễn\s+trừ\s+sư\s+phạm\s*:\s*/i, '')
                              .trim()}
                          />
                        </View>
                      ) : null}

                      {currentVideo ? <VideoPlayer url={currentVideo} /> : null}

                      {casioVisible ? (
                        <View style={styles.actionRow}>
                          <Pressable
                            style={styles.casioPrimaryBtn}
                            onPress={() => openCasioSheet({ model: activeCalc })}
                          >
                            <Ionicons name="calculator" size={16} color="#FFFFFF" />
                            <Text style={styles.casioPrimaryBtnText}>
                              Mở máy tính {activeCalc === '880' ? '880BTG' : '580VN X'}
                            </Text>
                          </Pressable>
                          {currentKeys.length > 0 ? (
                            <Pressable
                              style={styles.casioSecondaryBtn}
                              onPress={() =>
                                highlightCasioKeys(currentKeys, {
                                  model: activeCalc,
                                  label: data.title,
                                })
                              }
                            >
                              <Text style={styles.casioSecondaryBtnText}>✨ Hướng dẫn bấm máy</Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })() : null}

                <View style={styles.ctaBox}>
                  <PrimaryButton
                    title="Luyện tiếp 5 câu tương tự trên Học Gì Học Đi"
                    onPress={handlePracticeMore}
                  />
                </View>
              </View>
            ) : (
              <View style={styles.lockedWrap}>
                {data.teaserLine ? (
                  <View style={styles.teaserBox}>
                    <Text style={styles.teaserLabel}>Gợi mở ban đầu</Text>
                    <MathContent tex={data.teaserLine} />
                  </View>
                ) : null}

                <View style={styles.lockCard}>
                  <Ionicons name="lock-closed" size={24} color={ACCENT} />
                  <Text style={styles.lockTitle}>
                    {data.requiredTier === 'paid'
                      ? 'Mở khóa lời giải & máy tính với Học Tốt Plus'
                      : 'Đăng nhập miễn phí để xem trọn lời giải & bấm máy'}
                  </Text>
                  <Text style={styles.lockSub}>
                    {data.requiredTier === 'paid'
                      ? 'Trọn lời giải chi tiết, bước bấm máy 580/880 và video hướng dẫn dành cho gói Học Tốt Plus.'
                      : 'Chỉ mất 15 giây đăng nhập để xem đáp án, lời giải chi tiết và bật hướng dẫn bấm máy.'}
                  </Text>
                  <PrimaryButton
                    title={
                      data.requiredTier === 'paid'
                        ? 'Mở khóa lời giải & máy tính với Học Tốt Plus'
                        : 'Đăng nhập miễn phí để mở khóa'
                    }
                    onPress={data.requiredTier === 'paid' ? handlePaidUnlock : handleLoginUnlock}
                  />
                </View>
              </View>
            )}
          </Card>
        </ScrollView>
      )}

      <StudentPlusModal
        visible={plusOpen}
        onClose={() => {
          setPlusOpen(false);
          void query.refetch();
        }}
        reason="Mở khóa lời giải vận dụng cao, công thức 9+ và kỹ năng bấm máy Casio."
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F4F5F3' },
  scroll: { padding: 14, gap: 12, paddingBottom: 36 },
  centerBox: { padding: 16 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgesRow: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  badgePrimary: {
    backgroundColor: '#E5F3EC',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgePrimaryText: { fontSize: 11.5, fontWeight: '800', color: ACCENT },
  badge: {
    backgroundColor: '#EEF2F0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  badgeText: { fontSize: 11.5, fontWeight: '600', color: '#46544D' },
  title: { fontSize: 17, fontWeight: '800', color: '#18241E', lineHeight: 23 },
  meta: { fontSize: 13.5, color: '#5A6861', lineHeight: 20 },
  stemBox: {
    backgroundColor: '#F8FAF9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E0E8E3',
    padding: 10,
  },
  unlockedWrap: { gap: 12, paddingTop: 6 },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: '#1A3A2E', marginBottom: 4 },
  answerBox: {
    backgroundColor: '#EDF8F2',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BFE3D0',
    padding: 10,
  },
  solutionBox: {
    backgroundColor: '#F7FAF8',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DDE7E1',
    padding: 10,
  },
  casioBox: {
    backgroundColor: '#F2F9F6',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#C5E1D4',
    padding: 12,
    gap: 10,
  },
  casioHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  modelSwitch: {
    flexDirection: 'row',
    backgroundColor: '#E2ECE7',
    borderRadius: 999,
    padding: 2,
  },
  modelBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  modelBtnActive: { backgroundColor: ACCENT },
  modelBtnText: { fontSize: 12, fontWeight: '700', color: '#395046' },
  modelBtnTextActive: { color: '#FFFFFF' },
  warningBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FDE68A',
    padding: 10,
  },
  warningTitle: { fontSize: 12.5, fontWeight: '800', color: '#92400E', marginBottom: 3 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  casioPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  casioPrimaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  casioSecondaryBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BDD8CB',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  casioSecondaryBtnText: { color: ACCENT, fontSize: 13, fontWeight: '700' },
  ctaBox: { paddingTop: 4 },
  lockedWrap: { gap: 10, paddingTop: 6 },
  teaserBox: {
    backgroundColor: '#F3F9F6',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CFE4D9',
    padding: 10,
  },
  teaserLabel: { fontSize: 12, fontWeight: '800', color: ACCENT, marginBottom: 3 },
  lockCard: {
    backgroundColor: '#F7FAF8',
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: '#C5DDD1',
    padding: 18,
    alignItems: 'center',
    gap: 10,
  },
  lockTitle: { fontSize: 15, fontWeight: '800', color: '#16241D', textAlign: 'center' },
  lockSub: { fontSize: 13, color: '#55655D', textAlign: 'center', lineHeight: 19 },
});

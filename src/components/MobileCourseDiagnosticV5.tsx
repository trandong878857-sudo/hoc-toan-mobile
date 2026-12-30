// ============================================================================
// ĐỘNG CƠ HỌC THÍCH ỨNG V5.0 TRÊN MOBILE (ANDROID GALAXY TAB 4 & IOS — 100% STORE-SAFE)
// - Tuân thủ Store-Safe Apple 3.1.1: thuần học tập & chẩn đoán năng lực.
// - Tối ưu 1 WebView MathContent trên câu đang giải -> 60fps mượt mà trên cả Galaxy Tab 4.
// - Đồng bộ 1–1 với Web: Test Đầu Khóa (15–18 câu) + Mini-Test 6 câu miễn phí đồng bộ Email
//   + Thước đo Tăng trưởng (S0 -> S_hiện_tại) + Bảo lưu 15–30 ngày + Radar 3 việc + Sổ Phục Thù.
// ============================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { buildStudentCreds } from '../lib/api';
import { MathContent } from './MathContent';
import { formatInlineTexForNativeText } from './MobileInlineMathTitle';
import { ACCENT } from './ui';

const DEFAULT_BASE_URL =
  (typeof process !== 'undefined' && (process as any).env?.EXPO_PUBLIC_API_URL) ||
  'https://hocgihocdi.online';

let cachedGuestKeyV5: string | null = null;
async function getOrCreateMobileGuestKeyV5(): Promise<string> {
  if (cachedGuestKeyV5) return cachedGuestKeyV5;
  try {
    const saved = await AsyncStorage.getItem('ht:v5-guest-key');
    if (saved && saved.trim().length >= 8) {
      cachedGuestKeyV5 = saved.trim();
      return cachedGuestKeyV5;
    }
    const created = `mg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    await AsyncStorage.setItem('ht:v5-guest-key', created);
    cachedGuestKeyV5 = created;
    return created;
  } catch {
    return 'mg_mobile_session';
  }
}

export async function callMobileClassroomV5Api(
  subPath: string,
  opts?: {
    method?: 'GET' | 'POST';
    query?: Record<string, string | number | boolean | null | undefined>;
    body?: Record<string, any>;
    sessionToken?: string | null;
    accessCode?: string | null;
    apiBaseUrl?: string;
  },
): Promise<any> {
  const cleanBase = String(opts?.apiBaseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const method = opts?.method ?? (opts?.body ? 'POST' : 'GET');
  const guestKey = await getOrCreateMobileGuestKeyV5();
  const creds = buildStudentCreds({
    sessionToken: opts?.sessionToken ?? undefined,
    accessCode: opts?.accessCode ?? undefined,
  });

  let fullUrl = `${cleanBase}/api/classroom-v5/${subPath.replace(/^\/+/, '')}`;
  if (method === 'GET') {
    const qs = new URLSearchParams();
    qs.set('guestKey', guestKey);
    if (creds.accessCode) qs.set('accessCode', creds.accessCode);
    for (const [k, v] of Object.entries(opts?.query ?? {})) {
      if (v !== undefined && v !== null && String(v) !== '') {
        qs.set(k, String(v));
      }
    }
    fullUrl += `?${qs.toString()}`;
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-requested-with': 'XMLHttpRequest',
    'x-hghd-client': 'mobile-native-v5',
  };
  if (creds.sessionToken) {
    headers['x-student-session'] = creds.sessionToken;
  }

  const res = await fetch(fullUrl, {
    method,
    headers,
    ...(method === 'POST'
      ? {
          body: JSON.stringify({
            guestKey,
            ...(creds.sessionToken ? { sessionToken: creds.sessionToken } : {}),
            ...(creds.accessCode ? { accessCode: creds.accessCode } : {}),
            ...(opts?.body ?? {}),
          }),
        }
      : {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) {
    throw new Error(json?.error || `Lỗi kết nối Thích ứng V5 (${res.status})`);
  }
  return json;
}

function fmtClockSec(sec: number): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function bandPalette(band: string) {
  if (band === 'red') {
    return { bg: '#FEF2F2', border: '#FCA5A5', text: '#991B1B', pill: '#FEE2E2' };
  }
  if (band === 'green') {
    return { bg: '#F0FDF4', border: '#86EFAC', text: '#065F46', pill: '#DCFCE7' };
  }
  return { bg: '#FFFBEB', border: '#FCD34D', text: '#92400E', pill: '#FEF3C7' };
}

// ============================================================================
// 1. MODAL TEST CHẨN ĐOÁN ĐẦU KHÓA TRÊN MOBILE (1 CÂU/KHUNG 60FPS CHO GALAXY TAB 4)
// ============================================================================
export function MobileCourseDiagnosticModalV5({
  visible,
  courseId,
  courseTitle,
  mode = 'full',
  sessionToken,
  accessCode,
  defaultEmail = '',
  apiBaseUrl,
  onClose,
  onCompletedAndSelectTopic,
}: {
  visible: boolean;
  courseId: number;
  courseTitle?: string;
  mode?: 'full' | 'mini6';
  sessionToken?: string | null;
  accessCode?: string | null;
  defaultEmail?: string;
  apiBaseUrl?: string;
  onClose: () => void;
  onCompletedAndSelectTopic?: (res: { lessonId?: number; lessonCode?: string; summary?: any }) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState<any | null>(null);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [activeIdx, setActiveIdx] = useState(0);
  const [syncEmail, setSyncEmail] = useState(defaultEmail);
  const [resultData, setResultData] = useState<any | null>(null);
  const [remainingSec, setRemainingSec] = useState(22 * 60);
  const draftTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!visible || !courseId) return;
    let alive = true;
    setLoading(true);
    setResultData(null);
    setActiveIdx(0);
    callMobileClassroomV5Api('diagnostic/start', {
      method: 'POST',
      sessionToken,
      accessCode,
      apiBaseUrl,
      body: {
        courseId,
        mode,
        email: syncEmail.trim() || undefined,
      },
    })
      .then((res) => {
        if (!alive) return;
        setAttempt(res);
        setAnswers(res?.draftAnswers && typeof res.draftAnswers === 'object' ? res.draftAnswers : {});
        setRemainingSec(Number(res?.durationMinutes ?? (mode === 'mini6' ? 9 : 22)) * 60);
      })
      .catch((err: any) => {
        if (alive) Alert.alert('Chưa tải được đề chẩn đoán', err?.message || 'Vui lòng thử lại.');
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
      if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    };
  }, [visible, courseId, mode]);

  useEffect(() => {
    if (!visible || !attempt || resultData) return;
    const iv = setInterval(() => {
      setRemainingSec((p) => (p > 0 ? p - 1 : 0));
    }, 1000);
    return () => clearInterval(iv);
  }, [visible, attempt?.attemptId, Boolean(resultData)]);

  const scheduleDraft = (nextAns: Record<string, any>, nextEm?: string) => {
    if (!attempt?.attemptId || resultData) return;
    if (draftTimerRef.current) clearTimeout(draftTimerRef.current);
    draftTimerRef.current = setTimeout(() => {
      void callMobileClassroomV5Api('diagnostic/draft', {
        method: 'POST',
        sessionToken,
        accessCode,
        apiBaseUrl,
        body: {
          attemptId: attempt.attemptId,
          draftAnswers: nextAns,
          email: (nextEm ?? syncEmail).trim() || undefined,
        },
      }).catch(() => {});
    }, 800);
  };

  const setAnswerFor = (uid: string, val: any) => {
    setAnswers((prev) => {
      const next = { ...prev, [uid]: val };
      scheduleDraft(next);
      return next;
    });
  };

  const questions: any[] = Array.isArray(attempt?.questions) ? attempt.questions : [];
  const activeQ = questions[activeIdx] ?? questions[0] ?? null;

  const answeredCount = useMemo(() => {
    return questions.filter((q) => {
      const a = answers[q.uid];
      if (a === undefined || a === null || a === '') return false;
      if (Array.isArray(a)) return a.some((v) => v !== null && v !== undefined);
      return true;
    }).length;
  }, [questions, answers]);

  const handleSubmit = async () => {
    if (!attempt?.attemptId || submitting) return;
    setSubmitting(true);
    try {
      const res = await callMobileClassroomV5Api('diagnostic/submit', {
        method: 'POST',
        sessionToken,
        accessCode,
        apiBaseUrl,
        body: {
          attemptId: attempt.attemptId,
          answers,
          email: syncEmail.trim() || undefined,
        },
      });
      setResultData(res);
    } catch (err: any) {
      Alert.alert('Chưa nộp được bài', err?.message || 'Vui lòng kiểm tra kết nối.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.modalRoot}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Header */}
        <View style={styles.headerBar}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerKicker}>
              {mode === 'mini6'
                ? '🎯 MINI-TEST CHẨN ĐOÁN MIỄN PHÍ (6 CÂU)'
                : '🎯 TEST CHẨN ĐOÁN ĐẦU KHÓA (PHỦ 100% CHỦ ĐỀ)'}
            </Text>
            <Text style={styles.headerTitle} numberOfLines={1}>
              {formatInlineTexForNativeText(
                String(attempt?.courseTitle || courseTitle || `Khóa luyện #${courseId}`),
              )}
            </Text>
          </View>
          {!resultData && questions.length > 0 ? (
            <View style={styles.timerPill}>
              <Text style={styles.timerText}>
                ⏱ {fmtClockSec(remainingSec)} · {answeredCount}/{questions.length}
              </Text>
            </View>
          ) : null}
          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>Đóng</Text>
          </Pressable>
        </View>

        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={styles.scrollBody}
          keyboardShouldPersistTaps="handled"
        >
          {loading ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={ACCENT} />
              <Text style={styles.subText}>Đang rút đề chẩn đoán bao phủ toàn khóa…</Text>
            </View>
          ) : resultData ? (
            <View style={{ gap: 12 }}>
              <View style={styles.scoreSummaryBox}>
                <Text style={styles.scoreKicker}>MỐC NĂNG LỰC ĐẦU KHÓA (S₀)</Text>
                <Text style={styles.scoreBig}>{resultData.baselineScore10} / 10 điểm</Text>
                <Text style={styles.subText}>
                  🔴 {resultData.redCount ?? 0} Chủ đề Đỏ cần lấp gốc · 🟡 {resultData.amberCount ?? 0} Chủ đề Vàng rèn bẫy · 🟢{' '}
                  {resultData.greenCount ?? 0} Chủ đề Xanh đã vững
                </Text>
                <Pressable
                  style={[styles.primaryBtn, { marginTop: 6 }]}
                  onPress={() => {
                    onCompletedAndSelectTopic?.({
                      lessonId: resultData.recommendedNextTopic?.lessonId,
                      lessonCode: resultData.recommendedNextTopic?.lessonCode,
                      summary: resultData,
                    });
                    onClose();
                  }}
                >
                  <Text style={styles.primaryBtnText}>🚀 Vào học ngay Chủ đề Ưu tiên #1 →</Text>
                </Pressable>
              </View>

              <Text style={styles.sectionHeading}>
                🗺️ Phác đồ Video · Bài tập · Đề theo từng Chủ đề
              </Text>
              {(resultData.topicBreakdown ?? []).map((tp: any) => {
                const pal = bandPalette(tp.band);
                return (
                  <View
                    key={tp.lessonCode}
                    style={[
                      styles.topicCard,
                      { backgroundColor: pal.bg, borderColor: pal.border },
                    ]}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={[styles.bandTag, { color: pal.text, backgroundColor: pal.pill }]}>
                        {tp.band === 'red'
                          ? `🔴 Cần lấp gốc (${tp.baselinePct}%)`
                          : tp.band === 'green'
                            ? `🟢 Đã vững (${tp.baselinePct}%)`
                            : `🟡 Rèn bẫy (${tp.baselinePct}%)`}
                      </Text>
                      {onCompletedAndSelectTopic ? (
                        <Pressable
                          style={styles.ghostPill}
                          onPress={() => {
                            onCompletedAndSelectTopic({
                              lessonId: tp.lessonId,
                              lessonCode: tp.lessonCode,
                              summary: resultData,
                            });
                            onClose();
                          }}
                        >
                          <Text style={styles.ghostPillText}>Mở học →</Text>
                        </Pressable>
                      ) : null}
                    </View>
                    <Text style={styles.topicTitle}>
                      {formatInlineTexForNativeText(String(tp.topicTitle ?? ''))}
                    </Text>
                    <Text style={styles.subText}>
                      🎬 {tp.videoActionLabel} · ✍️ Bài tập Mức {tp.recommendedLevel ?? 2} + Đổi số 1–1
                    </Text>
                  </View>
                );
              })}
            </View>
          ) : activeQ ? (
            <View style={{ gap: 12 }}>
              {/* Đồng bộ Email cho khách / Mini-Test Store-Safe */}
              {(!sessionToken && !accessCode) || mode === 'mini6' ? (
                <View style={styles.emailSyncBox}>
                  <Text style={styles.emailSyncLabel}>
                    💡 Nhập Email để lưu đồng bộ phác đồ năng lực sang tài khoản chính trên Web &amp; App:
                  </Text>
                  <TextInput
                    value={syncEmail}
                    onChangeText={(v) => {
                      setSyncEmail(v);
                      scheduleDraft(answers, v);
                    }}
                    placeholder="email.cua.em@gmail.com"
                    placeholderTextColor="#94A3B8"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    style={styles.input}
                  />
                </View>
              ) : null}

              {/* Thanh chọn nhanh số câu */}
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
              >
                {questions.map((q, idx) => {
                  const a = answers[q.uid];
                  const done =
                    a !== undefined &&
                    a !== null &&
                    a !== '' &&
                    (!Array.isArray(a) || a.some((v) => v !== null && v !== undefined));
                  const isCur = idx === activeIdx;
                  return (
                    <Pressable
                      key={q.uid}
                      onPress={() => setActiveIdx(idx)}
                      style={[
                        styles.qNumChip,
                        done && styles.qNumChipDone,
                        isCur && styles.qNumChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.qNumText,
                          (done || isCur) && { color: isCur ? '#FFFFFF' : '#065F46' },
                        ]}
                      >
                        {idx + 1}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>

              {/* Khung 1 câu hỏi đang mở (1 WebView duy nhất -> 60fps trên Galaxy Tab 4) */}
              <View style={styles.qCard}>
                <Text style={styles.qMetaBadge}>
                  Câu {activeIdx + 1}/{questions.length} ·{' '}
                  {formatInlineTexForNativeText(String(activeQ.topicTitle ?? ''))}
                </Text>

                <MathContent tex={String(activeQ.promptTex ?? '')} autoHeight />

                {activeQ.questionType === 'multiple_choice' ? (
                  <View style={{ gap: 8 }}>
                    {(activeQ.options ?? []).map((opt: string, oIdx: number) => {
                      const letter = String.fromCharCode(65 + oIdx);
                      const picked = answers[activeQ.uid] === letter;
                      return (
                        <Pressable
                          key={oIdx}
                          style={[styles.optBtn, picked && styles.optBtnActive]}
                          onPress={() => setAnswerFor(activeQ.uid, letter)}
                        >
                          <Text style={[styles.optLetter, picked && { color: '#FFFFFF' }]}>
                            {letter}
                          </Text>
                          <Text style={styles.optText}>
                            {formatInlineTexForNativeText(String(opt ?? ''))}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                ) : activeQ.questionType === 'true_false' ? (
                  <View style={{ gap: 8 }}>
                    {(activeQ.options ?? []).slice(0, 4).map((stmt: string, sIdx: number) => {
                      const arr: Array<boolean | null> = Array.isArray(answers[activeQ.uid])
                        ? answers[activeQ.uid]
                        : [null, null, null, null];
                      const curVal = arr[sIdx];
                      const letter = String.fromCharCode(97 + sIdx);
                      return (
                        <View key={sIdx} style={styles.tfRow}>
                          <Text style={styles.optText}>
                            <Text style={{ fontWeight: '800' }}>{letter}) </Text>
                            {formatInlineTexForNativeText(String(stmt ?? ''))}
                          </Text>
                          <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                            {[
                              { label: 'Đúng', b: true },
                              { label: 'Sai', b: false },
                            ].map((ch) => {
                              const on = curVal === ch.b;
                              return (
                                <Pressable
                                  key={ch.label}
                                  style={[styles.tfToggle, on && styles.tfToggleActive]}
                                  onPress={() => {
                                    const next = [...arr];
                                    while (next.length < 4) next.push(null);
                                    next[sIdx] = ch.b;
                                    setAnswerFor(activeQ.uid, next);
                                  }}
                                >
                                  <Text style={[styles.tfToggleText, on && { color: '#FFFFFF' }]}>
                                    {ch.label}
                                  </Text>
                                </Pressable>
                              );
                            })}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                ) : (
                  <TextInput
                    value={typeof answers[activeQ.uid] === 'string' ? answers[activeQ.uid] : ''}
                    onChangeText={(v) => setAnswerFor(activeQ.uid, v)}
                    placeholder="Nhập đáp số (VD: 12,5 hoặc -0,375)"
                    placeholderTextColor="#94A3B8"
                    keyboardType="decimal-pad"
                    style={styles.input}
                  />
                )}

                <View style={styles.navRow}>
                  <Pressable
                    style={[styles.ghostPill, activeIdx === 0 && { opacity: 0.4 }]}
                    disabled={activeIdx === 0}
                    onPress={() => setActiveIdx((i) => Math.max(0, i - 1))}
                  >
                    <Text style={styles.ghostPillText}>← Câu trước</Text>
                  </Pressable>
                  {activeIdx < questions.length - 1 ? (
                    <Pressable
                      style={styles.ghostPill}
                      onPress={() => setActiveIdx((i) => Math.min(questions.length - 1, i + 1))}
                    >
                      <Text style={styles.ghostPillText}>Câu tiếp →</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            </View>
          ) : null}
        </ScrollView>

        {!loading && !resultData && questions.length > 0 ? (
          <View style={styles.footerBar}>
            <Text style={styles.footerMeta}>
              Đã làm {answeredCount}/{questions.length} câu · Tự lưu nháp
            </Text>
            <Pressable
              style={[styles.primaryBtn, submitting && { opacity: 0.6 }]}
              disabled={submitting}
              onPress={() => void handleSubmit()}
            >
              <Text style={styles.primaryBtnText}>
                {submitting ? 'Đang chấm…' : '✓ Nộp & Nhận Phác Đồ'}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </Modal>
  );
}

// ============================================================================
// 2. THANH THƯỚC ĐO TĂNG TRƯỞNG (S0 -> S_HIỆN_TẠI) + CHỈ ĐỊNH VIDEO + BẢO LƯU TRÊN MOBILE
// ============================================================================
export function MobileAdaptiveGrowthBannerV5({
  courseId,
  v5Data,
  sessionToken,
  accessCode,
  apiBaseUrl,
  isFreeTrial = false,
  onOpenDiagnostic,
  onSeekVideoSec,
  onRefreshRoom,
}: {
  courseId: number;
  v5Data: any;
  sessionToken?: string | null;
  accessCode?: string | null;
  apiBaseUrl?: string;
  isFreeTrial?: boolean;
  onOpenDiagnostic: (mode: 'full' | 'mini6') => void;
  onSeekVideoSec?: (sec: number) => void;
  onRefreshRoom?: () => void;
}) {
  const [busyLeave, setBusyLeave] = useState(false);

  if (!courseId) return null;
  const hasDiag = Boolean(v5Data?.hasAnyDiagnostic);
  const activeTp = v5Data?.activeTopicAdaptive;
  const leave = v5Data?.leaveStatus;

  const handleToggleLeave = () => {
    if (busyLeave) return;
    if (leave?.isPaused) {
      setBusyLeave(true);
      callMobileClassroomV5Api('leave/resume', {
        method: 'POST',
        sessionToken,
        accessCode,
        apiBaseUrl,
        body: { courseId },
      })
        .then(() => {
          Alert.alert('Đã mở học lại', 'Hệ thống đã tự động cộng bù ngày bảo lưu vào hạn khóa học của em.');
          onRefreshRoom?.();
        })
        .catch((err: any) => Alert.alert('Chưa mở lại được', err?.message || 'Thử lại sau.'))
        .finally(() => setBusyLeave(false));
      return;
    }

    Alert.alert(
      '⏸ Bảo lưu gói học tạm thời',
      'Khi bận thi học kỳ trên trường, em được bảo lưu 15 ngày (tự động cộng bù vào hạn khóa học, tối đa 1 lần/khóa). Em muốn bật bảo lưu ngay?',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: 'Bảo lưu 15 ngày',
          onPress: () => {
            setBusyLeave(true);
            callMobileClassroomV5Api('leave/pause', {
              method: 'POST',
              sessionToken,
              accessCode,
              apiBaseUrl,
              body: { courseId, days: 15, reason: 'Bảo lưu ôn thi định kỳ từ ứng dụng Mobile' },
            })
              .then(() => {
                Alert.alert('Đã bảo lưu 15 ngày', 'Em có thể bấm Mở học lại bất cứ lúc nào!');
                onRefreshRoom?.();
              })
              .catch((err: any) => Alert.alert('Thông báo', err?.message || 'Không thể bảo lưu.'))
              .finally(() => setBusyLeave(false));
          },
        },
      ],
    );
  };

  return (
    <View
      style={[
        styles.bannerWrap,
        {
          backgroundColor: hasDiag ? '#F0FDF4' : '#FFFBEB',
          borderColor: hasDiag ? '#86EFAC' : '#FCD34D',
        },
      ]}
    >
      {leave?.isPaused ? (
        <View style={styles.pausedBar}>
          <Text style={styles.pausedText}>
            ⏸ Đang bảo lưu ({leave.requestedDays} ngày · tự cộng bù hạn)
          </Text>
          <Pressable style={styles.ghostPill} onPress={handleToggleLeave}>
            <Text style={styles.ghostPillText}>▶ Mở học lại</Text>
          </Pressable>
        </View>
      ) : null}

      {!hasDiag ? (
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: '#92400E' }}>
              🎯 Chưa đo mốc năng lực đầu khóa
            </Text>
            <Text style={{ fontSize: 12, color: '#78350F' }}>
              Làm bài Test bao phủ toàn khóa để xếp lộ trình Đỏ / Vàng / Xanh chuẩn xác.
            </Text>
          </View>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => onOpenDiagnostic(isFreeTrial ? 'mini6' : 'full')}
          >
            <Text style={styles.primaryBtnText}>
              {isFreeTrial ? '🎯 Mini-Test 6 câu' : '🎯 Test Đầu Khóa'}
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ gap: 6 }}>
          <View style={styles.rowBetween}>
            <Text style={styles.growthPill}>
              📈 Đầu khóa: {v5Data.baselineScore10}đ ➔ Hiện tại: {v5Data.currentScore10}đ (
              {v5Data.deltaScore10 >= 0 ? `+${v5Data.deltaScore10}` : v5Data.deltaScore10}đ)
            </Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable
                style={styles.ghostPill}
                onPress={() => onOpenDiagnostic(isFreeTrial ? 'mini6' : 'full')}
              >
                <Text style={styles.ghostPillText}>↻ Test lại</Text>
              </Pressable>
              {!isFreeTrial && !leave?.isPaused && (sessionToken || accessCode) ? (
                <Pressable style={styles.ghostPill} onPress={handleToggleLeave}>
                  <Text style={styles.ghostPillText}>⏸ Bảo lưu</Text>
                </Pressable>
              ) : null}
            </View>
          </View>

          <Text style={{ fontSize: 12, fontWeight: '700', color: '#334155' }}>
            🔴 {v5Data.redCount} Đỏ · 🟡 {v5Data.amberCount} Vàng · 🟢 {v5Data.greenCount} Xanh
          </Text>

          {activeTp ? (
            <View
              style={[
                styles.activeTopicPrescription,
                {
                  backgroundColor: bandPalette(activeTp.band).bg,
                  borderColor: bandPalette(activeTp.band).border,
                },
              ]}
            >
              <Text style={{ flex: 1, fontSize: 12, color: bandPalette(activeTp.band).text }}>
                <Text style={{ fontWeight: '800' }}>Chỉ định bài này ({activeTp.currentPct}%): </Text>
                {activeTp.videoActionLabel} · Bài tập Mức {activeTp.recommendedLevel}
              </Text>
              {activeTp.videoAction === 'jump_to_trap_scene' &&
              Number(activeTp.recommendedSceneSec) > 0 &&
              onSeekVideoSec ? (
                <Pressable
                  style={styles.ghostPill}
                  onPress={() => onSeekVideoSec(Number(activeTp.recommendedSceneSec))}
                >
                  <Text style={styles.ghostPillText}>
                    ⏩ Tua {fmtClockSec(activeTp.recommendedSceneSec)}
                  </Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
}

// ============================================================================
// 3. RADAR 3 VIỆC THÍCH ỨNG HÔM NAY TRÊN TAB "HÔM NAY" MOBILE
// ============================================================================
export function MobileTodayTop3RadarV5({
  sessionToken,
  onOpenCourseStudy,
}: {
  sessionToken?: string | null;
  onOpenCourseStudy: (courseId: number) => void;
}) {
  const [tasks, setTasks] = useState<any[]>([]);

  useEffect(() => {
    if (!sessionToken) return;
    let alive = true;
    callMobileClassroomV5Api('today-tasks', {
      method: 'GET',
      sessionToken,
    })
      .then((res) => {
        if (alive && Array.isArray(res?.tasks)) setTasks(res.tasks);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [sessionToken]);

  if (tasks.length === 0) return null;

  return (
    <View style={styles.radarCard}>
      <Text style={styles.radarKicker}>🎯 LỘ TRÌNH THÍCH ỨNG HÔM NAY · 3 VIỆC TĂNG ĐIỂM NHANH NHẤT</Text>
      {tasks.map((t, idx) => (
        <View key={t.id ?? idx} style={styles.radarItem}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 11, fontWeight: '800', color: '#047857' }}>
              ƯU TIÊN #{idx + 1} · ~{t.estimatedMinutes ?? 15} phút
            </Text>
            <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#0F172A' }}>
              {formatInlineTexForNativeText(String(t.title ?? ''))}
            </Text>
            <Text style={{ fontSize: 12, color: '#475569' }}>{t.subtitle}</Text>
          </View>
          <Pressable
            style={styles.primaryBtn}
            onPress={() => onOpenCourseStudy(Number(t.courseId))}
          >
            <Text style={styles.primaryBtnText}>{t.ctaLabel || 'Mở ngay'}</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

// ============================================================================
// 4. SỔ PHỤC THÙ LỖI SAI CÁ NHÂN TRÊN TAB "ÔN TẬP" MOBILE
// ============================================================================
export function MobileUnifiedMistakeNotebookV5({
  sessionToken,
}: {
  sessionToken?: string | null;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!sessionToken) return;
    let alive = true;
    callMobileClassroomV5Api('mistakes', {
      method: 'GET',
      sessionToken,
    })
      .then((res) => {
        if (alive && Array.isArray(res?.mistakes)) setItems(res.mistakes);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [sessionToken]);

  const resolveItem = async (id: number) => {
    try {
      await callMobileClassroomV5Api('mistakes/resolve', {
        method: 'POST',
        sessionToken,
        body: { mistakeId: id },
      });
      setItems((prev) => prev.filter((x) => x.id !== id));
    } catch {}
  };

  if (!sessionToken) return null;

  return (
    <View
      style={[
        styles.mistakeWrap,
        items.length > 0 && { borderColor: '#FCA5A5', backgroundColor: '#FFF5F5' },
      ]}
    >
      <Pressable style={styles.rowBetween} onPress={() => setOpen((v) => !v)}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: 15, fontWeight: '800', color: '#141917' }}>
            📕 Sổ Phục Thù Lỗi Sai Cá Nhân ({items.length})
          </Text>
          <Text style={{ fontSize: 12, color: '#5B6661' }}>
            Tự động gom câu sai từ Test Đầu Khóa, Bài tập Phòng học &amp; Đề thi để em khóa chặt lỗi
          </Text>
        </View>
        <Text style={{ fontSize: 14, fontWeight: '800', color: '#5B6661' }}>
          {open ? '▴' : '▾'}
        </Text>
      </Pressable>

      {open ? (
        <View style={{ gap: 8, marginTop: 10 }}>
          {items.length === 0 ? (
            <Text style={{ fontSize: 12.5, color: '#065F46', fontWeight: '600' }}>
              ✓ Sổ Phục Thù đang sạch 0 lỗi tồn đọng!
            </Text>
          ) : (
            items.slice(0, 15).map((m) => (
              <View key={m.id} style={styles.mistakeCard}>
                <View style={styles.rowBetween}>
                  <Text style={{ flex: 1, fontSize: 12, fontWeight: '800', color: '#991B1B' }}>
                    {formatInlineTexForNativeText(String(m.topicTitle || 'Chủ đề cần ôn'))} · Sai{' '}
                    {m.wrongCount} lần
                  </Text>
                  <Pressable style={styles.ghostPill} onPress={() => void resolveItem(m.id)}>
                    <Text style={styles.ghostPillText}>✓ Đã hiểu</Text>
                  </Pressable>
                </View>
                <Text style={{ fontSize: 13, color: '#0F172A', lineHeight: 19 }}>
                  {formatInlineTexForNativeText(String(m.promptTex ?? ''))}
                </Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#059669' }}>
                  ✓ Đáp án chuẩn: {formatInlineTexForNativeText(String(m.correctAnswerTex ?? ''))}
                </Text>
              </View>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  modalRoot: { flex: 1, backgroundColor: '#F8FAFC' },
  headerBar: {
    backgroundColor: '#064E3B',
    paddingTop: Platform.OS === 'ios' ? 50 : 18,
    paddingBottom: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerKicker: { color: '#A7F3D0', fontSize: 10.5, fontWeight: '800' },
  headerTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800', marginTop: 2 },
  timerPill: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
  },
  timerText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  closeBtn: {
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 9,
  },
  closeBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' },
  scrollBody: { padding: 14, gap: 12, paddingBottom: 32 },
  centerBox: { padding: 32, alignItems: 'center', gap: 10 },
  subText: { fontSize: 12.5, color: '#475569', lineHeight: 18 },
  scoreSummaryBox: {
    backgroundColor: '#ECFDF5',
    borderWidth: 1.5,
    borderColor: '#6EE7B7',
    borderRadius: 14,
    padding: 14,
    gap: 4,
  },
  scoreKicker: { fontSize: 11, fontWeight: '800', color: '#047857' },
  scoreBig: { fontSize: 26, fontWeight: '900', color: '#064E3B' },
  sectionHeading: { fontSize: 14.5, fontWeight: '800', color: '#0F172A', marginTop: 4 },
  topicCard: { borderWidth: 1.5, borderRadius: 12, padding: 11, gap: 5 },
  topicTitle: { fontSize: 13.5, fontWeight: '800', color: '#0F172A' },
  bandTag: {
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
  emailSyncBox: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 11,
    gap: 6,
  },
  emailSyncLabel: { fontSize: 12, color: '#334155', fontWeight: '600' },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#94A3B8',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 15,
    color: '#0F172A',
  },
  qNumChip: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  qNumChipDone: { backgroundColor: '#DCFCE7', borderColor: '#86EFAC' },
  qNumChipActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  qNumText: { fontSize: 12.5, fontWeight: '800', color: '#334155' },
  qCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    padding: 13,
    gap: 10,
  },
  qMetaBadge: { fontSize: 12, fontWeight: '800', color: ACCENT },
  optBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  optBtnActive: { borderColor: ACCENT, borderWidth: 2, backgroundColor: '#ECFDF5' },
  optLetter: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: ACCENT,
    color: '#FFFFFF',
    textAlign: 'center',
    lineHeight: 26,
    fontWeight: '800',
    fontSize: 13,
    overflow: 'hidden',
  },
  optText: { flex: 1, fontSize: 13.5, color: '#0F172A', lineHeight: 19 },
  tfRow: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  tfToggle: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  tfToggleActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  tfToggleText: { fontSize: 12.5, fontWeight: '800', color: '#334155' },
  navRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  footerBar: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  footerMeta: { fontSize: 12, color: '#475569', fontWeight: '700' },
  primaryBtn: {
    backgroundColor: ACCENT,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 9,
    alignItems: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 12.5, fontWeight: '800' },
  ghostPill: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  ghostPillText: { fontSize: 12, fontWeight: '800', color: '#0F172A' },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  bannerWrap: {
    borderWidth: 1.5,
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  pausedBar: {
    backgroundColor: '#EFF6FF',
    borderRadius: 9,
    padding: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  pausedText: { flex: 1, fontSize: 12, fontWeight: '700', color: '#1E3A8A' },
  growthPill: {
    fontSize: 12,
    fontWeight: '800',
    color: '#065F46',
    flex: 1,
  },
  activeTopicPrescription: {
    borderWidth: 1,
    borderRadius: 9,
    padding: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  radarCard: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1.5,
    borderColor: '#86EFAC',
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  radarKicker: { fontSize: 11, fontWeight: '800', color: '#065F46' },
  radarItem: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 11,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  mistakeWrap: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#DFE5DF',
    borderRadius: 14,
    padding: 13,
  },
  mistakeCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 10,
    padding: 10,
    gap: 5,
  },
});

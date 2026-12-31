import { MobileAdaptiveGrowthBannerV5, MobileCourseDiagnosticModalV5 } from "./MobileCourseDiagnosticV5";
import { useSmartKeyboardLiftScroll } from "./ui";
/**
 * LessonStudyPlayerMobile.tsx
 * Phòng học 4 bước Native cho hoc-toan-mobile (React Native / Expo)
 *   Bước 1: Video 16:9 + Thanh mốc phân cảnh (sceneTimeline) + Mở/Chia sẻ Phiếu PDF 1 trang A4
 *   Bước 2: Chốt nhanh lý thuyết (2–3 câu khái niệm cốt lõi)
 *   Bước 3: Khay bài tập SGK chấm tự động 4 dạng (MC, Đúng/Sai 4 ý, Trả lời ngắn, Tự luận chốt bước)
 *           + Gợi ý 1 dòng + Video chữa câu + Đổi số 1–1 + Hỏi Gia sư AI
 *   Bước 4: Tổng kết Độ vững (Mastery >= 70% tích xanh Qua bài) & Qua bài tiếp theo
 *
 * Tuân thủ tuyệt đối chính sách Google Play & App Store:
 *   - Không hiển thị nút thanh toán thanh toán web bên ngoài trên ứng dụng di động.
 *   - Không dùng ký hiệu tổng Sigma (ký hiệu tổng bị cấm) và không hiện nhắc "nhắc xoay màn hình".
 */

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { formatInlineTexForNativeText } from './MobileInlineMathTitle';
import {
  MobileFocusModeTopBarV4,
  MobileFormulaHandbookModalV4,
  MobileQuestionReportButtonV4,
  MobileScaffoldedEssayCardV4,
} from './ClassroomV4MobileWidgets';
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View, Platform } from "react-native";

export type LessonTier = "sgk" | "sbt";

export interface MobileLessonStudyApi {
  getLessonStudyRoom: (input: Record<string, any>) => Promise<any>;
  recordLessonStudyMedia: (input: Record<string, any>) => Promise<any>;
  submitLessonQuickCheck: (input: Record<string, any>) => Promise<any>;
  submitLessonExerciseAttempt: (input: Record<string, any>) => Promise<any>;
  getLessonTwinExercise: (input: Record<string, any>) => Promise<any>;
}

export interface LessonStudyPlayerMobileProps {
  courseId: number;
  initialLessonId?: number;
  bankLessonId?: number;
  accessCode?: string;
  sessionToken?: string;
  apiBaseUrl?: string;
  api?: MobileLessonStudyApi;
  /** Truyền component hiển thị công thức KaTeX hiện có của hoc-toan-mobile (nếu có) */
  renderMath?: (tex: string) => React.ReactNode;
  /** Truyền component trình phát video native (expo-video / expo-av / WebView) nếu muốn điều khiển tua mượt */
  renderVideoPlayer?: (args: {
    videoUrl: string;
    seekToSec: number | null;
    resumeSec: number;
    onProgressSec: (currentSec: number, durationSec: number) => void;
    onRefreshVideoUrl?: () => Promise<string | null>;
  }) => React.ReactNode;
  /** Điều hướng sang màn Hỏi liền (QuickAsk check_one_question) kèm ngữ cảnh bài tập */
  onOpenQuickAsk?: (prefill: {
    contextKind: string;
    contextId: number;
    contextLabel: string;
    promptText: string;
  }) => void;
  onBack?: () => void;
  freeTrialFirstLesson?: boolean;
}

function createFallbackMobileApi(baseUrl = "https://hocgihocdi.online"): MobileLessonStudyApi {
  const rpc = async (action: string, input: Record<string, any>) => {
    const cleanBase = baseUrl.replace(/\/+$/, "");
    const res = await fetch(`${cleanBase}/actions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action, args: input }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.error) {
      throw new Error(json?.error?.message || json?.error || `Lỗi kết nối (${res.status})`);
    }
    return json?.data !== undefined ? json.data : json;
  };
  return {
    getLessonStudyRoom: (input) => rpc("getLessonStudyRoom", input),
    recordLessonStudyMedia: (input) => rpc("recordLessonStudyMedia", input),
    submitLessonQuickCheck: (input) => rpc("submitLessonQuickCheck", input),
    submitLessonExerciseAttempt: (input) => rpc("submitLessonExerciseAttempt", input),
    getLessonTwinExercise: (input) => rpc("getLessonTwinExercise", input),
  };
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function resolveFullMediaUrl(rawUrl: string, baseUrl: string): string {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed) return "";
  const cleanBase = baseUrl.replace(/\/+$/, "");
  const driveMatch =
    trimmed.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,64})/i) ||
    trimmed.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]{20,64})/i);
  if (driveMatch?.[1]) {
    return `${cleanBase}/api/media/drive-mp4/${driveMatch[1]}`;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `${cleanBase}/${trimmed.replace(/^\/+/, "")}`;
}

export function LessonStudyPlayerMobile({
  courseId,
  initialLessonId,
  bankLessonId,
  accessCode,
  sessionToken,
  apiBaseUrl = "https://hocgihocdi.online",
  api,
  renderMath,
  renderVideoPlayer,
  onOpenQuickAsk,
  onBack,
  freeTrialFirstLesson = false,
}: LessonStudyPlayerMobileProps) {
  const kbLift = useSmartKeyboardLiftScroll();
  const client = useMemo(
    () => api ?? createFallbackMobileApi(apiBaseUrl),
    [api, apiBaseUrl]
  );

  const [activeLessonId, setActiveLessonId] = useState<number | undefined>(initialLessonId);
  const [tier, setTier] = useState<LessonTier>("sgk");
  const [activeStep, setActiveStep] = useState<1 | 2 | 3 | 4>(1);
  const [syllabusModalOpen, setSyllabusModalOpen] = useState<boolean>(false);
  const [formulaModalOpen, setFormulaModalOpen] = useState<boolean>(false);
  const [onePageSheetModalOpenV51, setOnePageSheetModalOpenV51] = useState<boolean>(false);
  const [v4Override, setV4Override] = useState<any>(null);

  const [room, setRoom] = useState<any | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>("");

  // Step 1 state
  const [seekToSec, setSeekToSec] = useState<number | null>(null);
  const [currentSec, setCurrentSec] = useState<number>(0);
  const [formulasExpanded, setFormulasExpanded] = useState<boolean>(false);

  // Step 2 state
  const [qcSelections, setQcSelections] = useState<Record<string, number>>({});
  const [qcResult, setQcResult] = useState<any | null>(null);
  const [qcSubmitting, setQcSubmitting] = useState<boolean>(false);

  // Step 3 state
  const [activeQuestionId, setActiveQuestionId] = useState<number | null>(null);
  const [step3SubMode, setStep3SubMode] = useState<"exercises" | "essay3step">("exercises");
  const [selectedRelatedVideoUrl, setSelectedRelatedVideoUrl] = useState<string | null>(null);
  const [diagOpenV5, setDiagOpenV5] = useState(false);
  const [diagModeV5, setDiagModeV5] = useState<"full" | "mini6">("full");
  const autoPromptedCoursesV5Ref = React.useRef<Set<number>>(new Set());
  const [openSolutionVideoForId, setOpenSolutionVideoForId] = useState<number | null>(null);
  const [mcDraft, setMcDraft] = useState<Record<number, number>>({});
  const [tfDraft, setTfDraft] = useState<Record<number, Array<boolean | null>>>({});
  const [shortDraft, setShortDraft] = useState<Record<number, string>>({});
  const [essayRubricDraft, setEssayRubricDraft] = useState<
    Record<number, "matched" | "partial" | "need_help">
  >({});
  const [hintOpenMap, setHintOpenMap] = useState<Record<number, boolean>>({});
  const [exFeedbackMap, setExFeedbackMap] = useState<Record<number, any>>({});
  const [submittingQId, setSubmittingQId] = useState<number | null>(null);

  // Twin 1-1 state
  const [twinMap, setTwinMap] = useState<Record<number, any>>({});
  const [twinFeedbackMap, setTwinFeedbackMap] = useState<Record<number, any>>({});
  const [loadingTwinForId, setLoadingTwinForId] = useState<number | null>(null);

  const MathBlock = useCallback(
    (tex: string | null | undefined, textStyle?: any) => {
      const clean = String(tex ?? "").trim();
      if (!clean) return null;
      if (renderMath) return <View>{renderMath(clean)}</View>;
      return <Text style={[styles.bodyText, textStyle]}>{clean}</Text>;
    },
    [renderMath]
  );

  const loadRoom = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const data = await client.getLessonStudyRoom({
        courseId,
        lessonId: activeLessonId,
        bankLessonId,
        tier,
        accessCode,
        sessionToken,
        freeTrialFirstLesson,
      });
      setRoom(data);
      const effCid = Number(data?.effectiveCourseId ?? courseId ?? 0);
      if (
        effCid > 0 &&
        data?.v5Adaptive?.needsDiagnosticGate &&
        !freeTrialFirstLesson &&
        !autoPromptedCoursesV5Ref.current.has(effCid)
      ) {
        autoPromptedCoursesV5Ref.current.add(effCid);
        setDiagModeV5("full");
        setDiagOpenV5(true);
      }
      if (data?.lessonMeta?.lessonId) {
        setActiveLessonId(Number(data.lessonMeta.lessonId));
      }
      setCurrentSec(Number(data?.step1Lecture?.resumeSec ?? 0));
      const initQc: Record<string, number> = {};
      for (const c of data?.step2QuickCheck?.cards ?? []) {
        if (typeof c.selectedIndex === "number" && c.selectedIndex >= 0) {
          initQc[c.id] = c.selectedIndex;
        }
      }
      setQcSelections(initQc);
      setQcResult(null);
      const firstQ = data?.step3Exercises?.items?.[0];
      setActiveQuestionId(firstQ ? Number(firstQ.questionId) : null);
      setSelectedRelatedVideoUrl(null);
      setOpenSolutionVideoForId(null);
      setStep3SubMode("exercises");
    } catch (err: any) {
      setErrorMsg(err?.message || "Chưa tải được bài học.");
    } finally {
      setLoading(false);
    }
  }, [client, courseId, activeLessonId, bankLessonId, tier, accessCode, sessionToken, freeTrialFirstLesson]);

  useEffect(() => {
    void loadRoom();
  }, [loadRoom]);

  const handleOpenPdf = async (rawPdfUrl: string, title: string) => {
    const url = resolveFullMediaUrl(rawPdfUrl, apiBaseUrl);
    if (!url) return;
    try {
      await Linking.openURL(url);
      if (room?.lessonMeta?.lessonId) {
        void client.recordLessonStudyMedia({
          courseId,
          lessonId: room.lessonMeta.lessonId,
          bankLessonId: room.lessonMeta.bankLessonId,
          tier,
          eventKind: "pdf_open",
          accessCode,
          sessionToken,
          freeTrialFirstLesson,
        });
      }
    } catch {
      await Share.share({ message: `${title} — Phiếu PDF 1 trang: ${url}`, url });
    }
  };

  const handleMarkVideoCompletedManualOrAuto = async (pct: number, sec: number) => {
    if (!room?.lessonMeta?.lessonId) return;
    try {
      const res = await client.recordLessonStudyMedia({
        courseId,
        lessonId: room.lessonMeta.lessonId,
        bankLessonId: room.lessonMeta.bankLessonId,
        tier,
        eventKind: "video_progress",
        currentTimeSec: sec,
        watchedPct: pct,
        accessCode,
        sessionToken,
      });
      setRoom((prev: any) =>
        prev
          ? {
              ...prev,
              step1Lecture: {
                ...prev.step1Lecture,
                videoCompleted: res.videoCompleted,
                maxWatchedPct: res.maxWatchedPct,
              },
              step4Summary: {
                ...prev.step4Summary,
                masteryPct: res.masteryPct,
                lessonCompleted: res.lessonCompleted,
              },
            }
          : prev
      );
    } catch {
      // ignore transient network failure
    }
  };

  const handleSubmitQuickCheck = async () => {
    if (!room?.lessonMeta?.lessonId) return;
    setQcSubmitting(true);
    try {
      const res = await client.submitLessonQuickCheck({
        courseId,
        lessonId: room.lessonMeta.lessonId,
        bankLessonId: room.lessonMeta.bankLessonId,
        tier,
        answers: qcSelections,
        accessCode,
        sessionToken,
      });
      setQcResult(res);
      setRoom((prev: any) =>
        prev
          ? {
              ...prev,
              step2QuickCheck: {
                ...prev.step2QuickCheck,
                score: Math.max(prev.step2QuickCheck.score, res.score),
                passed: res.bestPassed,
              },
              step4Summary: {
                ...prev.step4Summary,
                masteryPct: res.masteryPct,
                lessonCompleted: res.lessonCompleted,
              },
            }
          : prev
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Chưa chấm được chốt lý thuyết.");
    } finally {
      setQcSubmitting(false);
    }
  };

  const submitExercise = async (
    ex: any,
    actionKind: "submit" | "peek_solution",
    opts?: { isTwin?: boolean; baseQuestionId?: number }
  ) => {
    if (!room?.lessonMeta?.lessonId || !ex) return;
    const qId = Number(ex.questionId);
    setSubmittingQId(qId);
    try {
      const res = await client.submitLessonExerciseAttempt({
        courseId,
        lessonId: room.lessonMeta.lessonId,
        bankLessonId: room.lessonMeta.bankLessonId,
        tier,
        questionId: qId,
        sourceKind: ex.sourceKind,
        isTwin: opts?.isTwin,
        baseQuestionId: opts?.baseQuestionId,
        actionKind,
        answer:
          actionKind === "submit"
            ? {
                choiceIndex: mcDraft[qId],
                tfChoices: tfDraft[qId],
                shortText: shortDraft[qId],
                essaySelfCheck: essayRubricDraft[qId] ?? "matched",
              }
            : undefined,
        accessCode,
        sessionToken,
      });

      if (opts?.isTwin && opts.baseQuestionId) {
        setTwinFeedbackMap((p) => ({ ...p, [opts.baseQuestionId!]: res }));
      } else {
        setExFeedbackMap((p) => ({ ...p, [qId]: res }));
      }

      setRoom((prev: any) =>
        prev
          ? {
              ...prev,
              step3Exercises: {
                ...prev.step3Exercises,
                solvedCount: res.progress.exercisesSolvedCount,
                twinSolvedCount: res.progress.twinSolvedCount,
                peekedPendingTwinCount: res.progress.peekedPendingTwinCount,
              },
              step4Summary: {
                ...prev.step4Summary,
                masteryPct: res.progress.masteryPct,
                lessonCompleted: res.progress.lessonCompleted,
              },
              ...(res?.v5Escalation?.dashboard
                ? {
                    v5Adaptive: {
                      ...prev.v5Adaptive,
                      ...res.v5Escalation.dashboard,
                      activeTopicAdaptive:
                        res.v5Escalation.updatedTopic ?? prev.v5Adaptive?.activeTopicAdaptive,
                    },
                  }
                : {}),
            }
          : prev
      );
    } catch (err: any) {
      setErrorMsg(err?.message || "Chưa chấm được bài tập.");
    } finally {
      setSubmittingQId(null);
    }
  };

  const handleLoadTwin = async (baseEx: any) => {
    const baseId = Number(baseEx.questionId);
    setLoadingTwinForId(baseId);
    try {
      const trayIds = (room?.step3Exercises?.items ?? []).map((x: any) => Number(x.questionId));
      const res = await client.getLessonTwinExercise({
        courseId,
        lessonId: room?.lessonMeta?.lessonId,
        questionId: baseId,
        excludeIds: trayIds,
        accessCode,
        sessionToken,
      });
      setTwinMap((p) => ({ ...p, [baseId]: res }));
      setTwinFeedbackMap((p) => {
        const next = { ...p };
        delete next[baseId];
        return next;
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Chưa tải được câu đổi số 1–1.");
    } finally {
      setLoadingTwinForId(null);
    }
  };

  if (loading && !room) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator size="large" color="#0B6B4F" />
        <Text style={styles.mutedText}>Đang tải Phòng học 4 bước…</Text>
      </View>
    );
  }

  if (errorMsg && !room) {
    return (
      <View style={styles.centerBox}>
        <Text style={styles.errText}>{errorMsg}</Text>
        <Pressable style={styles.primaryBtn} onPress={() => void loadRoom()}>
          <Text style={styles.primaryBtnText}>Thử lại</Text>
        </Pressable>
      </View>
    );
  }

  if (!room || room.locked) {
    return (
      <View style={styles.centerBox}>
        <Text style={styles.titleText}>Khóa học chưa kích hoạt trên tài khoản này</Text>
        <Text style={styles.mutedText}>
          Em vui lòng đăng nhập đúng tài khoản học viên đã ghi danh khóa học để mở Phòng học 4 bước.
        </Text>
      </View>
    );
  }

  const meta = room.lessonMeta;
  const s1 = room.step1Lecture;
  const s2 = room.step2QuickCheck;
  const s3 = room.step3Exercises;
  const s4 = room.step4Summary;
  const hasLessons = (room.syllabus?.length ?? 0) > 0;
  const isEmptyRoom =
    room.empty === true || room.hasFourStepContent === false || !hasLessons;

  if (isEmptyRoom) {
    return (
      <View style={styles.centerBox}>
        <Text style={styles.titleText}>Khóa học này chưa có bài học 4 bước</Text>
        <Text style={[styles.mutedText, { textAlign: "center" }]}>
          Nội dung bài học 4 bước hiện chưa sẵn sàng cho khóa học này. Em hãy quay lại danh sách khóa học để chọn bài luyện phù hợp.
        </Text>
        {onBack ? (
          <Pressable style={styles.primaryBtn} onPress={onBack}>
            <Text style={styles.primaryBtnText}>Quay lại danh sách khóa học</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const hasStudyContent =
    hasLessons &&
    (Boolean(s1?.hasVideo) ||
      Number(s2?.total ?? 0) > 0 ||
      Number(s3?.totalCount ?? 0) > 0);
  const effectiveMasteryPct = hasStudyContent ? Number(s4?.masteryPct ?? 0) : 0;
  const effectiveLessonCompleted = hasStudyContent && Boolean(s4?.lessonCompleted);
  const essayModeEnabled = (v4Override ?? room?.v4)?.enableEssayMode !== false;
  const exercises: any[] = (s3?.items ?? []).filter(
    (it: any) => essayModeEnabled || String(it?.questionType || "") !== "essay"
  );
  const activeEx =
    exercises.find((e) => Number(e.questionId) === Number(activeQuestionId)) ??
    exercises[0] ??
    null;

  const renderQuestionInteractive = (
    ex: any,
    fb: any,
    opts?: { isTwin?: boolean; baseQuestionId?: number }
  ) => {
    const qId = Number(ex.questionId);
    const qType = String(ex.questionType || "multiple_choice");
    const busy = submittingQId === qId;
    const explanation = fb?.explanationTex ?? ex.explanationTex;
    const correctAns = fb?.correctAnswerDisplay ?? ex.correctAnswerDisplay;
    const diagnosis = fb?.diagnosis ?? ex.attemptState?.lastDiagnosis;

    return (
      <View style={{ gap: 12 }}>
        {ex.sharedStemTex ? MathBlock(ex.sharedStemTex) : null}
        {MathBlock(ex.promptTex, { fontWeight: "600" })}

        {qType === "multiple_choice" && (
          <View style={{ gap: 8 }}>
            {(ex.options ?? []).map((opt: string, idx: number) => {
              const letter = String.fromCharCode(65 + idx);
              const selected = mcDraft[qId] === idx;
              return (
                <Pressable
                  key={idx}
                  style={[styles.optionRow, selected && styles.optionRowSelected]}
                  onPress={() => setMcDraft((p) => ({ ...p, [qId]: idx }))}
                >
                  <View style={styles.letterCircle}>
                    <Text style={styles.letterText}>{letter}</Text>
                  </View>
                  <View style={{ flex: 1 }}>{MathBlock(opt)}</View>
                </Pressable>
              );
            })}
          </View>
        )}

        {qType === "true_false" && (
          <View style={{ gap: 8 }}>
            {(ex.options ?? []).map((stmt: string, idx: number) => {
              const label = String.fromCharCode(97 + idx);
              const val = tfDraft[qId]?.[idx] ?? null;
              return (
                <View key={idx} style={styles.tfCard}>
                  <View style={{ marginBottom: 8 }}>
                    <Text style={styles.boldText}>{label})</Text>
                    {MathBlock(stmt)}
                  </View>
                  <View style={styles.rowWrap}>
                    <Pressable
                      style={[styles.smallBtn, val === true && styles.trueActiveBtn]}
                      onPress={() =>
                        setTfDraft((p) => {
                          const arr = [...(p[qId] ?? [null, null, null, null])];
                          arr[idx] = true;
                          return { ...p, [qId]: arr };
                        })
                      }
                    >
                      <Text style={[styles.smallBtnText, val === true && styles.whiteText]}>
                        Đúng
                      </Text>
                    </Pressable>
                    <Pressable
                      style={[styles.smallBtn, val === false && styles.falseActiveBtn]}
                      onPress={() =>
                        setTfDraft((p) => {
                          const arr = [...(p[qId] ?? [null, null, null, null])];
                          arr[idx] = false;
                          return { ...p, [qId]: arr };
                        })
                      }
                    >
                      <Text style={[styles.smallBtnText, val === false && styles.whiteText]}>
                        Sai
                      </Text>
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        )}

        {qType === "short_answer" && (
          <View style={{ gap: 8 }}>
            <TextInput
              style={styles.shortInput}
              placeholder="Nhập đáp số (VD: -0,375 hoặc 1403)"
              placeholderTextColor="#94a3b8"
              keyboardType={Platform.OS === "ios" ? "numbers-and-punctuation" : "decimal-pad"}
              value={shortDraft[qId] ?? ""}
              onChangeText={(t) => setShortDraft((p) => ({ ...p, [qId]: t }))}
            />
            <View style={styles.rowWrap}>
              {["-", ",", "/"].map((sym) => (
                <Pressable
                  key={sym}
                  style={styles.smallBtn}
                  onPress={() =>
                    setShortDraft((p) => ({ ...p, [qId]: `${p[qId] ?? ""}${sym}` }))
                  }
                >
                  <Text style={styles.boldText}>{sym}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {qType === "essay" && (
          <View style={styles.rowWrap}>
            {(
              [
                { key: "matched", label: "✓ Đã giải khớp đáp số" },
                { key: "partial", label: "~ Đúng hướng chính" },
                { key: "need_help", label: "? Cần xem mẫu & hỏi AI" },
              ] as const
            ).map((r) => (
              <Pressable
                key={r.key}
                style={[
                  styles.smallBtn,
                  (essayRubricDraft[qId] ?? "matched") === r.key && styles.brandActiveBtn,
                ]}
                onPress={() => setEssayRubricDraft((p) => ({ ...p, [qId]: r.key }))}
              >
                <Text
                  style={[
                    styles.smallBtnText,
                    (essayRubricDraft[qId] ?? "matched") === r.key && styles.whiteText,
                  ]}
                >
                  {r.label}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {hintOpenMap[qId] && ex.hintTex ? (
          <View style={styles.hintBox}>
            <Text style={styles.boldText}>💡 Gợi ý mở hướng:</Text>
            {MathBlock(ex.hintTex)}
          </View>
        ) : null}

        <View style={styles.rowWrap}>
          <Pressable
            style={[styles.primaryBtn, busy && { opacity: 0.6 }]}
            disabled={busy}
            onPress={() => void submitExercise(ex, "submit", opts)}
          >
            <Text style={styles.primaryBtnText}>
              {busy ? "Đang chấm…" : "Chấm bài ngay"}
            </Text>
          </Pressable>

          {ex.hintTex ? (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() => setHintOpenMap((p) => ({ ...p, [qId]: !p[qId] }))}
            >
              <Text style={styles.secondaryBtnText}>
                {hintOpenMap[qId] ? "Ẩn gợi ý" : "💡 Gợi ý"}
              </Text>
            </Pressable>
          ) : null}

          {!explanation && !opts?.isTwin ? (
            <Pressable
              style={styles.secondaryBtn}
              disabled={busy}
              onPress={() => void submitExercise(ex, "peek_solution", opts)}
            >
              <Text style={styles.secondaryBtnText}>📖 Xem giải mẫu</Text>
            </Pressable>
          ) : null}

          {onOpenQuickAsk ? (
            <Pressable
              style={styles.secondaryBtn}
              onPress={() =>
                onOpenQuickAsk(
                  fb?.quickAskPrefill ?? {
                    contextKind: "bank_question",
                    contextId: qId,
                    contextLabel: ex.sgkBadge,
                    promptText: `Nhờ Gia sư AI dò nháp giúp em ${ex.sgkBadge} (#${qId}) ạ!`,
                  }
                )
              }
            >
              <Text style={styles.secondaryBtnText}>💬 Hỏi Gia sư AI</Text>
            </Pressable>
          ) : null}
        </View>

        {(fb || correctAns || explanation) && (
          <View style={{ gap: 10 }}>
            {fb?.actionKind === "submit" ? (
              <View style={fb.correct ? styles.okBox : styles.errBox}>
                <Text style={styles.boldText}>
                  {fb.correct
                    ? "✓ Chính xác! Em đã nắm vững bài này."
                    : `✗ Chưa đúng — Đáp án chuẩn: ${correctAns}`}
                </Text>
                {diagnosis ? MathBlock(diagnosis) : null}
              </View>
            ) : null}

            {fb?.promptTwinToLockMastery && !opts?.isTwin ? (
              <View style={styles.warnBox}>
                <Text style={styles.bodyText}>
                  🔄 Em vừa mở lời giải mẫu trước khi tự giải — hãy bấm{" "}
                  <Text style={styles.boldText}>Làm câu tương tự đổi số 1–1</Text> bên dưới để ăn
                  trọn 100% điểm vững câu này nhé!
                </Text>
              </View>
            ) : null}

            {explanation ? (
              <View style={styles.solutionBox}>
                <Text style={styles.boldText}>📘 Lời giải chi tiết:</Text>
                {MathBlock(explanation)}
              </View>
            ) : null}

            {!opts?.isTwin ? (
              <View style={styles.rowWrap}>
                {ex.hasTwin ? (
                  <Pressable
                    style={styles.primaryBtn}
                    disabled={loadingTwinForId === qId}
                    onPress={() => void handleLoadTwin(ex)}
                  >
                    <Text style={styles.primaryBtnText}>
                      {loadingTwinForId === qId
                        ? "Đang tải câu 1–1…"
                        : "🔄 Làm câu tương tự đổi số 1–1"}
                    </Text>
                  </Pressable>
                ) : null}

                {ex.solutionVideo?.videoUrl ? (
                  <Pressable
                    style={styles.secondaryBtn}
                    onPress={() => {
                      if (renderVideoPlayer) {
                        setOpenSolutionVideoForId((prev) => (prev === qId ? null : qId));
                      } else {
                        void Linking.openURL(
                          resolveFullMediaUrl(ex.solutionVideo.videoUrl, apiBaseUrl)
                        );
                      }
                    }}
                  >
                    <Text style={styles.secondaryBtnText}>
                      {openSolutionVideoForId === qId ? "▾ Ẩn video thầy chữa" : "🎬 Xem video thầy chữa"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}

            {!opts?.isTwin && openSolutionVideoForId === qId && ex.solutionVideo?.videoUrl && renderVideoPlayer ? (
              <View style={[styles.videoBox, { marginTop: 6 }]}>
                {renderVideoPlayer({
                  videoUrl: resolveFullMediaUrl(ex.solutionVideo.videoUrl, apiBaseUrl),
                  seekToSec: null,
                  resumeSec: 0,
                  onProgressSec: () => {},
                })}
              </View>
            ) : null}
          </View>
        )}
      </View>
    );
  };

  return (
    <ScrollView
      ref={kbLift.activeScrollRef}
      onScroll={(e) => kbLift.registerScroll(e)}
      scrollEventThrottle={16}
      onTouchEndCapture={kbLift.notifyPossibleFocusChange}
      style={styles.container}
      contentContainerStyle={[styles.content, { paddingBottom: Math.max(40, kbLift.keyboardBottomPad) }]}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
    >
      <MobileFocusModeTopBarV4
        lessonTitle={String(meta?.displayTitle || meta?.title || "")}
        activeStep={activeStep}
        nextActionLabel={
          activeStep === 1
            ? "Việc tiếp theo: Chốt nhanh lý thuyết (Bước 2)"
            : activeStep === 2
              ? essayModeEnabled
                ? "Việc tiếp theo: Bài tập & Tự luận 3 bước (Bước 3)"
                : "Việc tiếp theo: Khay bài tập trắc nghiệm (Bước 3)"
              : activeStep === 3
                ? "Việc tiếp theo: Tổng kết qua bài (Bước 4)"
                : s4?.nextLesson
                  ? `Qua bài kế: ${s4.nextLesson.title}`
                  : "Ôn lại Gói bài tập"
        }
        onTriggerNextAction={() => {
          if (activeStep === 1) setActiveStep(2);
          else if (activeStep === 2) setActiveStep(3);
          else if (activeStep === 3) setActiveStep(4);
          else if (s4?.nextLesson) {
            setActiveLessonId(Number(s4.nextLesson.lessonId));
            setActiveStep(1);
          } else {
            setActiveStep(3);
          }
        }}
        onOpenSyllabus={() => setSyllabusModalOpen(true)}
        onOpenFormulaModal={() => setFormulaModalOpen(true)}
        onBack={onBack}
        v4Data={v4Override ?? room?.v4}
        courseId={courseId}
        sessionToken={sessionToken}
        accessCode={accessCode}
        apiBaseUrl={apiBaseUrl}
        onChuyenDeToggled={(nextV4) => setV4Override(nextV4)}
      />
      <MobileFormulaHandbookModalV4
        visible={formulaModalOpen}
        onClose={() => setFormulaModalOpen(false)}
        contextualCards={(v4Override ?? room?.v4)?.contextualFormulaCards ?? []}
        allCards={(v4Override ?? room?.v4)?.allFormulaCards ?? []}
        renderMath={renderMath}
      />
      {Number(room?.effectiveCourseId ?? courseId ?? 0) > 0 ? (
        <MobileAdaptiveGrowthBannerV5
          courseId={Number(room?.effectiveCourseId ?? courseId)}
          v5Data={room?.v5Adaptive}
          sessionToken={sessionToken}
          accessCode={accessCode}
          apiBaseUrl={apiBaseUrl}
          isFreeTrial={Boolean(freeTrialFirstLesson || room?.isFreeTrialFirstLesson)}
          onOpenDiagnostic={(m) => {
            setDiagModeV5(m);
            setDiagOpenV5(true);
          }}
          onSeekVideoSec={(sec) => {
            setActiveStep(1);
            setSeekToSec(sec);
            setCurrentSec(sec);
          }}
          onRefreshRoom={() => void loadRoom()}
        />
      ) : null}
      <MobileCourseDiagnosticModalV5
        visible={diagOpenV5}
        courseId={Number(room?.effectiveCourseId ?? courseId ?? 0)}
        courseTitle={String(meta?.chapterTitle || meta?.displayTitle || "")}
        mode={diagModeV5}
        sessionToken={sessionToken}
        accessCode={accessCode}
        apiBaseUrl={apiBaseUrl}
        onClose={() => setDiagOpenV5(false)}
        onCompletedAndSelectTopic={({ lessonId: targetLid }) => {
          if (targetLid && Number(targetLid) > 0 && Number(targetLid) !== Number(activeLessonId)) {
            setActiveLessonId(Number(targetLid));
            setActiveStep(1);
          } else {
            void loadRoom();
          }
        }}
      />
      {/* Đã gộp toàn bộ chọn Ngăn SGK/SBT, Độ vững & Mục lục vào nút Menu Hai Gạch (=) góc trên phải để Video hiện ngay lập tức */}

      {/* 4-STEP BAR: cuộn ngang không wrap để chip Bước 4 hiển thị trọn vẹn trên 360dp/390dp/SM-T531 */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.stepBarScroll}
        contentContainerStyle={styles.stepBarContent}
      >
        {(
          [
            { step: 1, title: "1. Video Lý thuyết", done: Boolean(s1?.videoCompleted) },
            { step: 2, title: "2. Khảo Lý thuyết", done: Boolean(s2?.passed) },
            {
              step: 3,
              title: `3. Bài tập (${s3?.solvedCount ?? 0}/${s3?.totalCount ?? 0})`,
              done:
                Number(s3?.totalCount ?? 0) > 0 &&
                Number(s3?.solvedCount ?? 0) >= Math.ceil(Number(s3.totalCount) * 0.7),
            },
            { step: 4, title: "4. Qua bài", done: effectiveLessonCompleted },
          ] as const
        ).map((st, idx) => (
          <React.Fragment key={st.step}>
            {idx > 0 ? (
              <Text style={{ color: "#64748B", fontWeight: "900", fontSize: 13 }}>→</Text>
            ) : null}
            <Pressable
              style={[
                styles.stepChip,
                activeStep === st.step && styles.stepChipActive,
              ]}
              onPress={() => setActiveStep(st.step)}
            >
              <Text
                numberOfLines={1}
                style={[
                  styles.stepChipText,
                  activeStep === st.step && styles.whiteText,
                ]}
              >
                {st.done ? "✓ " : ""}
                {st.title}
              </Text>
            </Pressable>
          </React.Fragment>
        ))}
      </ScrollView>

      {/* STEP 1: VIDEO PHÂN CẢNH + PHIẾU PDF 1 TRANG */}
      {activeStep === 1 && (
        <View style={styles.card}>
          {(selectedRelatedVideoUrl || s1?.videoUrl) ? (
            renderVideoPlayer ? (
              <View style={styles.videoBox}>
                {renderVideoPlayer({
                  videoUrl: resolveFullMediaUrl(selectedRelatedVideoUrl || s1.videoUrl, apiBaseUrl),
                  seekToSec,
                  resumeSec: Number(s1.resumeSec ?? 0),
                  onRefreshVideoUrl: async () => {
                    try {
                      const fresh = await client.getLessonStudyRoom({
                        courseId,
                        lessonId: activeLessonId,
                        bankLessonId,
                        tier,
                        accessCode,
                        sessionToken,
                        freeTrialFirstLesson,
                      });
                      const curIdx = Array.isArray(s1?.relatedVideos)
                        ? s1.relatedVideos.findIndex((rv: any) => rv.videoUrl === selectedRelatedVideoUrl)
                        : -1;
                      const nextRaw =
                        curIdx >= 0 && fresh?.step1Lecture?.relatedVideos?.[curIdx]?.videoUrl
                          ? fresh.step1Lecture.relatedVideos[curIdx].videoUrl
                          : fresh?.step1Lecture?.videoUrl;
                      if (nextRaw) {
                        if (curIdx >= 0) setSelectedRelatedVideoUrl(String(nextRaw));
                        return resolveFullMediaUrl(String(nextRaw), apiBaseUrl);
                      }
                    } catch {}
                    return null;
                  },
                  onProgressSec: (cur, dur) => {
                    setCurrentSec(cur);
                    if (dur > 0 && cur / dur >= 0.8 && !s1.videoCompleted) {
                      void handleMarkVideoCompletedManualOrAuto(
                        Math.round((cur / dur) * 100),
                        cur
                      );
                    }
                  },
                })}
              </View>
            ) : (
              <View style={styles.videoFallbackBox}>
                <Text style={styles.whiteBoldText}>🎬 Video bài giảng 16:9 Full HD</Text>
                <View style={styles.rowWrap}>
                  <Pressable
                    style={styles.primaryBtn}
                    onPress={() =>
                      void Linking.openURL(resolveFullMediaUrl(s1.videoUrl, apiBaseUrl))
                    }
                  >
                    <Text style={styles.primaryBtnText}>▶ Phát video bài giảng</Text>
                  </Pressable>
                  {!s1.videoCompleted ? (
                    <Pressable
                      style={styles.secondaryBtn}
                      onPress={() => void handleMarkVideoCompletedManualOrAuto(100, 0)}
                    >
                      <Text style={styles.secondaryBtnText}>✓ Đánh dấu đã học xong video</Text>
                    </Pressable>
                  ) : null}
                </View>
              </View>
            )
          ) : null}

          {Array.isArray(s1?.relatedVideos) && s1.relatedVideos.length > 1 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.horizontalRowContent}
            >
              {s1.relatedVideos.map((rv: any, idx: number) => {
                const isCur =
                  (selectedRelatedVideoUrl && selectedRelatedVideoUrl === rv.videoUrl) ||
                  (!selectedRelatedVideoUrl && idx === 0);
                return (
                  <Pressable
                    key={rv.id ?? idx}
                    style={[styles.smallBtn, { flexShrink: 0, maxWidth: 250 }, isCur && styles.brandActiveBtn]}
                    onPress={() => setSelectedRelatedVideoUrl(String(rv.videoUrl))}
                  >
                    <Text
                      numberOfLines={1}
                      style={[styles.smallBtnText, isCur && styles.whiteText]}
                    >
                      🎬 Video {idx + 1}: {rv.title}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : null}

          {(() => {
            const activeVidUrl = selectedRelatedVideoUrl || s1?.videoUrl || "";
            const matchedPart = Array.isArray(s1?.partVideos)
              ? s1.partVideos.find((pv: any) => pv.videoUrl === activeVidUrl)
              : null;
            const matchedRel = Array.isArray(s1?.relatedVideos)
              ? s1.relatedVideos.find((rv: any) => rv.videoUrl === activeVidUrl)
              : null;
            const activeScenes: any[] =
              (matchedPart?.sceneTimeline?.length ? matchedPart.sceneTimeline : null) ??
              (matchedRel?.sceneTimeline?.length ? matchedRel.sceneTimeline : null) ??
              (s1?.sceneTimeline ?? []);
            if (!activeScenes.length) return null;
            return (
              <View style={{ gap: 6 }}>
                <Text style={styles.boldText}>🎬 Mốc phân cảnh bài giảng ({activeScenes.length} phần):</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalRowContent}
                >
                  {activeScenes.map((sc: any) => (
                  <Pressable
                    key={sc.scene}
                    style={[
                      styles.smallBtn,
                      { flexShrink: 0 },
                      currentSec >= sc.startSec &&
                        currentSec < sc.endSec &&
                        styles.brandActiveBtn,
                    ]}
                    onPress={() => {
                      setSeekToSec(Number(sc.startSec));
                      setCurrentSec(Number(sc.startSec));
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={[
                        styles.smallBtnText,
                        currentSec >= sc.startSec &&
                          currentSec < sc.endSec &&
                          styles.whiteText,
                      ]}
                    >
                      {formatClock(sc.startSec)} · {sc.label}
                    </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            );
          })()}

          <Pressable
            style={styles.hintBox}
            onPress={() => setOnePageSheetModalOpenV51(true)}
          >
            <Text style={styles.boldText}>📄 Phiếu Tóm Tắt Công Thức & Sơ Đồ Giải Nhanh (1 Trang A4)</Text>
            <Text style={[styles.mutedText, { marginTop: 2 }]}>
              Chạm để mở toàn trang công thức trọng tâm, điều kiện áp dụng và chia sẻ / in nhanh A4.
            </Text>
            <View style={[styles.rowWrap, { marginTop: 8 }]}>
              <Pressable
                style={styles.primaryBtn}
                onPress={() => setOnePageSheetModalOpenV51(true)}
              >
                <Text style={styles.primaryBtnText}>📄 Mở Phiếu Tóm Tắt 1 Trang A4</Text>
              </Pressable>
              {s1?.onePageSheet?.available && s1?.onePageSheet?.pdfUrl ? (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() =>
                    void handleOpenPdf(s1.onePageSheet.pdfUrl, meta?.title ?? "Bài học")
                  }
                >
                  <Text style={styles.secondaryBtnText}>⬇ Tải bản PDF</Text>
                </Pressable>
              ) : null}
              {(s1?.onePageSheet?.keyFormulasTex?.length ?? 0) > 0 ? (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() => setFormulasExpanded((v) => !v)}
                >
                  <Text style={styles.secondaryBtnText}>
                    {formulasExpanded ? "Thu gọn nhanh" : "Xem nhanh tại chỗ"}
                  </Text>
                </Pressable>
              ) : null}
            </View>

            {formulasExpanded &&
              (s1?.onePageSheet?.keyFormulasTex ?? [])
                .flatMap((fTex: string) => {
                  const clean = String(fTex ?? "").trim();
                  if (!clean) return [];
                  const stripped = clean
                    .replace(/^\$\$([\s\S]+)\$\$$/, "$1")
                    .replace(/^\$([^$]+)\$$/, "$1")
                    .trim();
                  const parts = stripped
                    .split(/;\s*\\q?quad\s*/g)
                    .map((p) => p.trim())
                    .filter(Boolean);
                  return parts.length > 1 ? parts : [clean];
                })
                .map((subTex: string, idx: number) => (
                  <View key={idx} style={[styles.solutionBox, { marginTop: 8, maxWidth: "100%", overflow: "hidden" }]}>
                    {MathBlock(subTex.includes("$") ? subTex : `$$${subTex}$$`)}
                  </View>
                ))}
          </Pressable>

          <Pressable style={styles.primaryBtn} onPress={() => setActiveStep(2)}>
            <Text style={styles.primaryBtnText}>Sang Bước 2: Khảo Lý thuyết →</Text>
          </Pressable>
        </View>
      )}

      {/* STEP 2: KHẢO LÝ THUYẾT (ĐỊNH LÝ & ĐIỀU KIỆN CÔNG THỨC) */}
      {activeStep === 2 && (
        <View style={styles.card}>
          <Text style={styles.titleText}>⚡ Bước 2: Khảo Lý Thuyết & Điều Kiện Công Thức</Text>
          <Text style={styles.mutedText}>
            Kiểm tra nắm chắc định lý, điều kiện xác định và bẫy công thức trước khi giải bài tập ở Bước 3.
          </Text>
          {(s2?.cards ?? []).map((card: any, cIdx: number) => {
            const resItem = qcResult?.results?.find((r: any) => r.id === card.id);
            return (
              <View key={card.id} style={styles.subCard}>
                <Text style={styles.boldText}>Câu {cIdx + 1}:</Text>
                {MathBlock(card.promptTex)}
                <View style={{ gap: 6, marginTop: 6 }}>
                  {(card.options ?? []).map((opt: string, oIdx: number) => {
                    const selected = qcSelections[card.id] === oIdx;
                    return (
                      <Pressable
                        key={oIdx}
                        style={[styles.optionRow, selected && styles.optionRowSelected]}
                        onPress={() =>
                          setQcSelections((p) => ({ ...p, [card.id]: oIdx }))
                        }
                      >
                        <View style={styles.letterCircle}>
                          <Text style={styles.letterText}>
                            {String.fromCharCode(65 + oIdx)}
                          </Text>
                        </View>
                        <View style={{ flex: 1 }}>{MathBlock(opt)}</View>
                      </Pressable>
                    );
                  })}
                </View>
                {resItem ? (
                  <View style={resItem.correct ? styles.okBox : styles.errBox}>
                    <Text style={styles.boldText}>
                      {resItem.correct
                        ? "✓ Chính xác"
                        : `Đáp án đúng: ${String.fromCharCode(65 + resItem.correctIndex)}`}
                    </Text>
                    {resItem.tipTex ? MathBlock(resItem.tipTex) : null}
                  </View>
                ) : null}
              </View>
            );
          })}

          <View style={styles.rowWrap}>
            {(s2?.cards?.length ?? 0) > 0 && (
              <Pressable
                style={styles.primaryBtn}
                disabled={qcSubmitting}
                onPress={() => void handleSubmitQuickCheck()}
              >
                <Text style={styles.primaryBtnText}>
                  {qcSubmitting ? "Đang chấm…" : "Chấm chốt lý thuyết"}
                </Text>
              </Pressable>
            )}
            <Pressable style={styles.secondaryBtn} onPress={() => setActiveStep(3)}>
              <Text style={styles.secondaryBtnText}>Sang Bước 3: Luyện Bài tập →</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* STEP 3: KHAY BÀI TẬP 2 MỨC (MỨC 1: CƠ BẢN & MỨC 2: THỰC CHIẾN) */}
      {activeStep === 3 && (
        <View style={styles.card}>
          <View style={{ gap: 8 }}>
            <Text style={styles.titleText}>
              ✍️ Bài Tập {tier === "sbt" ? "Mức 2: Thực chiến" : "Mức 1: Cơ bản"}
            </Text>
            <View style={styles.rowWrap}>
              <Pressable
                style={[styles.smallBtn, { flex: 1, alignItems: "center" }, tier === "sgk" && styles.brandActiveBtn]}
                onPress={() => setTier("sgk")}
              >
                <Text style={[styles.smallBtnText, tier === "sgk" && styles.whiteText]}>📘 Mức 1: Cơ bản</Text>
              </Pressable>
              <Pressable
                style={[styles.smallBtn, { flex: 1, alignItems: "center" }, tier === "sbt" && styles.brandActiveBtn]}
                onPress={() => setTier("sbt")}
              >
                <Text style={[styles.smallBtnText, tier === "sbt" && styles.whiteText]}>🔥 Mức 2: Thực chiến</Text>
              </Pressable>
            </View>
            {s3?.tierProvenanceLabel ? (
              <Text style={styles.mutedText}>🎯 {s3.tierProvenanceLabel}</Text>
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.horizontalRowContent}
          >
            {exercises.map((item: any) => {
              const isCur =
                step3SubMode === "exercises" &&
                Number(activeEx?.questionId) === Number(item.questionId);
              return (
                <Pressable
                  key={item.questionId}
                  style={[styles.smallBtn, { flexShrink: 0 }, isCur && styles.brandActiveBtn]}
                  onPress={() => {
                    setStep3SubMode("exercises");
                    setActiveQuestionId(Number(item.questionId));
                  }}
                >
                  <Text
                    numberOfLines={1}
                    style={[styles.smallBtnText, isCur && styles.whiteText]}
                  >
                    {item.sgkBadge.split("·")[0].trim()}
                  </Text>
                </Pressable>
              );
            })}
            {(essayModeEnabled && (((v4Override ?? room?.v4)?.activeEssayTwins ?? []).length > 0)) ? (
              <Pressable
                style={[
                  styles.smallBtn,
                  { flexShrink: 0 },
                  step3SubMode === "essay3step" && styles.brandActiveBtn,
                ]}
                onPress={() => setStep3SubMode("essay3step")}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.smallBtnText,
                    step3SubMode === "essay3step" && styles.whiteText,
                  ]}
                >
                  ✍️ Tự luận 3 bước
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>

          {essayModeEnabled &&
            step3SubMode === "essay3step" &&
            ((v4Override ?? room?.v4)?.activeEssayTwins ?? []).map((tw: any) => (
              <MobileScaffoldedEssayCardV4
                key={tw.templateCode}
                initialTwin={tw}
                courseId={courseId}
                lessonId={Number(meta?.lessonId ?? activeLessonId ?? 0)}
                sessionToken={sessionToken}
                accessCode={accessCode}
                apiBaseUrl={apiBaseUrl}
                renderMath={renderMath}
              />
            ))}

          {step3SubMode === "exercises" && activeEx ? (
            <View style={styles.subCard}>
              <Text style={styles.breadcrumbText}>📘 {activeEx.sgkBadge}</Text>
              {renderQuestionInteractive(activeEx, exFeedbackMap[activeEx.questionId])}

              {twinMap[activeEx.questionId]?.twinExercise && (
                <View style={styles.twinCard}>
                  <Text style={styles.breadcrumbText}>
                    🔄 {twinMap[activeEx.questionId].matchBadge}
                  </Text>
                  {renderQuestionInteractive(
                    twinMap[activeEx.questionId].twinExercise,
                    twinFeedbackMap[activeEx.questionId],
                    {
                      isTwin: true,
                      baseQuestionId: Number(activeEx.questionId),
                    }
                  )}
                </View>
              )}
            </View>
          ) : null}

          {tier === "sbt" && Number(s3?.lockedAdvancedCount ?? 0) > 0 && (
            <View style={styles.warnBox}>
              <Text style={styles.bodyText}>
                Còn {s3.lockedAdvancedCount} câu hỏi thuộc quyền mở rộng Mức 2: Thực chiến của gói học hiện tại.
              </Text>
            </View>
          )}

          <Pressable style={styles.primaryBtn} onPress={() => setActiveStep(4)}>
            <Text style={styles.primaryBtnText}>Sang Bước 4: Tổng kết & Qua bài →</Text>
          </Pressable>
        </View>
      )}

      {/* STEP 4: TỔNG KẾT & QUA BÀI */}
      {activeStep === 4 && (
        <View style={styles.card}>
          <View style={effectiveLessonCompleted ? styles.okBox : styles.warnBox}>
            <Text style={styles.titleText}>
              {!hasLessons
                ? "Phòng học chưa có bài học nào"
                : !hasStudyContent
                  ? "Bài học đang cập nhật nội dung (0%)"
                  : effectiveLessonCompleted
                    ? `🎉 Đã đạt chuẩn qua bài (${effectiveMasteryPct}%)`
                    : `Độ vững hiện tại: ${effectiveMasteryPct}% (Chuẩn qua bài >= 70%)`}
            </Text>
            <Text style={styles.bodyText}>
              Video: {s1?.videoCompleted ? "Hoàn thành" : `${s1?.maxWatchedPct ?? 0}%`} · Chốt lý
              thuyết: {s2?.score ?? 0}/{s2?.total ?? 0} · Bài tập vững: {s3?.solvedCount ?? 0}/
              {s3?.totalCount ?? 0}
            </Text>
          </View>

          {s4?.nextLesson ? (
            <Pressable
              style={styles.primaryBtn}
              onPress={() => {
                setActiveLessonId(Number(s4.nextLesson.lessonId));
                setActiveStep(1);
              }}
            >
              <Text style={styles.primaryBtnText}>
                Qua bài tiếp theo: {s4.nextLesson.title} →
              </Text>
            </Pressable>
          ) : null}
        </View>
      )}

      {/* NGĂN ĐIỀU KHIỂN HAI GẠCH (=) & MỤC LỤC BÀI HỌC */}
      <Modal
        visible={syllabusModalOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setSyllabusModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxHeight: "88%" }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.breadcrumbText}>
                  {meta?.gradeLabel}
                  {meta?.chapterTitle ? ` · ${formatInlineTexForNativeText(String(meta.chapterTitle))}` : ""}
                  {meta?.sgkPages ? ` · SGK tr.${meta.sgkPages}` : ""}
                </Text>
                <Text style={styles.titleText} numberOfLines={2}>
                  {formatInlineTexForNativeText(String(meta?.displayTitle || meta?.title || "Điều khiển phòng học"))}
                </Text>
              </View>
              <Pressable
                style={styles.smallBtn}
                onPress={() => setSyllabusModalOpen(false)}
              >
                <Text style={styles.smallBtnText}>✕ Đóng</Text>
              </Pressable>
            </View>

            {/* Độ vững + Sổ tay công thức + Ngăn SGK/SBT */}
            <View style={styles.rowBetween}>
              <View style={effectiveLessonCompleted ? styles.masteryBadgeDone : styles.masteryBadge}>
                <Text style={[styles.masteryBadgeText, effectiveLessonCompleted && styles.whiteText]}>
                  {effectiveLessonCompleted
                    ? `✓ Đã qua bài (${effectiveMasteryPct}%)`
                    : `Độ vững: ${effectiveMasteryPct}% (Mục tiêu >= 70%)`}
                </Text>
              </View>
              <Pressable
                style={[styles.smallBtn, { backgroundColor: "#ECFDF5", borderColor: "#6EE7B7" }]}
                onPress={() => {
                  setSyllabusModalOpen(false);
                  setFormulaModalOpen(true);
                }}
              >
                <Text style={[styles.smallBtnText, { color: "#065F46" }]}>📐 Sổ tay Công thức</Text>
              </Pressable>
            </View>

            <View style={styles.rowWrap}>
              <Pressable
                style={[styles.smallBtn, { flex: 1, alignItems: "center" }, tier === "sgk" && styles.brandActiveBtn]}
                onPress={() => {
                  setTier("sgk");
                  setSyllabusModalOpen(false);
                }}
              >
                <Text style={[styles.smallBtnText, tier === "sgk" && styles.whiteText]}>📘 Mức 1: Cơ bản</Text>
              </Pressable>
              <Pressable
                style={[styles.smallBtn, { flex: 1, alignItems: "center" }, tier === "sbt" && styles.brandActiveBtn]}
                onPress={() => {
                  setTier("sbt");
                  setSyllabusModalOpen(false);
                }}
              >
                <Text style={[styles.smallBtnText, tier === "sbt" && styles.whiteText]}>🔥 Mức 2: Thực chiến</Text>
              </Pressable>
            </View>

            <Text style={[styles.mutedText, { fontWeight: "800", textTransform: "uppercase" }]}>
              Danh sách bài học ({(room.syllabus ?? []).filter((x: any) => x.lessonCompleted).length}/{(room.syllabus ?? []).length} bài đạt)
            </Text>
            <ScrollView style={{ maxHeight: 380 }}>
              {(room.syllabus ?? []).map((les: any) => (
                <Pressable
                  key={les.lessonId}
                  style={[
                    styles.optionRow,
                    Number(les.lessonId) === Number(meta?.lessonId) &&
                      styles.optionRowSelected,
                    { marginBottom: 8 },
                  ]}
                  onPress={() => {
                    setActiveLessonId(Number(les.lessonId));
                    setSyllabusModalOpen(false);
                  }}
                >
                  <View style={styles.letterCircle}>
                    <Text style={styles.letterText}>
                      {les.lessonCompleted ? "✓" : les.orderIndex}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.boldText}>{typeof les.title === 'string' ? formatInlineTexForNativeText(les.title) : les.title}</Text>
                    <Text style={styles.mutedText}>
                      {typeof les.chapterTitle === 'string' ? formatInlineTexForNativeText(les.chapterTitle) : les.chapterTitle} · Vững {les.masteryPct}%
                    </Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* PHIẾU TÓM TẮT CÔNG THỨC & SƠ ĐỒ GIẢI NHANH 1 TRANG A4 (TƯƠNG TÁC TOÀN TRANG) */}
      <Modal
        visible={onePageSheetModalOpenV51}
        animationType="slide"
        transparent
        onRequestClose={() => setOnePageSheetModalOpenV51(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { maxHeight: "90%" }]}>
            <View style={styles.rowBetween}>
              <View style={{ flex: 1 }}>
                <Text style={styles.breadcrumbText}>PHIẾU TÓM TẮT CÔNG THỨC 1 TRANG A4</Text>
                <Text style={styles.titleText} numberOfLines={2}>
                  {formatInlineTexForNativeText(String(meta?.displayTitle || meta?.title || "Tóm tắt công thức trọng tâm"))}
                </Text>
              </View>
              <Pressable style={styles.smallBtn} onPress={() => setOnePageSheetModalOpenV51(false)}>
                <Text style={styles.smallBtnText}>✕ Đóng</Text>
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 460 }}>
              <View style={{ gap: 10 }}>
                {meta?.summary ? (
                  <View style={styles.hintBox}>
                    <Text style={styles.boldText}>🎯 Trọng tâm bài học:</Text>
                    <Text style={styles.bodyText}>{String(meta.summary)}</Text>
                  </View>
                ) : null}

                {(s1?.onePageSheet?.keyFormulasTex ?? []).length > 0 ? (
                  (s1.onePageSheet.keyFormulasTex as string[]).map((fTex: string, idx: number) => (
                    <View key={idx} style={styles.solutionBox}>
                      <Text style={styles.breadcrumbText}>Công thức cốt lõi #{idx + 1}</Text>
                      {MathBlock(fTex.includes("$") ? fTex : `$$${fTex}$$`)}
                    </View>
                  ))
                ) : (
                  <View style={styles.solutionBox}>
                    <Text style={styles.boldText}>Hệ thống định lý & quy tắc giải nhanh:</Text>
                    {(s2?.cards ?? []).map((c: any, idx: number) => (
                      <View key={c.id ?? idx} style={{ marginTop: 6 }}>
                        {MathBlock(c.promptTex)}
                      </View>
                    ))}
                  </View>
                )}

                {Array.isArray(s1?.sceneTimeline) && s1.sceneTimeline.length > 0 ? (
                  <View style={styles.subCard}>
                    <Text style={styles.boldText}>🧭 Sơ đồ phân cảnh bài giảng:</Text>
                    {s1.sceneTimeline.map((sc: any) => (
                      <Text key={sc.scene} style={styles.bodyText}>
                        • {formatClock(sc.startSec)}: {sc.label}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </View>
            </ScrollView>

            <View style={styles.rowWrap}>
              <Pressable
                style={styles.primaryBtn}
                onPress={() => {
                  const shareBody = [
                    `Phiếu Tóm Tắt 1 Trang A4 — ${meta?.displayTitle || meta?.title || "Học Gì Học Đi"}`,
                    ...(s1?.onePageSheet?.keyFormulasTex ?? []),
                  ].join("\n• ");
                  void Share.share({ message: shareBody });
                }}
              >
                <Text style={styles.primaryBtnText}>📤 Chia sẻ / Lưu Phiếu A4</Text>
              </Pressable>
              {s1?.onePageSheet?.available && s1?.onePageSheet?.pdfUrl ? (
                <Pressable
                  style={styles.secondaryBtn}
                  onPress={() =>
                    void handleOpenPdf(s1.onePageSheet.pdfUrl, meta?.title ?? "Bài học")
                  }
                >
                  <Text style={styles.secondaryBtnText}>📄 Mở PDF gốc</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F8FAFC" },
  content: { padding: 14, gap: 14, paddingBottom: 36 },
  centerBox: { flex: 1, padding: 24, alignItems: "center", justifyContent: "center", gap: 12 },
  card: {
    backgroundColor: "#FFFFFF",
    borderRadius: 18,
    padding: 16,
    gap: 12,
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  subCard: {
    backgroundColor: "#FFFFFF",
    borderRadius: 14,
    padding: 13,
    gap: 10,
    borderWidth: 1,
    borderColor: "#CBD5E1",
  },
  twinCard: {
    marginTop: 10,
    backgroundColor: "#F0FDF4",
    borderRadius: 14,
    padding: 13,
    gap: 10,
    borderWidth: 1.5,
    borderColor: "#0B6B4F",
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  breadcrumbText: { color: "#0B6B4F", fontSize: 12.5, fontWeight: "700" },
  titleText: { color: "#0F172A", fontSize: 17, fontWeight: "800" },
  boldText: { color: "#0F172A", fontSize: 14, fontWeight: "700" },
  bodyText: { color: "#1E293B", fontSize: 14, lineHeight: 21 },
  mutedText: { color: "#64748B", fontSize: 12.5 },
  errText: { color: "#DC2626", fontSize: 14, fontWeight: "600" },
  whiteText: { color: "#FFFFFF" },
  whiteBoldText: { color: "#FFFFFF", fontSize: 15, fontWeight: "800" },
  masteryBadge: {
    backgroundColor: "#ECFDF5",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  masteryBadgeDone: {
    backgroundColor: "#059669",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  masteryBadgeText: { color: "#065F46", fontWeight: "800", fontSize: 12.5 },
  stepBarScroll: { flexGrow: 0, width: "100%" },
  stepBarContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingRight: 20,
  },
  horizontalRowContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingLeft: 2,
    paddingRight: 20,
  },
  stepChip: {
    flexShrink: 0,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  stepChipActive: { backgroundColor: "#0B6B4F", borderColor: "#0B6B4F" },
  stepChipText: { color: "#0F172A", fontWeight: "700", fontSize: 12.5 },
  videoBox: { width: "100%", aspectRatio: 16 / 9, backgroundColor: "#0F172A", borderRadius: 14, overflow: "hidden" },
  videoFallbackBox: {
    width: "100%",
    aspectRatio: 16 / 9,
    backgroundColor: "#0F172A",
    borderRadius: 14,
    padding: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  optionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: "#E2E8F0",
    backgroundColor: "#FFFFFF",
  },
  optionRowSelected: { borderColor: "#0B6B4F", backgroundColor: "#ECFDF5" },
  letterCircle: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: "#F1F5F9",
    alignItems: "center",
    justifyContent: "center",
  },
  letterText: { fontWeight: "800", fontSize: 12.5, color: "#0F172A" },
  tfCard: {
    padding: 11,
    borderRadius: 12,
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
  },
  shortInput: {
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    fontWeight: "700",
    color: "#0F172A",
    backgroundColor: "#FFFFFF",
  },
  primaryBtn: {
    backgroundColor: "#0B6B4F",
    paddingHorizontal: 15,
    paddingVertical: 10,
    borderRadius: 11,
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 13.5 },
  secondaryBtn: {
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 11,
  },
  secondaryBtnText: { color: "#0F172A", fontWeight: "700", fontSize: 13 },
  smallBtn: {
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  smallBtnText: { color: "#0F172A", fontWeight: "700", fontSize: 12.5 },
  brandActiveBtn: { backgroundColor: "#0B6B4F", borderColor: "#0B6B4F" },
  trueActiveBtn: { backgroundColor: "#059669", borderColor: "#059669" },
  falseActiveBtn: { backgroundColor: "#DC2626", borderColor: "#DC2626" },
  hintBox: {
    backgroundColor: "#EFF6FF",
    borderColor: "#BFDBFE",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  okBox: {
    backgroundColor: "#ECFDF5",
    borderColor: "#6EE7B7",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  warnBox: {
    backgroundColor: "#FFFBEB",
    borderColor: "#FCD34D",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  errBox: {
    backgroundColor: "#FEF2F2",
    borderColor: "#FCA5A5",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 4,
  },
  solutionBox: {
    backgroundColor: "#F8FAFC",
    borderColor: "#E2E8F0",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15,23,42,0.45)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    backgroundColor: "#FFFFFF",
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 18,
    gap: 12,
  },
});

export default LessonStudyPlayerMobile;

import { MobileCourseDiagnosticModalV5 } from "./MobileCourseDiagnosticV5";
// Hệ thống Giao diện V4.0 Đa nền tảng (100% Đồng nhất Android & iOS) cho hoc-toan-mobile:
// 1) Thanh Focus Mode 48px + Công tắc 3 Chuyên đề học tập + 1 nút "Việc tiếp theo"
// 2) Ngăn kéo Sổ tay Công thức 48 trang (12 Chủ đề chuẩn KNTT, 0 cf)
// 3) Khung Tự luận 3 Chốt Bước trên giấy nháp (0đ API) + Sinh câu Song sinh Đổi số 1–1 theo Seed
// 4) Nút "⚑ Báo đề/đáp án sai" gắn trên mọi thẻ câu hỏi (bọc KeyboardSafeModalSheet đẩy trên bàn phím Android/iOS)
// 5) Kệ Khám phá Vùng 2 trong Sảnh "Trên lớp" (hiện cho cả học sinh mới 0 khóa & học sinh đã mua >= 1 khóa, tuân thủ Store-Safe 3.1.1)

import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { CasioHeaderButton } from "./CasioBottomSheet";
import { formatInlineTexForNativeText } from "./MobileInlineMathTitle";
import { ACCENT, KeyboardSafeModalSheet } from "./ui";

const DEFAULT_BASE_URL =
  (typeof process !== "undefined" && (process as any).env?.EXPO_PUBLIC_API_URL) ||
  "https://hocgihocdi.online";

import { buildStudentCreds } from "../lib/api";

export async function callMobileV4Rpc(
  action: string,
  args: Record<string, any>,
  baseUrl = DEFAULT_BASE_URL,
): Promise<any> {
  const cleanBase = String(baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const actionCallId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const normalizedCreds = buildStudentCreds({
    sessionToken: args?.sessionToken,
    accessCode: args?.accessCode,
  });
  const finalArgs: Record<string, any> = {
    ...args,
    ...(normalizedCreds.sessionToken ? { sessionToken: normalizedCreds.sessionToken } : {}),
    ...(normalizedCreds.accessCode ? { accessCode: normalizedCreds.accessCode } : {}),
  };
  if (!normalizedCreds.sessionToken) delete finalArgs.sessionToken;
  if (!normalizedCreds.accessCode) delete finalArgs.accessCode;

  const res = await fetch(`${cleanBase}/actions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-request-id": actionCallId,
      "x-requested-with": "XMLHttpRequest",
      "x-hghd-client": "mobile",
    },
    body: JSON.stringify({ action, args: finalArgs, actionCallId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) {
    throw new Error(json?.error?.message || json?.error || `Lỗi kết nối ${action} (${res.status})`);
  }
  return json?.data !== undefined ? json.data : json;
}

// ============================================================================
// 1. THANH ĐỈNH FOCUS MODE 48PX TRÊN ANDROID & IOS
// ============================================================================
export function MobileFocusModeTopBarV4({
  lessonTitle,
  activeStep,
  nextActionLabel,
  onTriggerNextAction,
  onOpenSyllabus,
  onOpenFormulaModal,
  onBack,
  v4Data,
  courseId,
  sessionToken,
  accessCode,
  apiBaseUrl,
  onChuyenDeToggled,
}: {
  lessonTitle: string;
  activeStep: 1 | 2 | 3 | 4;
  nextActionLabel: string;
  onTriggerNextAction: () => void;
  onOpenSyllabus: () => void;
  onOpenFormulaModal: () => void;
  onBack?: () => void;
  v4Data?: any;
  courseId: number;
  sessionToken?: string;
  accessCode?: string;
  apiBaseUrl?: string;
  onChuyenDeToggled?: (nextPayload: any) => void;
}) {
  const [toggling, setToggling] = useState(false);

  const handleToggleCd = async (val: boolean) => {
    if (toggling) return;
    setToggling(true);
    try {
      const next = await callMobileV4Rpc(
        "toggleCourseChuyenDeV4",
        {
          courseId,
          includeChuyenDe: val,
          sessionToken,
          accessCode,
        },
        apiBaseUrl,
      );
      onChuyenDeToggled?.(next);
    } catch {
      // ignore transient network failure
    } finally {
      setToggling(false);
    }
  };

  void toggling;
  void handleToggleCd;
  void nextActionLabel;
  void onTriggerNextAction;
  void onOpenFormulaModal;
  return (
    <View style={styles.focusBar}>
      <View style={styles.focusLeft}>
        {onBack ? (
          <Pressable style={styles.focusGhostBtn} onPress={onBack}>
            <Text style={styles.focusGhostText}>← Sảnh</Text>
          </Pressable>
        ) : null}
        <Pressable style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6 }} onPress={onOpenSyllabus}>
          <View style={{ backgroundColor: "rgba(16,185,129,0.22)", paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999 }}>
            <Text style={{ color: "#a7f3d0", fontSize: 11, fontWeight: "800" }}>B{activeStep}/4</Text>
          </View>
          <Text style={[styles.focusTitle, { flex: 1 }]} numberOfLines={1}>
            {formatInlineTexForNativeText(lessonTitle || "Phòng học Focus Mode")}
          </Text>
        </Pressable>
      </View>

      <View style={styles.focusRight}>
        <CasioHeaderButton compact />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mở menu điều khiển và mục lục bài học"
          style={[styles.focusGhostBtn, { width: 38, height: 34, paddingHorizontal: 0, alignItems: "center", justifyContent: "center", gap: 5 }]}
          onPress={onOpenSyllabus}
        >
          <View style={{ width: 16, height: 2, borderRadius: 2, backgroundColor: "#ffffff" }} />
          <View style={{ width: 16, height: 2, borderRadius: 2, backgroundColor: "#ffffff" }} />
        </Pressable>
      </View>
    </View>
  );
}

// ============================================================================
// 2. NGĂN KÉO SỔ TAY CÔNG THỨC 48 TRANG TRÊN ANDROID & IOS
// ============================================================================
export function MobileFormulaHandbookModalV4({
  visible,
  onClose,
  contextualCards = [],
  allCards = [],
  renderMath,
}: {
  visible: boolean;
  onClose: () => void;
  contextualCards?: any[];
  allCards?: any[];
  renderMath?: (tex: string) => React.ReactNode;
}) {
  const [mode, setMode] = useState<"context" | "all">("context");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (visible && contextualCards.length === 0 && allCards.length > 0) {
      setMode("all");
    }
  }, [visible, contextualCards.length, allCards.length]);

  const baseList = mode === "context" && contextualCards.length > 0 ? contextualCards : allCards;
  const kw = search.trim().toLowerCase();
  const filtered = kw
    ? baseList.filter(
        (c) =>
          String(c.title ?? "").toLowerCase().includes(kw) ||
          String(c.subtitle ?? "").toLowerCase().includes(kw) ||
          JSON.stringify(c.formulasTex ?? []).toLowerCase().includes(kw),
      )
    : baseList;

  const MathBlock = (tex: string) =>
    renderMath ? renderMath(`$${tex}$`) : <Text style={styles.formulaMathFallback}>{formatInlineTexForNativeText(tex)}</Text>;

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardSafeModalSheet onClose={onClose} sheetStyle={{ maxHeight: "90%" }}>
        <View style={styles.rowBetween}>
          <View style={{ flex: 1 }}>
            <Text style={styles.sheetHeading}>📐 Sổ tay Công thức 2027 (Chuẩn KNTT)</Text>
            <Text style={styles.sheetSub}>Tra nhanh đúng bài đang học · 0 dùng cột cf cũ</Text>
          </View>
          <Pressable style={styles.closeBtn} onPress={onClose}>
            <Text style={styles.closeBtnText}>Đóng</Text>
          </Pressable>
        </View>

        <View style={{ flexDirection: "row", gap: 8 }}>
          <Pressable
            style={[styles.tabPill, mode === "context" && styles.tabPillActive]}
            onPress={() => setMode("context")}
          >
            <Text style={[styles.tabPillText, mode === "context" && styles.tabPillTextActive]}>
              🎯 Bài đang học ({contextualCards.length || allCards.slice(0, 2).length})
            </Text>
          </Pressable>
          <Pressable
            style={[styles.tabPill, mode === "all" && styles.tabPillActive]}
            onPress={() => setMode("all")}
          >
            <Text style={[styles.tabPillText, mode === "all" && styles.tabPillTextActive]}>
              📚 Đủ 12 Chủ đề ({allCards.length})
            </Text>
          </Pressable>
        </View>

        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm công thức: tiệm cận, tứ phân vị, Bayes, Dijkstra..."
          placeholderTextColor="#94a3b8"
          style={styles.input}
        />

        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
          {filtered.map((card) => (
            <View key={card.topicCode} style={styles.formulaCard}>
              <Text style={styles.formulaScopeBadge}>{card.gradeScope}</Text>
              <Text style={styles.formulaCardTitle}>{card.title}</Text>
              {card.subtitle ? <Text style={styles.sheetSub}>{card.subtitle}</Text> : null}

              {(card.formulasTex ?? []).map((f: any, i: number) => (
                <View key={i} style={styles.formulaBox}>
                  <Text style={styles.formulaLabel}>{f.label}</Text>
                  {MathBlock(String(f.tex ?? ""))}
                  {f.note ? <Text style={styles.formulaNote}>💡 {f.note}</Text> : null}
                </View>
              ))}

              {card.casioTipTex ? (
                <View style={styles.casioBox}>
                  <Text style={styles.casioText}>🧮 Casio: {formatInlineTexForNativeText(String(card.casioTipTex))}</Text>
                </View>
              ) : null}
              {card.fastTrickNote ? (
                <View style={styles.trickBox}>
                  <Text style={styles.trickText}>⚡ Tránh mất 0,25đ: {formatInlineTexForNativeText(String(card.fastTrickNote))}</Text>
                </View>
              ) : null}
            </View>
          ))}
        </ScrollView>
      </KeyboardSafeModalSheet>
    </Modal>
  );
}

// ============================================================================
// 3. KHUNG TỰ LUẬN 3 CHỐT BƯỚC 0Đ API + ĐỔI SỐ 1–1 TRÊN ANDROID & IOS
// ============================================================================
export function MobileScaffoldedEssayCardV4({
  initialTwin,
  courseId,
  lessonId,
  sessionToken,
  accessCode,
  apiBaseUrl,
  renderMath,
}: {
  initialTwin: any;
  courseId: number;
  lessonId: number;
  sessionToken?: string;
  accessCode?: string;
  apiBaseUrl?: string;
  renderMath?: (tex: string) => React.ReactNode;
}) {
  const [twin, setTwin] = useState<any>(initialTwin);
  const [inputs, setInputs] = useState<Record<number, string>>({ 1: "", 2: "", 3: "" });
  const [passed, setPassed] = useState<Record<number, boolean>>({ 1: false, 2: false, 3: false });
  const [hints, setHints] = useState<Record<number, string | null>>({ 1: null, 2: null, 3: null });
  const [feedback, setFeedback] = useState<Record<number, string>>({});
  const [busyStep, setBusyStep] = useState<number | null>(null);
  const [swapping, setSwapping] = useState(false);

  useEffect(() => {
    setTwin(initialTwin);
    setInputs({ 1: "", 2: "", 3: "" });
    setPassed({ 1: false, 2: false, 3: false });
    setHints({ 1: null, 2: null, 3: null });
    setFeedback({});
  }, [initialTwin?.templateCode]);

  if (!twin) return null;

  const allCompleted = passed[1] && passed[2] && passed[3];
  const MathBlock = (tex: string) =>
    renderMath ? renderMath(tex) : <Text style={styles.bodyText}>{formatInlineTexForNativeText(tex)}</Text>;

  const handleCheckStep = async (stepIndex: 1 | 2 | 3) => {
    setBusyStep(stepIndex);
    try {
      const res = await callMobileV4Rpc(
        "submitEssayScaffoldStepV4",
        {
          courseId,
          lessonId,
          templateCode: twin.templateCode,
          seed: twin.seed,
          stepIndex,
          studentInput: inputs[stepIndex] ?? "",
          sessionToken,
          accessCode,
        },
        apiBaseUrl,
      );
      setPassed((p) => ({ ...p, [stepIndex]: Boolean(res.passed) }));
      setFeedback((p) => ({ ...p, [stepIndex]: String(res.feedbackText ?? "") }));
      setHints((p) => ({ ...p, [stepIndex]: res.stepHintTex ?? null }));
    } catch (err: any) {
      setFeedback((p) => ({ ...p, [stepIndex]: err?.message || "Không chấm được bước này." }));
    } finally {
      setBusyStep(null);
    }
  };

  const handleNewTwin = async () => {
    setSwapping(true);
    try {
      const next = await callMobileV4Rpc(
        "getDynamicEssayTwinV4",
        {
          templateCode: twin.templateCode,
          seed: Number(twin.seed || 1) + 1,
        },
        apiBaseUrl,
      );
      setTwin(next);
      setInputs({ 1: "", 2: "", 3: "" });
      setPassed({ 1: false, 2: false, 3: false });
      setHints({ 1: null, 2: null, 3: null });
      setFeedback({});
    } finally {
      setSwapping(false);
    }
  };

  return (
    <View style={styles.essayCard}>
      <View style={styles.rowBetween}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.essayKicker}>✍️ Tự luận Chốt 3 Bước Trên Nháp · Đề #{twin.seed}</Text>
          <Text style={styles.formulaCardTitle}>{twin.title}</Text>
        </View>
        <Pressable style={styles.swapTwinBtn} disabled={swapping} onPress={() => void handleNewTwin()}>
          <Text style={styles.swapTwinText}>{swapping ? "Đang sinh..." : "🔄 Đổi số 1–1"}</Text>
        </Pressable>
      </View>

      <View style={styles.promptBox}>{MathBlock(String(twin.promptTex ?? ""))}</View>

      {(twin.steps ?? []).map((st: any) => {
        const idx = st.stepIndex as 1 | 2 | 3;
        const isDone = Boolean(passed[idx]);
        const isLocked = idx > 1 && !passed[idx - 1];
        return (
          <View
            key={idx}
            style={[
              styles.stepBox,
              isDone && { borderColor: "#10b981", backgroundColor: "#ecfdf5" },
              isLocked && { opacity: 0.6 },
            ]}
          >
            <View style={{ gap: 2 }}>
              {String(st.promptLabel ?? "").includes("$") && renderMath ? (
                MathBlock(`${isDone ? "✅ " : "⬜ "}${String(st.promptLabel ?? "")}`)
              ) : (
                <Text style={styles.stepTitle}>
                  {isDone ? "✅ " : "⬜ "}
                  {formatInlineTexForNativeText(String(st.promptLabel ?? ""))}
                </Text>
              )}
            </View>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <TextInput
                editable={!isLocked && !isDone}
                value={inputs[idx] ?? ""}
                onChangeText={(txt) => setInputs((p) => ({ ...p, [idx]: txt }))}
                placeholder={st.placeholder}
                placeholderTextColor="#94a3b8"
                keyboardType={Platform.OS === "ios" ? "numbers-and-punctuation" : "decimal-pad"}
                style={[styles.input, { flex: 1 }]}
              />
              {!isDone ? (
                <Pressable
                  style={[styles.primaryBtn, (isLocked || busyStep === idx) && { opacity: 0.6 }]}
                  disabled={isLocked || busyStep === idx}
                  onPress={() => void handleCheckStep(idx)}
                >
                  <Text style={styles.primaryBtnText}>
                    {busyStep === idx ? "..." : `Chốt B${idx}`}
                  </Text>
                </Pressable>
              ) : null}
            </View>
            {feedback[idx] ? (
              <Text style={{ fontSize: 12.5, fontWeight: "700", color: isDone ? "#047857" : "#b45309" }}>
                {feedback[idx]}
              </Text>
            ) : null}
            {!isDone && hints[idx] ? (
              <View style={styles.trickBox}>
                <Text style={styles.trickText}>💡 Gợi ý riêng Bước {idx}:</Text>
                {MathBlock(String(hints[idx] ?? ""))}
              </View>
            ) : null}
          </View>
        );
      })}

      {allCompleted ? (
        <View style={styles.modelSolutionBox}>
          <Text style={styles.modelSolutionTitle}>
            🏆 Hoàn tất 3 bước! Bài trình bày mẫu 10/10đ &amp; Lưu ý tránh trừ 0,25đ:
          </Text>
          {MathBlock(String(twin.fullModelSolutionTex ?? ""))}
          {(twin.deductionWarnings ?? []).map((w: string, i: number) => (
            <Text key={i} style={styles.warningItem}>
              ⚠️ {formatInlineTexForNativeText(String(w))}
            </Text>
          ))}
        </View>
      ) : null}
    </View>
  );
}

// ============================================================================
// 4. NÚT "⚑ BÁO ĐỀ/ĐÁP ÁN SAI" TRÊN MỌI THẺ CÂU HỎI ANDROID & IOS
// ============================================================================
export function MobileQuestionReportButtonV4({
  courseId,
  lessonId,
  questionId,
  questionCode,
  promptSnapshotTex,
  sessionToken,
  accessCode,
  apiBaseUrl,
}: {
  courseId: number;
  lessonId: number;
  questionId?: number;
  questionCode?: string;
  promptSnapshotTex?: string;
  sessionToken?: string;
  accessCode?: string;
  apiBaseUrl?: string;
}) {
  const [open, setOpen] = useState(false);
  const [reasonCode, setReasonCode] = useState("wrong_answer");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);
  const [doneMsg, setDoneMsg] = useState("");

  const reasons = [
    { key: "wrong_answer", label: "Sai đáp án chấm" },
    { key: "typo_tex", label: "Lỗi công thức / thiếu đề" },
    { key: "legacy_cf", label: "Dính cột cf sách cũ" },
    { key: "unclear_solution", label: "Lời giải cần rõ hơn" },
  ];

  const handleSend = async () => {
    setSending(true);
    try {
      const res = await callMobileV4Rpc(
        "reportQuestionErrorV4",
        {
          courseId,
          lessonId,
          questionId: Number(questionId ?? 0),
          questionCode: questionCode ?? "",
          reasonCode,
          note,
          promptSnapshotTex,
          sessionToken,
          accessCode,
        },
        apiBaseUrl,
      );
      setDoneMsg(res?.message || "Đã gửi báo lỗi về Hộp thư Thầy Đông!");
      setTimeout(() => {
        setOpen(false);
        setDoneMsg("");
        setNote("");
      }, 1300);
    } catch (err: any) {
      setDoneMsg(err?.message || "Không gửi được báo lỗi.");
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <Pressable style={styles.reportPill} onPress={() => setOpen(true)}>
        <Text style={styles.reportPillText}>⚑ Báo sai</Text>
      </Pressable>

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <KeyboardSafeModalSheet onClose={() => setOpen(false)}>
          <Text style={styles.sheetHeading}>⚑ Báo lỗi Đề / Đáp án câu này</Text>
          <Text style={styles.sheetSub}>
            Báo cáo đẩy thẳng về Hộp thư Admin để Thầy kiểm tra và sửa ngay.
          </Text>

          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {reasons.map((r) => (
              <Pressable
                key={r.key}
                style={[styles.tabPill, reasonCode === r.key && styles.tabPillActive]}
                onPress={() => setReasonCode(r.key)}
              >
                <Text style={[styles.tabPillText, reasonCode === r.key && styles.tabPillTextActive]}>
                  {r.label}
                </Text>
              </Pressable>
            ))}
          </View>

          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Ghi chú thêm (VD: đáp án đúng phải là 41/100)..."
            placeholderTextColor="#94a3b8"
            style={styles.input}
          />

          {doneMsg ? (
            <Text style={{ fontSize: 13.5, fontWeight: "700", color: "#059669" }}>{doneMsg}</Text>
          ) : (
            <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
              <Pressable style={styles.closeBtn} onPress={() => setOpen(false)}>
                <Text style={styles.closeBtnText}>Hủy</Text>
              </Pressable>
              <Pressable style={styles.primaryBtn} disabled={sending} onPress={() => void handleSend()}>
                <Text style={styles.primaryBtnText}>{sending ? "Đang gửi..." : "Gửi báo lỗi"}</Text>
              </Pressable>
            </View>
          )}
        </KeyboardSafeModalSheet>
      </Modal>
    </>
  );
}

// ============================================================================
// 5. VÙNG 2 SẢNH "TRÊN LỚP" TRÊN ANDROID & IOS (KHÁM PHÁ LỘ TRÌNH & HỌC THỬ BÀI 1)
// ============================================================================
export function MobileDiscoverCoursesZone2V4({
  sessionToken,
  studentGrade,
  enrolledCourseIds,
  fallbackEnrolledCourses = [],
  onOpenCourseStudy,
  onOpenTrialLesson1,
  onBackupOrderClaimed,
}: {
  sessionToken?: string | null;
  studentGrade?: string | null;
  enrolledCourseIds: number[];
  fallbackEnrolledCourses?: Array<{ id: number; title: string; grade?: string }>;
  onOpenCourseStudy?: (courseId: number) => void;
  onOpenTrialLesson1: (courseId: number) => void;
  onBackupOrderClaimed?: () => void;
}) {
  const [lobby, setLobby] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [backupCode, setBackupCode] = useState("");
  const [claiming, setClaiming] = useState(false);
  const [claimMsg, setClaimMsg] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [diagTarget, setDiagTarget] = useState<{ courseId: number; title: string; mode: "full" | "mini6"; isZone2Trial?: boolean } | null>(null);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    callMobileV4Rpc("getClassroomLobbyV4", {
      sessionToken: sessionToken ?? undefined,
      studentGrade: studentGrade ?? undefined,
      enrolledCourseIds,
    })
      .then((res) => {
        if (alive) setLobby(res);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [sessionToken, studentGrade ?? "", enrolledCourseIds.join(","), refreshTick]);

  const handleClaimOrder = async () => {
    if (!backupCode.trim() || !sessionToken || claiming) return;
    setClaiming(true);
    setClaimMsg(null);
    try {
      const res = await callMobileV4Rpc("claimPaidOrderByBackupCodeV4", {
        orderCode: backupCode.trim(),
        sessionToken,
      });
      setClaimMsg(`✓ Đã mở khóa "${res.courseTitle}" thành công!`);
      setBackupCode("");
      onBackupOrderClaimed?.();
    } catch (err: any) {
      setClaimMsg(err?.message || "Mã đơn chưa khớp.");
    } finally {
      setClaiming(false);
    }
  };

  if (loading && !lobby) {
    return (
      <View style={{ paddingVertical: 12, alignItems: "center" }}>
        <ActivityIndicator color={ACCENT} size="small" />
      </View>
    );
  }

  const rawZone1: any[] = Array.isArray(lobby?.zone1ActiveCourses) ? lobby.zone1ActiveCourses : [];
  const seenZ1 = new Set<number>(rawZone1.map((c: any) => Number(c.courseId)));
  const mergedZone1 = [
    ...rawZone1,
    ...fallbackEnrolledCourses
      .filter((fc) => Number(fc.id) > 0 && !seenZ1.has(Number(fc.id)))
      .map((fc) => ({
        courseId: Number(fc.id),
        title: fc.title,
        grade: fc.grade || (studentGrade ? `Lớp ${studentGrade}` : "Đã kích hoạt"),
        weeklyScheduleLabel: "Phòng học Focus Mode",
      })),
  ];
  const zone1 = mergedZone1;
  const zone2 = lobby?.zone2DiscoverCourses ?? [];
  if (zone1.length === 0 && zone2.length === 0) return null;

  return (
    <View style={{ gap: 12, marginTop: 4 }}>
      {zone1.length > 0 ? (
        <View style={{ gap: 10 }}>
          <View style={{ gap: 2 }}>
            <Text style={styles.zone2Heading}>
              🎯 Phòng học đã mở của em ({zone1.length} khóa)
            </Text>
            <Text style={styles.sheetSub}>
              Bấm vào khóa để mở thẳng Video bài giảng trong Phòng Focus Mode.
            </Text>
          </View>
          {zone1.map((c: any) => (
            <View
              key={`z1-${c.courseId}`}
              style={[styles.discoverCard, { borderColor: "#86EFAC", backgroundColor: "#F0FDF4" }]}
            >
              <View style={styles.rowBetween}>
                <Text style={styles.formulaScopeBadge}>{c.grade} · Đã mở</Text>
                <Text style={{ fontSize: 11.5, fontWeight: "700", color: ACCENT }}>
                  {c.weeklyScheduleLabel}
                </Text>
              </View>
              <Text style={styles.formulaCardTitle}>
                {formatInlineTexForNativeText(String(c.title ?? ""))}
              </Text>
              {c.tier2IntegratedLabel ? (
                <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#0F766E" }}>
                  ✨ {c.tier2IntegratedLabel}
                </Text>
              ) : null}
              {c.v5AdaptiveSummary?.hasDiagnostic ? (
                <View style={{ backgroundColor: "#DCFCE7", borderRadius: 9, padding: 8, gap: 2 }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: "#065F46" }}>
                    📈 Đầu khóa: {c.v5AdaptiveSummary.baselineScore10}đ ➔ Hiện tại: {c.v5AdaptiveSummary.currentProjectedScore10}đ (
                    {c.v5AdaptiveSummary.deltaScore10 >= 0 ? `+${c.v5AdaptiveSummary.deltaScore10}` : c.v5AdaptiveSummary.deltaScore10}đ)
                  </Text>
                  <Text style={{ fontSize: 11.5, color: "#166534", fontWeight: "700" }}>
                    🔴 {c.v5AdaptiveSummary.redCount} Đỏ · 🟡 {c.v5AdaptiveSummary.amberCount} Vàng · 🟢 {c.v5AdaptiveSummary.greenCount} Xanh
                  </Text>
                </View>
              ) : c.productKind !== "tripwire_pack" ? (
                <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#92400E" }}>
                  🎯 Chưa làm Bài Test Chẩn Đoán Đầu Khóa — bấm Test để hệ thống xếp lộ trình tăng điểm
                </Text>
              ) : null}
              <View style={{ flexDirection: "row", gap: 8, marginTop: 2 }}>
                <Pressable
                  style={[styles.primaryBtn, { flex: 1, alignItems: "center" }]}
                  onPress={() =>
                    onOpenCourseStudy
                      ? onOpenCourseStudy(Number(c.courseId))
                      : onOpenTrialLesson1(Number(c.courseId))
                  }
                >
                  <Text style={styles.primaryBtnText}>▶ Vào Phòng học Focus Mode →</Text>
                </Pressable>
                {c.productKind !== "tripwire_pack" ? (
                  <Pressable
                    style={[styles.closeBtn, { justifyContent: "center" }]}
                    onPress={() =>
                      setDiagTarget({
                        courseId: Number(c.courseId),
                        title: String(c.title ?? ""),
                        mode: "full",
                      })
                    }
                  >
                    <Text style={styles.closeBtnText}>
                      🎯 {c.v5AdaptiveSummary?.hasDiagnostic ? "Test lại" : "Test Đầu Khóa"}
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {zone2.length > 0 ? (
        <View style={{ gap: 2 }}>
          <Text style={styles.zone2Heading}>
            {lobby?.personalizedAudienceLabel
              ? `🎯 Lộ trình ${lobby.personalizedAudienceLabel} của em — Học thử Bài 1`
              : `🌟 Khám phá Lộ trình & Học thử miễn phí Bài 1 (${zone2.length} khóa)`}
          </Text>
          <Text style={styles.sheetSub}>
            Bấm Học thử Bài 1 để xem ngay Video bài giảng trên App. Khóa đã đăng ký theo Email tài khoản sẽ tự động mở khóa tại đây.
          </Text>
        </View>
      ) : null}

      {zone2.map((c: any) => (
        <View key={c.courseId} style={styles.discoverCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.formulaScopeBadge}>{c.grade}</Text>
            <Text style={{ fontSize: 11.5, fontWeight: "700", color: ACCENT }}>
              {c.weeklyScheduleLabel}
            </Text>
          </View>

          <Text style={styles.formulaCardTitle}>
            {formatInlineTexForNativeText(String(c.title ?? ""))}
          </Text>

          <View style={{ gap: 3 }}>
            {(c.summaryFourLines ?? []).map((ln: string, i: number) => (
              <Text key={i} style={styles.bulletLine}>
                • {ln}
              </Text>
            ))}
          </View>

          {c.tier2IntegratedLabel ? (
            <Text style={{ fontSize: 11.5, fontWeight: "700", color: "#0F766E" }}>
              ✨ {c.tier2IntegratedLabel}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", gap: 8, marginTop: 4, flexWrap: "wrap" }}>
            <Pressable
              style={[styles.primaryBtn, { flex: 1, alignItems: "center" }]}
              onPress={() => onOpenTrialLesson1(Number(c.courseId))}
            >
              <Text style={styles.primaryBtnText}>▶ Học thử Bài 1</Text>
            </Pressable>
            {c.productKind !== "tripwire_pack" ? (
              <Pressable
                style={[styles.closeBtn, { alignItems: "center", justifyContent: "center" }]}
                onPress={() =>
                  setDiagTarget({
                    courseId: Number(c.courseId),
                    title: String(c.title ?? ""),
                    mode: "mini6",
                    isZone2Trial: true,
                  })
                }
              >
                <Text style={styles.closeBtnText}>🎯 Mini-Test 6 câu</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ))}

      {sessionToken ? (
        <View style={styles.backupBox}>
          <Text style={{ fontSize: 13, fontWeight: "700", color: "#1e293b" }}>
            🔑 Đồng bộ khóa học bằng Mã đơn dự phòng (khi phụ huynh đăng ký nhầm Email khác):
          </Text>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <TextInput
              value={backupCode}
              onChangeText={(t) => setBackupCode(t.toUpperCase())}
              placeholder="Nhập mã đơn (VD: HGHD8899)"
              placeholderTextColor="#94a3b8"
              autoCapitalize="characters"
              style={[styles.input, { flex: 1 }]}
            />
            <Pressable
              style={[styles.closeBtn, (!backupCode.trim() || claiming) && { opacity: 0.5 }]}
              disabled={!backupCode.trim() || claiming}
              onPress={() => void handleClaimOrder()}
            >
              <Text style={styles.closeBtnText}>{claiming ? "..." : "Đồng bộ"}</Text>
            </Pressable>
          </View>
          {claimMsg ? (
            <Text
              style={{
                fontSize: 12.5,
                fontWeight: "700",
                color: claimMsg.startsWith("✓") ? "#059669" : "#dc2626",
              }}
            >
              {claimMsg}
            </Text>
          ) : null}
        </View>
      ) : null}
      {diagTarget ? (
        <MobileCourseDiagnosticModalV5
          visible={Boolean(diagTarget)}
          courseId={diagTarget.courseId}
          courseTitle={diagTarget.title}
          mode={diagTarget.mode}
          sessionToken={sessionToken}
          onClose={() => setDiagTarget(null)}
          onCompletedAndSelectTopic={() => {
            setRefreshTick((n) => n + 1);
            if (diagTarget.isZone2Trial) {
              onOpenTrialLesson1(diagTarget.courseId);
            } else if (onOpenCourseStudy) {
              onOpenCourseStudy(diagTarget.courseId);
            } else {
              onOpenTrialLesson1(diagTarget.courseId);
            }
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  focusBar: {
    minHeight: 48,
    backgroundColor: "#0F241D",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  focusLeft: { flex: 1, flexDirection: "row", alignItems: "center", gap: 7 },
  focusRight: { flexDirection: "row", alignItems: "center", gap: 6 },
  focusGhostBtn: {
    backgroundColor: "rgba(255,255,255,0.14)",
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  focusGhostText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
  focusTitle: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "800" },
  focusSub: { color: "#A7F3D0", fontSize: 11 },
  formulaBtn: {
    backgroundColor: "#ECFDF5",
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  formulaBtnText: { color: "#065F46", fontSize: 12, fontWeight: "800" },
  nextActionBanner: {
    backgroundColor: ACCENT,
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  nextActionText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  chuyenDeBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: 11,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  chuyenDeTitle: { fontSize: 13, fontWeight: "800", color: "#065F46" },
  chuyenDeSub: { fontSize: 12, color: "#334155", lineHeight: 17 },
  lateBanner: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FCD34D",
    borderRadius: 10,
    padding: 9,
  },
  lateBannerText: { fontSize: 12.5, fontWeight: "700", color: "#92400E" },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  sheetHeading: { fontSize: 16, fontWeight: "800", color: "#0F172A" },
  sheetSub: { fontSize: 12.5, color: "#64748B", lineHeight: 18 },
  closeBtn: {
    backgroundColor: "#F1F5F9",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  closeBtnText: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  tabPill: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    backgroundColor: "#FFFFFF",
  },
  tabPillActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  tabPillText: { fontSize: 12.5, fontWeight: "700", color: "#334155" },
  tabPillTextActive: { color: "#FFFFFF" },
  input: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: "#0F172A",
  },
  formulaCard: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 14,
    padding: 12,
    backgroundColor: "#FFFFFF",
    gap: 8,
  },
  formulaScopeBadge: {
    alignSelf: "flex-start",
    backgroundColor: "#DCFCE7",
    color: "#166534",
    fontSize: 11,
    fontWeight: "800",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  formulaCardTitle: { fontSize: 14.5, fontWeight: "800", color: "#0F172A", lineHeight: 20 },
  formulaBox: {
    backgroundColor: "#F8FAFC",
    borderWidth: 1,
    borderColor: "#E2E8F0",
    borderRadius: 10,
    padding: 9,
    gap: 4,
  },
  formulaLabel: { fontSize: 12, fontWeight: "700", color: "#334155" },
  formulaMathFallback: { fontSize: 13.5, fontWeight: "700", color: "#0F172A" },
  formulaNote: { fontSize: 11.5, color: "#047857" },
  casioBox: {
    backgroundColor: "#EFF6FF",
    borderRadius: 9,
    padding: 8,
  },
  casioText: { fontSize: 12, color: "#1E3A8A", lineHeight: 17 },
  trickBox: {
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#FDE68A",
    borderRadius: 9,
    padding: 8,
    gap: 3,
  },
  trickText: { fontSize: 12, color: "#92400E", lineHeight: 17 },
  essayCard: {
    borderWidth: 2,
    borderColor: ACCENT,
    borderRadius: 16,
    padding: 14,
    backgroundColor: "#F0FDF4",
    gap: 10,
  },
  essayKicker: { fontSize: 11.5, fontWeight: "800", color: ACCENT },
  swapTwinBtn: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#86EFAC",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  swapTwinText: { fontSize: 12, fontWeight: "800", color: ACCENT },
  promptBox: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: 11,
    padding: 10,
  },
  stepBox: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  stepTitle: { fontSize: 13, fontWeight: "700", color: "#0F172A" },
  primaryBtn: {
    backgroundColor: ACCENT,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 13, fontWeight: "800" },
  bodyText: { fontSize: 13.5, color: "#0F172A", lineHeight: 19 },
  modelSolutionBox: {
    backgroundColor: "#FFFFFF",
    borderWidth: 2,
    borderColor: "#10B981",
    borderRadius: 12,
    padding: 12,
    gap: 6,
  },
  modelSolutionTitle: { fontSize: 13.5, fontWeight: "800", color: "#047857" },
  warningItem: { fontSize: 12, color: "#991B1B", lineHeight: 17 },
  reportPill: {
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: "#FFFFFF",
  },
  reportPillText: { fontSize: 11.5, fontWeight: "700", color: "#64748B" },
  zone2Heading: { fontSize: 16, fontWeight: "800", color: ACCENT },
  discoverCard: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#DFE5DF",
    borderRadius: 14,
    padding: 14,
    gap: 7,
  },
  bulletLine: { fontSize: 12.5, color: "#475569", lineHeight: 18 },
  backupBox: {
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#CBD5E1",
    borderRadius: 12,
    padding: 12,
    gap: 8,
  },
});

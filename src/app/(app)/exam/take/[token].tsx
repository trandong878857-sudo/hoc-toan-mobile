import Ionicons from '@expo/vector-icons/Ionicons';
import { formatInlineTexForNativeText } from '../../../../components/MobileInlineMathTitle';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AdaptiveWrongHelp } from '../../../../components/AdaptiveWrongHelp';
import { CasioHeaderButton } from '../../../../components/CasioBottomSheet';
import { registerCasioAnswerTarget, useCasioSheetInset } from '../../../../lib/casioControl';
import { MathContent, type MathSection } from '../../../../components/MathContent';
import { PreExamFormulaGate } from '../../../../components/PreExamFormulaGate';
import { ScrollToTopButton } from '../../../../components/ScrollToTopButton';
import { SolutionStepTutor } from '../../../../components/SolutionStepTutor';
import { MobileAttemptSolutionVideoButton } from '../../../../components/MobileAttemptSolutionVideoButton';
import { CasioSkillReferenceStrip } from '../../../../components/CasioSkillComponents';
import { ShareFrameButton } from '../../../../components/ShareFrameButton';
import { StudentFeedbackButton } from '../../../../components/StudentFeedbackButton';
import { StudentPlusModal, useStudentPlusStatus } from '../../../../components/StudentPlusModal';
import {
  ACCENT,
  Card,
  EmptyState,
  ErrorState,
  LoadingState,
  PasswordField,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../../../components/ui';
import {
  getExamAttemptResult,
  getPublicExamByToken,
  recordTabSwitch,
  resolveMediaUrl,
  saveExamAnswer,
  startExamAttempt,
  submitExamAttempt,
  unlockQuestionExplanation,
  uploadAttemptEssayPhoto,
  type AttemptQuestion,
  type AttemptResultItem,
  type ExamQuestionType,
  type StudentDashboardResponse,
} from '../../../../lib/api';
import { useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../../../../lib/auth';
import { formatHundredths } from '../../../../lib/formatters';
import { queryKeys } from '../../../../lib/queryKeys';

// Làm bài qua link thi (link tự phục vụ từ thư viện đề). Điểm do máy chủ
// chấm, app không tự tính. Nháp + guestToken/attemptId/deadline lưu
// AsyncStorage theo token để tiếp tục được khi app bị đóng giữa chừng.

type Phase = 'info' | 'formula_gate' | 'taking' | 'result';

type StoredAttempt = {
  guestToken?: string;
  attemptId?: number;
  deadlineAt?: number | null;
  draft?: Record<string, string>;
  currentIndex?: number;
  unsyncedIds?: string[];
};

type ResultData = {
  score: number | null;
  total: number | null;
  results: AttemptResultItem[];
  scoreHidden: boolean;
  visibleAfter: number | null;
  autoSubmitted: boolean;
  essayStatus?: 'none' | 'pending_essay' | 'graded';
  objectiveScore?: number | null;
  objectiveTotal?: number | null;
  essayScore?: number | null;
  essayTotal?: number | null;
};

type MobileEssayPhoto = { key: string; url: string };

function parseMobileEssayAnswer(raw: string | undefined): { text: string; photos: MobileEssayPhoto[] } {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return { text: '', photos: [] };
  if (trimmed.startsWith('{')) {
    try {
      const obj = JSON.parse(trimmed) as { __essay?: unknown; text?: unknown; photos?: unknown };
      if (obj && obj.__essay) {
        const text = typeof obj.text === 'string' ? obj.text : '';
        const photos = Array.isArray(obj.photos)
          ? obj.photos
              .filter((p): p is { key?: unknown; url?: unknown } => Boolean(p && typeof p === 'object'))
              .map((p) => ({ key: String(p.key ?? ''), url: String(p.url ?? '') }))
              .filter((p) => p.url.length > 0)
              .slice(0, 3)
          : [];
        return { text, photos };
      }
    } catch {
      // Fallback sang chữ thuần
    }
  }
  return { text: raw ?? '', photos: [] };
}

function serializeMobileEssayAnswer(text: string, photos: MobileEssayPhoto[]): string {
  if (photos.length === 0) return text;
  return JSON.stringify({ __essay: 1, text, photos: photos.slice(0, 3) });
}

function MobileEssayAnswerInput({
  attemptId,
  questionId,
  rawValue,
  sessionToken,
  guestToken,
  onChange,
}: {
  attemptId: number | null;
  questionId: number;
  rawValue: string;
  sessionToken?: string;
  guestToken?: string;
  onChange: (nextRaw: string) => void;
}) {
  const parsed = parseMobileEssayAnswer(rawValue);
  const [uploading, setUploading] = useState(false);
  const [showText, setShowText] = useState(parsed.text.trim().length > 0);

  const pickAndUpload = async (source: 'camera' | 'library') => {
    if (!attemptId || uploading) return;
    if (parsed.photos.length >= 3) {
      Alert.alert('Đã đủ 3 ảnh', 'Mỗi câu Tự luận gửi tối đa 3 ảnh.');
      return;
    }
    try {
      const perm =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Cần quyền truy cập', 'Hãy cấp quyền Camera / Thư viện ảnh trong Cài đặt để chụp ảnh bài làm.');
        return;
      }
      const picked =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ quality: 0.9 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;

      setUploading(true);
      const manip = await ImageManipulator.manipulateAsync(
        picked.assets[0].uri,
        [{ resize: { width: 1500 } }],
        { compress: 0.72, format: ImageManipulator.SaveFormat.JPEG, base64: true },
      );
      if (!manip.base64) throw new Error('Không nén được ảnh bài làm.');
      const uploaded = await uploadAttemptEssayPhoto({
        attemptId,
        questionId,
        imageBase64: manip.base64,
        mimeType: 'image/jpeg',
        sessionToken,
        guestToken,
      });
      onChange(serializeMobileEssayAnswer(parsed.text, [...parsed.photos, uploaded]));
    } catch (err) {
      Alert.alert('Chưa tải được ảnh', errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Card>
      <Text style={{ fontSize: 14, fontWeight: '700', color: '#1c2420' }}>
        📷 Chụp / tải ảnh bài làm ({parsed.photos.length}/3 ảnh)
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          disabled={uploading || parsed.photos.length >= 3}
          onPress={() => void pickAndUpload('camera')}
          style={({ pressed }) => [
            {
              flex: 1,
              paddingVertical: 11,
              borderRadius: 10,
              backgroundColor: ACCENT,
              alignItems: 'center',
              opacity: uploading || parsed.photos.length >= 3 ? 0.5 : pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13.5 }}>📷 Chụp ảnh</Text>
        </Pressable>
        <Pressable
          disabled={uploading || parsed.photos.length >= 3}
          onPress={() => void pickAndUpload('library')}
          style={({ pressed }) => [
            {
              flex: 1,
              paddingVertical: 11,
              borderRadius: 10,
              borderWidth: 1,
              borderColor: '#cbd6cf',
              backgroundColor: '#f5f8f6',
              alignItems: 'center',
              opacity: uploading || parsed.photos.length >= 3 ? 0.5 : pressed ? 0.8 : 1,
            },
          ]}
        >
          <Text style={{ color: '#1c2420', fontWeight: '700', fontSize: 13.5 }}>🖼 Chọn từ máy</Text>
        </Pressable>
      </View>
      {uploading ? <ActivityIndicator color={ACCENT} /> : null}
      {parsed.photos.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {parsed.photos.map((photo, idx) => (
            <View
              key={photo.key || idx}
              style={{ width: 92, height: 92, borderRadius: 10, overflow: 'hidden', position: 'relative' }}
            >
              <Image source={{ uri: resolveMediaUrl(photo.url) ?? '' }} style={{ width: '100%', height: '100%' }} />
              <Pressable
                onPress={() =>
                  onChange(
                    serializeMobileEssayAnswer(
                      parsed.text,
                      parsed.photos.filter((_, i) => i !== idx),
                    ),
                  )
                }
                style={{
                  position: 'absolute',
                  top: 4,
                  right: 4,
                  width: 22,
                  height: 22,
                  borderRadius: 11,
                  backgroundColor: 'rgba(15,23,42,0.78)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 13 }}>×</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
      <Pressable onPress={() => setShowText((v) => !v)}>
        <Text style={{ fontSize: 13, fontWeight: '700', color: '#5a665e' }}>
          {showText ? '▾ Ẩn khung gõ chữ' : '▸ Gõ lời giải bằng chữ (tùy chọn)'}
        </Text>
      </Pressable>
      {showText ? (
        <TextInput
          style={[styles.answerInput, styles.answerInputMultiline]}
          placeholder="Nhập vắn tắt lời giải (tùy chọn)…"
          placeholderTextColor="#9aa39c"
          multiline
          value={parsed.text}
          onChangeText={(text) => onChange(serializeMobileEssayAnswer(text, parsed.photos))}
        />
      ) : null}
    </Card>
  );
}

const TYPE_LABELS: Record<ExamQuestionType, string> = {
  multiple_choice: 'Trắc nghiệm',
  true_false: 'Đúng/Sai',
  short_answer: 'Trả lời ngắn',
  essay: 'Tự luận',
};

const STATEMENT_LABELS = ['a', 'b', 'c', 'd', 'e', 'f'];

function isComplete(question: AttemptQuestion, value: string | undefined): boolean {
  if (value === undefined || value === '') return false;
  if (question.questionType === 'essay') {
    const parsed = parseMobileEssayAnswer(value);
    return parsed.photos.length > 0 || parsed.text.trim().length > 0;
  }
  if (question.questionType === 'true_false') {
    if (question.options.length === 0) return false;
    const parts = value.split(',');
    return question.options.every((_, i) => parts[i] === 'Đ' || parts[i] === 'S');
  }
  return value.trim().length > 0;
}

function isPartial(question: AttemptQuestion, value: string | undefined): boolean {
  if (value === undefined || value.replace(/,/g, '').trim() === '') return false;
  return !isComplete(question, value);
}

function questionTex(question: AttemptQuestion, stemOverride?: string): string {
  const stem = (stemOverride ?? question.sharedStemTex ?? '').trim();
  let tex = stem ? `${stem}\n\n${question.promptTex}` : question.promptTex;
  if (question.questionType === 'true_false' && question.options.length > 0) {
    const statements = question.options
      .map((opt, i) => `${STATEMENT_LABELS[i] ?? i + 1}) ${opt}`)
      .join('\n\n');
    tex = `${tex}\n\n${statements}`;
  }
  return tex;
}

function formatCountdown(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

// Mốc thời gian máy chủ là epoch mili-giây; chuẩn hóa phòng khi trả giây.
function toMs(value: number | null | undefined): number | null {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return null;
  return value < 100_000_000_000 ? value * 1000 : value;
}

function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

// Kết quả chỉ cho answerTex dạng chữ: khớp với phương án để tô đáp án đúng.
function findCorrectIndex(options: string[], answerTex: string): number | null {
  const norm = (s: string) => s.replace(/\$/g, '').replace(/\s+/g, '').replace(/\.$/, '');
  const ans = norm(answerTex ?? '');
  if (!ans) return null;
  if (/^[A-Fa-f]$/.test(ans)) {
    const idx = ans.toUpperCase().charCodeAt(0) - 65;
    return idx < options.length ? idx : null;
  }
  const stripped = ans.replace(/^[A-Fa-f][.)]/, '');
  const idx = options.findIndex((opt) => norm(opt) === ans || norm(opt) === stripped);
  return idx >= 0 ? idx : null;
}

function resultBadge(index: number, item: AttemptResultItem | undefined): string {
  const verdict =
    item?.correct === true ? 'Đúng' : item?.correct === false ? 'Sai' : 'Chưa chấm';
  let points = '';
  if (item?.pointsHundredths !== undefined) {
    points = ` · ${formatHundredths(item.pointsHundredths)}`;
    if (item.maxPointsHundredths !== undefined) {
      points += `/${formatHundredths(item.maxPointsHundredths)}`;
    }
    points += ' điểm';
  }
  return `Câu ${index + 1} · ${verdict}${points}`;
}

export default function TakeExamScreen() {
  const { token: linkToken } = useLocalSearchParams<{ token: string }>();
  const { token: sessionToken, student } = useAuth();
  const queryClient = useQueryClient();
  const storageKey = `examAttempt:${linkToken}`;

  const [phase, setPhase] = useState<Phase>('info');
  const [storedLoaded, setStoredLoaded] = useState(false);
  const [hasStoredAttempt, setHasStoredAttempt] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);
  const [password, setPassword] = useState('');

  const [questions, setQuestions] = useState<AttemptQuestion[]>([]);
  const [current, setCurrent] = useState(0);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [deadlineAt, setDeadlineAt] = useState<number | null>(null);
  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [leaveAllowed, setLeaveAllowed] = useState(false);
  // Ẩn phần đầu màn làm bài (hàng chip số câu + dòng phụ) để lấy chỗ cho
  // câu hỏi; tiến độ + đếm ngược + nút hiện lại luôn giữ.
  const [headerCollapsed, setHeaderCollapsed] = useState(false);

  const [result, setResult] = useState<ResultData | null>(null);
  const [resultError, setResultError] = useState<string | null>(null);
  const [showResultTop, setShowResultTop] = useState(false);
  const [unlockedExplanations, setUnlockedExplanations] = useState<Record<string, string>>({});
  const [unlockingKey, setUnlockingKey] = useState<string | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusReason, setPlusReason] = useState('');
  const plusStatus = useStudentPlusStatus(phase === 'result');
  const resultScrollRef = useRef<ScrollViewInstance | null>(null);

  // Ref cho các callback chạy ngoài vòng render (đếm ngược, AppState, debounce).
  const phaseRef = useRef<Phase>('info');
  const sessionTokenRef = useRef<string | null>(sessionToken);
  const storedRef = useRef<StoredAttempt>({});
  const attemptRef = useRef<{ attemptId: number | null; guestToken?: string }>({
    attemptId: null,
  });
  const draftRef = useRef<Record<string, string>>({});
  const submittingRef = useRef(false);
  const finishedRef = useRef(false);
  const autoSubmitFiredRef = useRef(false);
  const pendingSavesRef = useRef(new Map<number, { value: string; timer: ReturnType<typeof setTimeout> }>());
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unsyncedIdsRef = useRef<Set<string>>(new Set());
  const prevAppStateRef = useRef(AppState.currentState);
  const questionTimesRef = useRef<Record<string, number>>({});
  const activeQuestionIdRef = useRef<number | null>(null);
  const navScrollRef = useRef<ScrollViewInstance | null>(null);
  const leaveAllowedRef = useRef(false);
  const leaveDialogOpenRef = useRef(false);
  const disableLeavePreventionRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    sessionTokenRef.current = sessionToken;
  }, [sessionToken]);

  const casioInset = useCasioSheetInset();

  const info = useQuery({
    queryKey: ['publicExam', linkToken],
    queryFn: ({ signal }) => getPublicExamByToken(linkToken, signal),
    enabled: Boolean(linkToken),
    retry: false,
    refetchOnWindowFocus: false,
  });

  // Đọc bản lưu cũ (nếu có) để tiếp tục bài đang làm dở.
  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (cancelled) return;
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as StoredAttempt;
            storedRef.current = parsed;
            unsyncedIdsRef.current = new Set(parsed.unsyncedIds ?? []);
            setHasStoredAttempt(Boolean(parsed.attemptId));
          } catch {
            storedRef.current = {};
          }
        }
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setStoredLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  const persist = useCallback(
    (patch: Partial<StoredAttempt>) => {
      storedRef.current = { ...storedRef.current, ...patch };
      void AsyncStorage.setItem(storageKey, JSON.stringify(storedRef.current)).catch(
        () => undefined,
      );
    },
    [storageKey],
  );

  const clearStored = useCallback(() => {
    storedRef.current = {};
    unsyncedIdsRef.current.clear();
    setHasStoredAttempt(false);
    void AsyncStorage.removeItem(storageKey).catch(() => undefined);
  }, [storageKey]);

  const clearPendingSaves = useCallback(() => {
    for (const pending of pendingSavesRef.current.values()) clearTimeout(pending.timer);
    pendingSavesRef.current.clear();
    if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
  }, []);

  useEffect(() => clearPendingSaves, [clearPendingSaves]);

  // Bài đã chốt ở máy chủ (hết giờ / quá lượt chuyển tab): lấy kết quả hiện.
  const showResultFromServer = useCallback(async () => {
    const { attemptId, guestToken } = attemptRef.current;
    if (!attemptId) return;
    finishedRef.current = true;
    clearPendingSaves();
    try {
      const r = await getExamAttemptResult({
        attemptId,
        sessionToken: sessionTokenRef.current ?? undefined,
        guestToken,
      });
      void queryClient.invalidateQueries({ queryKey: ['adaptiveMastery', student?.id] });
      setResult({
        score: r.score,
        total: r.total,
        results: r.results,
        scoreHidden: r.scoreHidden,
        visibleAfter: toMs(r.visibleAfter),
        autoSubmitted: r.status === 'auto_submitted',
        essayStatus: r.essayStatus,
        objectiveScore: r.objectiveScore,
        objectiveTotal: r.objectiveTotal,
        essayScore: r.essayScore,
        essayTotal: r.essayTotal,
      });
      setResultError(null);
    } catch (err) {
      setResultError(errorMessage(err));
    }
    setPhase('result');
    clearStored();
  }, [clearPendingSaves, clearStored]);

  // Lưu 1 đáp án lên máy chủ; trả true nếu bài đã bị chốt.
  const sendSave = useCallback(
    async (questionId: number, value: string): Promise<boolean> => {
      const { attemptId, guestToken } = attemptRef.current;
      if (!attemptId || finishedRef.current) return finishedRef.current;
      try {
        const res = await saveExamAnswer({
          attemptId,
          questionId,
          selectedValue: value,
          sessionToken: sessionTokenRef.current ?? undefined,
          guestToken,
        });
        const qKey = String(questionId);
        if (draftRef.current[qKey] === value && unsyncedIdsRef.current.has(qKey)) {
          unsyncedIdsRef.current.delete(qKey);
          persist({ unsyncedIds: [...unsyncedIdsRef.current] });
        }
        if (res.finalized) {
          void showResultFromServer();
          return true;
        }
      } catch {
        // Lỗi mạng khi lưu nháp: bỏ qua, nháp cục bộ vẫn còn và sẽ lưu lại
        // ở lần sửa tiếp theo hoặc khi nộp bài.
      }
      return false;
    },
    [persist, showResultFromServer],
  );

  const scheduleSave = useCallback(
    (questionId: number, value: string) => {
      const pending = pendingSavesRef.current;
      const old = pending.get(questionId);
      if (old) clearTimeout(old.timer);
      const timer = setTimeout(() => {
        pending.delete(questionId);
        void sendSave(questionId, value);
      }, 800);
      pending.set(questionId, { value, timer });
    },
    [sendSave],
  );

  // Trước khi nộp: đẩy hết đáp án đang chờ debounce lên máy chủ (chờ tối đa
  // 4 giây để không kẹt nộp bài khi mạng chậm).
  const flushSaves = useCallback(async () => {
    const entries = [...pendingSavesRef.current.entries()];
    for (const [, pending] of entries) clearTimeout(pending.timer);
    pendingSavesRef.current.clear();
    if (entries.length === 0) return;
    await Promise.race([
      Promise.allSettled(entries.map(([qid, pending]) => sendSave(qid, pending.value))),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
  }, [sendSave]);

  const updateAnswer = useCallback(
    (questionId: number, value: string) => {
      const qKey = String(questionId);
      activeQuestionIdRef.current = questionId;
      unsyncedIdsRef.current.add(qKey);
      const next = { ...draftRef.current, [qKey]: value };
      draftRef.current = next;
      setDraft(next);
      if (persistTimerRef.current) clearTimeout(persistTimerRef.current);
      persistTimerRef.current = setTimeout(() => persist({ draft: draftRef.current, unsyncedIds: [...unsyncedIdsRef.current] }), 400);
      scheduleSave(questionId, value);
    },
    [persist, scheduleSave],
  );

  const doSubmit = useCallback(async () => {
    const { attemptId, guestToken } = attemptRef.current;
    if (!attemptId || submittingRef.current || finishedRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await flushSaves();
      if (finishedRef.current) return;
      const remainingUnsynced = [...unsyncedIdsRef.current].filter(
        (qid) => qid in draftRef.current && Number.isFinite(Number(qid)),
      );
      if (remainingUnsynced.length > 0) {
        await Promise.race([
          Promise.allSettled(
            remainingUnsynced.map((qid) => sendSave(Number(qid), draftRef.current[qid])),
          ),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      }
      if (finishedRef.current) return; // bài đã chốt trong lúc lưu nháp
      const r = await submitExamAttempt({
        attemptId,
        sessionToken: sessionTokenRef.current ?? undefined,
        guestToken,
        questionTimesMs: Object.keys(questionTimesRef.current).length > 0 ? { ...questionTimesRef.current } : undefined,
      });
      // Hết giờ / bài đã được máy chủ nộp tự động: submitted=false nhưng
      // autoSubmitted=true kèm điểm và kết quả — vẫn sang màn kết quả.
      if (!r.submitted && !r.autoSubmitted) {
        throw new Error('Chưa nộp được bài. Hãy thử lại.');
      }
      finishedRef.current = true;
      clearPendingSaves();
      void queryClient.invalidateQueries({ queryKey: ['adaptiveMastery', student?.id] });
      void queryClient.invalidateQueries({ queryKey: ['studentTodayHub'] });
      void queryClient.invalidateQueries({ queryKey: ['studentReviewHub'] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
      setResult({
        score: r.score,
        total: r.total,
        results: r.results,
        scoreHidden: r.scoreHidden,
        visibleAfter: toMs(r.visibleAfter),
        autoSubmitted: r.autoSubmitted,
        essayStatus: r.essayStatus,
        objectiveScore: r.objectiveScore,
        objectiveTotal: r.objectiveTotal,
        essayScore: r.essayScore,
        essayTotal: r.essayTotal,
      });
      setResultError(null);
      setPhase('result');
      clearStored();
    } catch (err) {
      // Không tự nộp lại: mở khóa để học sinh bấm Nộp bài lần nữa.
      setSubmitError(errorMessage(err));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }, [clearPendingSaves, clearStored, flushSaves, sendSave]);

  const hasPassword = info.data?.hasPassword ?? false;
  const cachedDashboard = queryClient.getQueryData<StudentDashboardResponse>(
    queryKeys.dashboard(student?.id),
  );
  const derivedStudentName = useMemo(() => {
    if (!sessionToken) return 'Khách làm thử';
    const raw = student?.name?.trim() || cachedDashboard?.student?.name?.trim();
    if (raw) return raw;
    const emailPrefix = student?.email?.split('@')[0]?.trim();
    return emailPrefix || 'Học sinh';
  }, [sessionToken, student, cachedDashboard]);

  const derivedStudentClass = useMemo(() => {
    if (!sessionToken) return 'Tự do';
    const explicit =
      student?.className?.trim() || cachedDashboard?.student?.className?.trim() || '';
    if (explicit) return explicit;
    const rawGrade =
      cachedDashboard?.profile?.grade ||
      student?.grade ||
      (info.data?.grade ? info.data.grade.replace(/\D/g, '') : '');
    const school = (
      cachedDashboard?.student?.schoolName ||
      student?.schoolName ||
      ''
    ).trim();
    if (rawGrade) return school ? `Khối ${rawGrade} · ${school}` : `Khối ${rawGrade}`;
    return school || 'Học sinh';
  }, [sessionToken, student, cachedDashboard, info.data?.grade]);

  const start = useCallback(async () => {
    if (starting) return;
    setStarting(true);
    setStartError(null);
    try {
      const res = await startExamAttempt({
        token: linkToken,
        sessionToken: sessionToken ?? undefined,
        guestName: derivedStudentName,
        guestClass: derivedStudentClass,
        guestToken: storedRef.current.guestToken,
        password: hasPassword ? password : undefined,
      });
      const guestToken = res.guestToken ?? storedRef.current.guestToken;
      const attemptId = res.attemptId ?? storedRef.current.attemptId ?? null;
      attemptRef.current = { attemptId, guestToken };

      if (res.alreadySubmitted) {
        if (res.questions.length > 0) setQuestions(res.questions);
        const merged = { ...(storedRef.current.draft ?? {}), ...res.savedAnswers };
        draftRef.current = merged;
        setDraft(merged);
        if (attemptId) {
          await showResultFromServer();
        } else {
          finishedRef.current = true;
          setResultError('Bài đã nộp nhưng chưa lấy được kết quả.');
          setPhase('result');
          clearStored();
        }
        return;
      }
      if (!attemptId) throw new Error('Máy chủ chưa tạo được bài làm. Hãy thử lại.');

      // Nháp cục bộ chỉ dùng lại khi đúng lượt làm cũ; đáp án máy chủ đã lưu
      // là nền, nháp cục bộ (có thể mới hơn do chưa kịp lưu) ghi đè lên.
      const sameAttempt = Boolean(res.attemptId && storedRef.current?.attemptId === res.attemptId);
      const merged: Record<string, string> = { ...res.savedAnswers };
      const nextUnsynced = new Set<string>();
      if (sameAttempt) {
        const localDraft = storedRef.current?.draft ?? {};
        if (storedRef.current?.unsyncedIds) {
          for (const qId of storedRef.current.unsyncedIds) {
            if (qId in localDraft) {
              merged[qId] = localDraft[qId];
              nextUnsynced.add(qId);
            }
          }
        } else {
          for (const [qId, val] of Object.entries(localDraft)) {
            if (!(qId in res.savedAnswers)) {
              merged[qId] = val;
              nextUnsynced.add(qId);
            }
          }
        }
      }
      questionTimesRef.current = {};
      unsyncedIdsRef.current = nextUnsynced;
      const startIndex = sameAttempt
        ? Math.min(Math.max(storedRef.current.currentIndex ?? 0, 0), Math.max(res.questions.length - 1, 0))
        : 0;
      setQuestions(res.questions);
      draftRef.current = merged;
      setDraft(merged);
      setCurrent(startIndex);
      setDeadlineAt(toMs(res.deadlineAt));
      setTabSwitchCount(res.tabSwitchCount);
      setNowMs(Date.now());
      finishedRef.current = false;
      autoSubmitFiredRef.current = false;
      leaveAllowedRef.current = false;
      setLeaveAllowed(false);
      persist({
        guestToken,
        attemptId,
        deadlineAt: toMs(res.deadlineAt),
        draft: merged,
        currentIndex: startIndex,
        unsyncedIds: Array.from(nextUnsynced),
      });
      setHasStoredAttempt(true);
      setPhase('taking');
    } catch (err) {
      setStartError(errorMessage(err));
      if (phaseRef.current === 'formula_gate') {
        setPhase('info');
      }
    } finally {
      setStarting(false);
    }
  }, [clearStored, derivedStudentClass, derivedStudentName, hasPassword, linkToken, password, persist, sessionToken, showResultFromServer, starting]);

  // Học sinh đã đăng nhập: tự động bỏ qua màn thông tin trung gian và vào thẳng
  // bài luyện (hoặc cổng Khảo công thức đầu giờ nếu đề bật) — không bắt nhập lại
  // Họ tên/Lớp và không cần bấm thêm bước "Bắt đầu làm bài" khi đề không có mật khẩu.
  const autoStartedTokenRef = useRef<string | null>(null);
  useEffect(() => {
    if (!linkToken || !sessionToken || !storedLoaded) return;
    if (phase !== 'info' || starting || startError) return;
    const examData = info.data;
    if (!examData?.found || !examData.enabled) return;
    const isClosedNow = !examData.windowOpen && !hasStoredAttempt;
    if (isClosedNow || examData.hasPassword) return;
    if (autoStartedTokenRef.current === linkToken) return;
    autoStartedTokenRef.current = linkToken;
    const gateMode = examData.formulaGateMode ?? 'recommended';
    if (!hasStoredAttempt && gateMode !== 'off') {
      setPhase('formula_gate');
      return;
    }
    void start();
  }, [hasStoredAttempt, info.data, linkToken, phase, sessionToken, start, startError, starting, storedLoaded]);

  useEffect(() => {
    if (phase !== 'taking' || unsyncedIdsRef.current.size === 0) return;
    for (const id of unsyncedIdsRef.current) { const qId = Number(id); const val = draftRef.current[id]; if (Number.isFinite(qId) && val !== undefined) void sendSave(qId, val); }
  }, [phase, sendSave]);

  // Đếm ngược theo deadlineAt của máy chủ; hết giờ tự nộp đúng một lần.
  useEffect(() => {
    if (phase !== 'taking' || !deadlineAt) return;
    const tick = () => {
      const now = Date.now();
      setNowMs(now);
      if (now >= deadlineAt && !autoSubmitFiredRef.current) {
        autoSubmitFiredRef.current = true;
        void doSubmit();
      }
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadlineAt, doSubmit, phase]);

  useEffect(() => {
    activeQuestionIdRef.current = questions[current]?.questionId ?? null;
  }, [current, questions]);

  useEffect(() => {
    if (phase !== 'taking') return;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active') return;
      const qId = activeQuestionIdRef.current;
      if (!qId) return;
      const key = String(qId);
      questionTimesRef.current[key] = (questionTimesRef.current[key] ?? 0) + 1000;
    }, 1000);
    return () => clearInterval(timer);
  }, [phase]);

  // Rời app giữa chừng: báo máy chủ đếm lượt chuyển tab.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      const prev = prevAppStateRef.current;
      prevAppStateRef.current = state;
      if (prev !== 'active' && prev !== 'inactive' && state === 'background') return;
      if (state === 'active' && phaseRef.current === 'taking') setNowMs(Date.now());
      if (
        state !== 'background' ||
        phaseRef.current !== 'taking' ||
        finishedRef.current ||
        submittingRef.current
      ) {
        return;
      }
      const { attemptId, guestToken } = attemptRef.current;
      if (!attemptId) return;
      void recordTabSwitch({
        attemptId,
        sessionToken: sessionTokenRef.current ?? undefined,
        guestToken,
      })
        .then((r) => {
          setTabSwitchCount(r.tabSwitchCount);
          if (r.autoSubmitted) void showResultFromServer();
        })
        .catch(() => undefined);
    });
    return () => sub.remove();
  }, [showResultFromServer]);

  // Thanh điều hướng câu hỏi cuộn theo câu đang làm (kể cả khi vừa hiện lại
  // phần đầu sau lúc ẩn, hàng chip mới mount lại từ đầu).
  useEffect(() => {
    if (phase !== 'taking' || headerCollapsed) return;
    // Chip 36px + gap 6px = bước 42px.
    navScrollRef.current?.scrollTo({ x: Math.max(0, current * 42 - 84), animated: true });
  }, [current, headerCollapsed, phase]);

  const goToQuestion = useCallback(
    (index: number) => {
      setCurrent(index);
      persist({ currentIndex: index });
    },
    [persist],
  );

  const confirmSubmit = useCallback(() => {
    const unanswered = questions.filter(
      (q) => !isComplete(q, draftRef.current[String(q.questionId)]),
    ).length;
    Alert.alert(
      'Nộp bài',
      unanswered > 0
        ? `Còn ${unanswered} câu chưa làm xong. Em vẫn nộp bài chứ?`
        : 'Em chắc chắn nộp bài chứ?',
      [
        { text: 'Làm tiếp', style: 'cancel' },
        { text: 'Nộp bài', onPress: () => void doSubmit() },
      ],
    );
  }, [doSubmit, questions]);

  // Đang làm bài mà bấm quay lại (nút cứng Android, vuốt/nút header iOS):
  // hỏi xác nhận trước khi rời. Nháp đã lưu nên quay lại làm tiếp được.
  // Không chặn ở màn thông tin/kết quả, lúc đang nộp (kể cả tự nộp khi hết
  // giờ) hay khi bài đã chốt ở máy chủ.
  const showLeaveDialog = useCallback((onConfirmLeave: () => void) => {
    if (leaveDialogOpenRef.current) return;
    leaveDialogOpenRef.current = true;
    const close = () => {
      leaveDialogOpenRef.current = false;
    };
    Alert.alert(
      'Rời bài thi?',
      'Bài làm của em đã được lưu nháp, em có thể quay lại làm tiếp.',
      [
        { text: 'Ở lại', style: 'cancel', onPress: close },
        {
          text: 'Rời bài',
          style: 'destructive',
          onPress: () => {
            close();
            onConfirmLeave();
          },
        },
      ],
      { onDismiss: close },
    );
  }, []);

  const disableLeavePrevention = usePreventRemove(
    phase === 'taking' && !submitting && !leaveAllowed,
    ({ repeat }) => {
      if (finishedRef.current || submittingRef.current || leaveAllowedRef.current) {
        repeat();
        return;
      }
      showLeaveDialog(() => {
        leaveAllowedRef.current = true;
        setLeaveAllowed(true);
        repeat();
      });
    },
  );
  useEffect(() => {
    disableLeavePreventionRef.current = disableLeavePrevention;
  }, [disableLeavePrevention]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (
        phaseRef.current !== 'taking' ||
        submittingRef.current ||
        finishedRef.current ||
        leaveAllowedRef.current
      ) {
        return false;
      }
      showLeaveDialog(() => {
        leaveAllowedRef.current = true;
        setLeaveAllowed(true);
        disableLeavePreventionRef.current();
        router.back();
      });
      return true;
    });
    return () => sub.remove();
  }, [showLeaveDialog]);

  const question = questions[current];
  const draftValue = question ? draft[String(question.questionId)] : undefined;
  const doneCount = useMemo(
    () => questions.filter((q) => isComplete(q, draft[String(q.questionId)])).length,
    [draft, questions],
  );

  const currentSections = useMemo<MathSection[]>(() => {
    if (!question) return [];
    const selected =
      question.questionType === 'multiple_choice' && draftValue
        ? Number(draftValue)
        : null;
    return [
      {
        id: String(question.questionId),
        tex: questionTex(question),
        options: question.questionType === 'multiple_choice' ? question.options : undefined,
        selectedIndex:
          selected !== null && Number.isInteger(selected) && selected >= 0 && selected < question.options.length
            ? selected
            : null,
        badge: `Câu ${current + 1}/${questions.length} · ${TYPE_LABELS[question.questionType]}`,
      },
    ];
  }, [current, draftValue, question, questions.length]);

  const resultSections = useMemo<MathSection[]>(() => {
    if (!result) return [];
    if (questions.length === 0) {
      // Vào lại link sau khi đã nộp: máy chủ không trả nội dung câu hỏi nữa.
      return result.results.map((item, i) => ({
        id: String(item.questionId),
        tex: item.answerTex ? `Đáp án đúng: ${item.answerTex}` : '',
        badge: resultBadge(i, item),
        explanationTex: item.explanationTex || undefined,
      }));
    }
    const byId = new Map(result.results.map((item) => [item.questionId, item]));
    let lastStem = '';
    return questions.map((q, i) => {
      const item = byId.get(q.questionId);
      const stem = (q.sharedStemTex ?? '').trim();
      const showStem = stem.length > 0 && stem !== lastStem;
      lastStem = stem;
      const mine = draft[String(q.questionId)];
      const lines: string[] = [];
      let correctIndex: number | null = null;
      let selectedIndex: number | null = null;
      if (q.questionType === 'multiple_choice') {
        correctIndex = item ? findCorrectIndex(q.options, item.answerTex) : null;
        const parsed = mine ? Number(mine) : null;
        selectedIndex =
          parsed !== null && Number.isInteger(parsed) && parsed >= 0 && parsed < q.options.length
            ? parsed
            : null;
        if (correctIndex === null && item?.answerTex) {
          lines.push(`Đáp án đúng: ${item.answerTex}`);
        }
      } else {
        if (item?.answerTex) lines.push(`Đáp án đúng: ${item.answerTex}`);
        if (mine && mine.replace(/,/g, '').trim()) lines.push(`Em đã trả lời: ${mine}`);
      }
      const unlockedTex = item?.questionKey ? unlockedExplanations[item.questionKey] : undefined;
      const effectiveExplanation = item?.explanationTex || unlockedTex || '';
      if (effectiveExplanation) lines.push(effectiveExplanation);
      return {
        id: String(q.questionId),
        tex: questionTex(q, showStem ? stem : ''),
        options: q.questionType === 'multiple_choice' ? q.options : undefined,
        selectedIndex,
        correctIndex,
        badge: resultBadge(i, item),
        explanationTex: lines.length > 0 ? lines.join('\n\n') : undefined,
      };
    });
  }, [draft, questions, result, unlockedExplanations]);

  const handleUnlockExplanation = async (questionKey: string) => {
    if (!sessionToken || unlockingKey) return;
    setUnlockingKey(questionKey);
    try {
      const res = await unlockQuestionExplanation({ sessionToken, questionKey });
      setUnlockedExplanations((prev) => ({ ...prev, [res.questionKey]: res.explanationTex }));
      void queryClient.invalidateQueries({ queryKey: ['studentPlusStatus'] });
    } catch (err) {
      const msg = errorMessage(err);
      if (/hết .* lượt|Plus/i.test(msg)) {
        setPlusReason(msg);
        setPlusOpen(true);
      } else {
        Alert.alert('Chưa mở được lời giải', msg);
      }
    } finally {
      setUnlockingKey(null);
    }
  };

  // ---- Màn kết quả ----
  if (phase === 'result') {
    const onResultScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const next = event.nativeEvent.contentOffset.y > 600;
      setShowResultTop((prev) => (prev === next ? prev : next));
    };
    return (
      <View style={styles.flex}>
      <Screen header scrollRef={resultScrollRef} onScroll={onResultScroll}>
        {result ? (
          <Card>
            {result.scoreHidden ? (
              <>
                <Text style={styles.scoreTitle} numberOfLines={2} ellipsizeMode="tail">
                  Đã nộp bài
                </Text>
                <Text style={styles.meta}>
                  Điểm sẽ được công bố sau
                  {result.visibleAfter ? ` (${formatDateTime(result.visibleAfter)})` : ''}.
                </Text>
              </>
            ) : result.essayStatus === 'pending_essay' ? (
              <Text style={{ fontSize: 15, fontWeight: '700', color: '#9a3412', lineHeight: 22 }}>
                Điểm trắc nghiệm: {formatHundredths(result.objectiveScore ?? result.score)}/
                {formatHundredths(result.objectiveTotal ?? result.total)}đ · Tự luận: Đã gửi ảnh bài làm, chờ giáo viên chấm.
              </Text>
            ) : (
              <>
                <Text style={styles.score}>
                  {formatHundredths(result.score)}
                  <Text style={styles.scoreTotal}> / {formatHundredths(result.total)}</Text>
                </Text>
                <Text style={styles.meta}>
                  {result.essayStatus === 'graded'
                    ? `Trắc nghiệm ${formatHundredths(result.objectiveScore ?? null)}/${formatHundredths(result.objectiveTotal ?? null)}đ · Tự luận ${formatHundredths(result.essayScore ?? null)}/${formatHundredths(result.essayTotal ?? null)}đ`
                    : result.autoSubmitted
                      ? 'Bài đã được nộp tự động.'
                      : 'Đã nộp bài.'}
                </Text>
              </>
            )}
          </Card>
        ) : (
          <ErrorState
            message={resultError ?? 'Chưa lấy được kết quả.'}
            onRetry={() => void showResultFromServer()}
          />
        )}

        {result && resultSections.length > 0 ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <SectionTitle>Xem lại bài làm</SectionTitle>
              <CasioHeaderButton compact />
            </View>
            <Card>
              <MathContent sections={resultSections} autoHeight />
              <View style={{ marginTop: 8, alignItems: 'flex-end' }}>
                <StudentFeedbackButton
                  targetKind={
                    info.data?.questionSource === 'bank' ? 'bank_question' : 'library_question'
                  }
                  targetId={result.results[0]?.questionId ?? null}
                  defaultCategory="wrong_answer"
                  compact
                />
              </View>
            </Card>
            {!result.scoreHidden
              ? (() => {
                  const lockedItems = result.results
                    .map((item, idx) => ({ item, idx }))
                    .filter(
                      ({ item }) =>
                        item.explanationLocked &&
                        item.questionKey &&
                        !unlockedExplanations[item.questionKey],
                    );
                  if (lockedItems.length === 0) return null;
                  const limit = plusStatus.data?.limits.freeExplanationsPerDay ?? 3;
                  const used = plusStatus.data?.quotasToday.unlockedExplanationsCount ?? 0;
                  const remaining = Math.max(0, limit - used);
                  return (
                    <Card>
                      <Text style={{ fontSize: 14.5, fontWeight: '800', color: '#1c2420' }}>
                        Lời giải chi tiết ({lockedItems.length} câu đang khóa)
                      </Text>
                      {plusStatus.data?.isPlus || remaining > 0 ? (
                        <View style={{ gap: 8 }}>
                          <Text style={styles.meta}>
                            Còn {remaining}/{limit} lượt xem lời giải miễn phí hôm nay. Bấm vào câu muốn xem:
                          </Text>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                            {lockedItems.map(({ item, idx }) => (
                              <Pressable
                                key={item.questionKey}
                                disabled={Boolean(unlockingKey)}
                                onPress={() => void handleUnlockExplanation(item.questionKey!)}
                                style={{
                                  paddingHorizontal: 12,
                                  paddingVertical: 8,
                                  borderRadius: 999,
                                  backgroundColor: '#e3efe9',
                                  borderWidth: 1,
                                  borderColor: ACCENT,
                                }}
                              >
                                <Text style={{ fontSize: 13, fontWeight: '700', color: ACCENT }}>
                                  {unlockingKey === item.questionKey
                                    ? 'Đang mở…'
                                    : `Xem lời giải Câu ${idx + 1}`}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        </View>
                      ) : (
                        <View style={{ gap: 8 }}>
                          <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#9a3412' }}>
                            ⚡ Mở toàn bộ lời giải chi tiết &amp; Gia sư AI với Học Tốt Plus
                          </Text>
                          <PrimaryButton
                            title="Nâng cấp Học Tốt Plus"
                            onPress={() => {
                              setPlusReason(
                                `Hôm nay em đã dùng hết ${limit} lượt xem lời giải chi tiết miễn phí. Nâng cấp Học Tốt Plus để mở toàn bộ lời giải ngay tại đây!`,
                              );
                              setPlusOpen(true);
                            }}
                          />
                        </View>
                      )}
                    </Card>
                  );
                })()
              : null}
            {!result.scoreHidden
              ? result.results
                  .map((item, idx) => ({ item, idx }))
                  .filter(({ item }) => item.correct === false && item.adaptive)
                  .map(({ item, idx }) => (
                    <AdaptiveWrongHelp
                      key={item.questionId}
                      questionId={item.questionId}
                      questionLabel={`Câu ${idx + 1}`}
                      questionPromptTex={
                        questions.find((q) => q.questionId === item.questionId)?.promptTex
                      }
                      adaptive={item.adaptive}
                    />
                  ))
              : null}
            {!result.scoreHidden && sessionToken
              ? (() => {
                  const qById = new Map(questions.map((q) => [q.questionId, q]));
                  const tutorRows = result.results
                    .map((item, idx) => {
                      const expTex =
                        item.explanationTex ||
                        (item.questionKey ? unlockedExplanations[item.questionKey] ?? '' : '');
                      const q = qById.get(item.questionId);
                      return { item, idx, expTex, level: q?.level ?? 3 };
                    })
                    .filter((row) => row.expTex.trim().length > 0);
                  if (tutorRows.length === 0) return null;
                  return (
                    <View style={{ gap: 8 }}>
                      <SectionTitle>🙋 Trợ giảng Hỏi sâu từng bước</SectionTitle>
                      {tutorRows.map((row) => {
                        const targetKind = row.item.questionKey?.startsWith('library:')
                          ? 'library'
                          : row.item.questionKey?.startsWith('bank:')
                            ? 'bank'
                            : (info.data?.questionSource ?? 'library');
                        return (
                          <SolutionStepTutor
                            key={`step-tutor-${row.item.questionId}`}
                            targetKind={targetKind}
                            targetId={row.item.questionId}
                            questionLabel={`Câu ${row.idx + 1} (Mức ${row.level})`}
                            questionPromptTex={qById.get(row.item.questionId)?.promptTex}
                            explanationTex={row.expTex}
                            level={row.level}
                            onNeedPlus={(reason) => {
                              setPlusReason(reason);
                              setPlusOpen(true);
                            }}
                          />
                        );
                      })}
                    </View>
                  );
                })()
              : null}
            {!result.scoreHidden
              ? (() => {
                  const videoRows = result.results
                    .map((item, idx) => ({ item, idx }))
                    .filter((row) => Boolean(row.item.solutionVideo));
                  if (videoRows.length === 0) return null;
                  return (
                    <View style={{ gap: 8 }}>
                      <SectionTitle>🎬 Video thầy chữa từng câu</SectionTitle>
                      {videoRows.map((row) => (
                        <Card key={`sol-video-${row.item.questionId}`}>
                          <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#1C2420' }}>
                            Câu {row.idx + 1}
                          </Text>
                          <MobileAttemptSolutionVideoButton solutionVideo={row.item.solutionVideo} />
                        </Card>
                      ))}
                    </View>
                  );
                })()
              : null}
            {!result.scoreHidden
              ? (() => {
                  const casioRows = result.results
                    .map((item, idx) => ({ item, idx }))
                    .filter((row) => (row.item.casioSkillCodes?.length ?? 0) > 0);
                  if (casioRows.length === 0) return null;
                  return (
                    <View style={{ gap: 8 }}>
                      <SectionTitle>🧮 Cách bấm máy nhanh theo từng câu</SectionTitle>
                      {casioRows.map((row) => (
                        <Card key={`casio-ref-${row.item.questionId}`}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                            <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#1C2420' }}>
                              Câu {row.idx + 1}
                            </Text>
                            {row.item.questionKey?.startsWith('bank:') && row.item.questionId > 0 ? (
                              <ShareFrameButton
                                type="cau-hoi"
                                questionId={row.item.questionId}
                                title={`Câu ${row.idx + 1}`}
                                compact
                              />
                            ) : null}
                          </View>
                          <CasioSkillReferenceStrip skillCodes={row.item.casioSkillCodes} />
                        </Card>
                      ))}
                    </View>
                  );
                })()
              : null}
          </>
        ) : null}

        {!sessionToken ? (
          <Card>
            <Text style={{ fontSize: 16, fontWeight: '800', color: '#0B533D' }}>
              🎉 Lưu kết quả & nhận lộ trình sửa lỗi sai cá nhân miễn phí
            </Text>
            <Text style={styles.meta}>
              Đăng ký chỉ mất 15 giây để lưu lịch sử điểm, chẩn đoán lỗi sai AI và mở Sổ tay công thức sát kỳ thi của trường em.
            </Text>
            <PrimaryButton
              title="Đăng ký miễn phí (15 giây) →"
              onPress={() => router.replace('/login?register=1')}
            />
            <SecondaryButton
              title="← Làm đề khác trong Thư viện"
              onPress={() => router.replace('/public-library')}
            />
          </Card>
        ) : (
          <PrimaryButton
            title="Về thư viện đề"
            onPress={() => router.replace('/(app)/(tabs)/library')}
          />
        )}
      </Screen>
      <ScrollToTopButton
        visible={showResultTop}
        onPress={() => resultScrollRef.current?.scrollTo({ y: 0, animated: true })}
      />
      <StudentPlusModal
        visible={plusOpen}
        reason={plusReason}
        onClose={() => setPlusOpen(false)}
        onUpgraded={() => {
          setPlusOpen(false);
          void showResultFromServer();
        }}
      />
      </View>
    );
  }

  // ---- Màn khảo công thức 90 giây trước khi tính giờ ----
  if (phase === 'formula_gate') {
    const gateMode = info.data?.formulaGateMode ?? 'recommended';
    return (
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <View style={styles.content}>
          <PreExamFormulaGate
            token={linkToken}
            formulaGateMode={gateMode}
            sessionToken={sessionToken ?? undefined}
            mode="pre-exam"
            startingExam={starting}
            onComplete={() => void start()}
            onSkip={() => void start()}
          />
        </View>
      </SafeAreaView>
    );
  }

  // ---- Màn làm bài ----
  if (phase === 'taking') {
    if (!question) {
      return (
        <Screen header>
          <EmptyState message="Đề chưa có câu hỏi." />
        </Screen>
      );
    }
    const remainingMs = deadlineAt ? deadlineAt - nowMs : null;
    const tfParts =
      question.questionType === 'true_false'
        ? question.options.map((_, i) => (draftValue ?? '').split(',')[i] ?? '')
        : [];

    return (
      <SafeAreaView style={styles.safe} edges={['bottom']}>
        <KeyboardAvoidingView
          style={styles.flex}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 88 : 0}
        >
          <View style={styles.content}>
            <View style={styles.headerRow}>
              <Text style={styles.progress} numberOfLines={1} ellipsizeMode="tail">
                Câu {current + 1}/{questions.length} · đã làm {doneCount}
              </Text>
              {remainingMs !== null ? (
                <Text
                  style={[styles.countdown, remainingMs < 60_000 && styles.countdownUrgent]}
                >
                  {formatCountdown(remainingMs)}
                </Text>
              ) : null}
              <CasioHeaderButton compact />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={headerCollapsed ? 'Hiện phần đầu' : 'Ẩn phần đầu'}
                accessibilityState={{ expanded: !headerCollapsed }}
                hitSlop={8}
                onPress={() => setHeaderCollapsed((v) => !v)}
                style={({ pressed }) => [styles.headerToggle, pressed && styles.pressed]}
              >
                <Ionicons
                  name={headerCollapsed ? 'chevron-down' : 'chevron-up'}
                  size={22}
                  color={ACCENT}
                />
              </Pressable>
            </View>
            {!headerCollapsed && info.data?.maxTabSwitches != null ? (
              <Text style={styles.meta}>
                Chuyển khỏi app: {tabSwitchCount}/{info.data.maxTabSwitches} lần
              </Text>
            ) : null}

            {!headerCollapsed ? (
              <ScrollView
                ref={navScrollRef}
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.navScroll}
                contentContainerStyle={styles.navRow}
              >
                {questions.map((q, i) => {
                  const value = draft[String(q.questionId)];
                  const complete = isComplete(q, value);
                  const partial = !complete && isPartial(q, value);
                  return (
                    <Pressable
                      key={q.questionId}
                      accessibilityRole="button"
                      accessibilityLabel={`Câu ${i + 1}`}
                      onPress={() => goToQuestion(i)}
                      style={[
                        styles.navChip,
                        complete && styles.navChipDone,
                        partial && styles.navChipPartial,
                        i === current && styles.navChipCurrent,
                      ]}
                    >
                      <Text
                        style={[
                          styles.navChipText,
                          complete && styles.navChipTextDone,
                          partial && styles.navChipTextPartial,
                        ]}
                      >
                        {i + 1}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : null}

            <ScrollView
              style={styles.flex}
              contentContainerStyle={[
                styles.questionScroll,
                casioInset > 0 && { paddingBottom: casioInset + 28 },
              ]}
              keyboardShouldPersistTaps="handled"
            >
              <Card>
                <MathContent
                  sections={currentSections}
                  autoHeight
                  onSelectOption={(_, optionIndex) => {
                    if (question.questionType === 'multiple_choice') {
                      updateAnswer(question.questionId, String(optionIndex));
                    }
                  }}
                />
              </Card>

              {question.questionType === 'true_false' ? (
                <Card>
                  {question.options.map((_, i) => (
                    <View key={i} style={styles.tfRow}>
                      <Text style={styles.tfLabel}>{STATEMENT_LABELS[i] ?? i + 1})</Text>
                      {(['Đ', 'S'] as const).map((val) => {
                        const active = tfParts[i] === val;
                        return (
                          <Pressable
                            key={val}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            onPress={() => {
                              const parts = [...tfParts];
                              parts[i] = active ? '' : val;
                              updateAnswer(question.questionId, parts.join(','));
                            }}
                            style={[styles.tfButton, active && styles.tfButtonActive]}
                          >
                            <Text style={[styles.tfButtonText, active && styles.tfButtonTextActive]}>
                              {val === 'Đ' ? 'Đúng' : 'Sai'}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ))}
                </Card>
              ) : null}

              {question.questionType === 'short_answer' ? (
                <ShortAnswerInput
                  // key theo câu: chuyển câu là mount lại với đáp án nháp
                  // của câu đó (kể cả bài dở khôi phục có sẵn đáp án ngắn).
                  key={question.questionId}
                  value={draftValue ?? ''}
                  onChange={(text) => updateAnswer(question.questionId, text)}
                />
              ) : null}

              {question.questionType === 'essay' ? (
                <MobileEssayAnswerInput
                  attemptId={attemptRef.current.attemptId}
                  questionId={question.questionId}
                  rawValue={draftValue ?? ''}
                  sessionToken={sessionToken ?? undefined}
                  guestToken={attemptRef.current.guestToken}
                  onChange={(nextRaw) => updateAnswer(question.questionId, nextRaw)}
                />
              ) : null}

              {submitError ? <Text style={styles.errorText}>{submitError}</Text> : null}

              {/* Khi ngăn kéo Casio đang mở (60% / 76%), đưa cụm Câu trước / Câu sau / Nộp bài vào cuối ScrollView
                  để toàn bộ 40% phía trên dành trọn cho việc đọc đề và học sinh vẫn cuộn tới nút Nộp bài mượt mà */}
              {casioInset > 80 ? (
                <View style={{ gap: 10, marginTop: 6 }}>
                  <View style={styles.footerRow}>
                    <SecondaryButton
                      title="Câu trước"
                      disabled={current === 0 || submitting}
                      onPress={() => goToQuestion(current - 1)}
                    />
                    <SecondaryButton
                      title="Câu sau"
                      disabled={current >= questions.length - 1 || submitting}
                      onPress={() => goToQuestion(current + 1)}
                    />
                  </View>
                  <PrimaryButton
                    title={submitting ? 'Đang nộp…' : 'Nộp bài'}
                    loading={submitting}
                    onPress={confirmSubmit}
                    disabled={submitting}
                  />
                </View>
              ) : null}
            </ScrollView>

            {casioInset <= 80 ? (
              <View style={{ gap: 10, paddingBottom: casioInset }}>
                <View style={styles.footerRow}>
                  <SecondaryButton
                    title="Câu trước"
                    disabled={current === 0 || submitting}
                    onPress={() => goToQuestion(current - 1)}
                  />
                  <SecondaryButton
                    title="Câu sau"
                    disabled={current >= questions.length - 1 || submitting}
                    onPress={() => goToQuestion(current + 1)}
                  />
                </View>
                <PrimaryButton
                  title={submitting ? 'Đang nộp…' : 'Nộp bài'}
                  loading={submitting}
                  onPress={confirmSubmit}
                  disabled={submitting}
                />
              </View>
            ) : null}
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  // ---- Màn thông tin trước khi bắt đầu ----
  if (info.isPending || !storedLoaded) {
    return (
      <Screen header>
        <LoadingState />
      </Screen>
    );
  }
  if (info.isError) {
    const rawMsg = errorMessage(info.error);
    const isExpiredOrInvalid = /hết hạn|expired|invalid|không tồn tại|không tìm thấy|404|410/i.test(rawMsg);
    return (
      <Screen header>
        <Card>
          <SectionTitle>
            {isExpiredOrInvalid ? 'Liên kết đề thi đã hết hạn hoặc không hợp lệ' : 'Kết nối mạng đang chập chờn'}
          </SectionTitle>
          <Text style={{ fontSize: 14, color: '#4b5563', lineHeight: 20, marginBottom: 8 }}>
            {isExpiredOrInvalid
              ? 'Mã link đề này có thể đã hết thời gian mở hoặc thầy/cô vừa tạo lại mã đề mới. Em hãy xin lại link mới từ thầy/cô hoặc mở đề trực tiếp trong Thư viện đề nhé.'
              : `Chưa tải được dữ liệu đề thi (${rawMsg}). Bài làm nháp trên máy của em vẫn an toàn — bấm Thử tải lại ngay bên dưới.`}
          </Text>
          <View style={{ gap: 8 }}>
            <PrimaryButton title="🔄 Thử tải lại đề" onPress={() => void info.refetch()} />
            <PrimaryButton title="← Quay lại màn trước" onPress={() => router.back()} />
          </View>
        </Card>
      </Screen>
    );
  }

  const examInfo = info.data;
  if (!examInfo.found || !examInfo.enabled) {
    return (
      <Screen header>
        <Card>
          <SectionTitle>Liên kết đề thi đã đóng hoặc hết lượt mở</SectionTitle>
          <Text style={{ fontSize: 14, color: '#4b5563', lineHeight: 20, marginBottom: 8 }}>
            Đề thi này hiện đã hết hạn nhận bài hoặc mã chia sẻ không còn hiệu lực. Em hãy kiểm tra lại mã link với giáo viên phụ trách hoặc chọn đề khác trong Thư viện đề.
          </Text>
          <View style={{ gap: 8 }}>
            <PrimaryButton title="🔄 Kiểm tra lại" onPress={() => void info.refetch()} />
            <PrimaryButton title="← Quay lại" onPress={() => router.back()} />
          </View>
        </Card>
      </Screen>
    );
  }

  const closed = !examInfo.windowOpen && !hasStoredAttempt;
  // Khi học sinh đã đăng nhập và đề không cần mật khẩu, đang tự động vào đề -> hiện
  // vòng xoay chờ mượt thay vì chớp màn hình thông tin trung gian.
  if (Boolean(sessionToken) && !closed && !examInfo.hasPassword && !startError && (starting || autoStartedTokenRef.current === linkToken)) {
    return (
      <Screen header>
        <LoadingState />
      </Screen>
    );
  }
  const openAtMs = toMs(examInfo.openAt);
  const closedMessage =
    openAtMs && nowMs < openAtMs
      ? `Đề mở lúc ${formatDateTime(openAtMs)}.`
      : 'Đề đã đóng.';

  return (
    <Screen header keyboard>
      <Card>
        {/* Tiêu đề đề có thể rất dài: xuống tối đa 3 hàng rồi cắt gọn,
            không đẩy/che phần thông tin và nút bên dưới. */}
        <Text style={styles.title} numberOfLines={3} ellipsizeMode="tail">
          {typeof examInfo.examTitle === 'string' ? formatInlineTexForNativeText(examInfo.examTitle) : examInfo.examTitle}
        </Text>
        <Text style={styles.meta}>
          {[
            examInfo.durationMinutes > 0 ? `${examInfo.durationMinutes} phút` : null,
            `${examInfo.questionCount} câu`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {examInfo.maxTabSwitches != null ? (
          <Text style={styles.meta}>
            Giới hạn chuyển khỏi app: {examInfo.maxTabSwitches} lần.
          </Text>
        ) : null}
        {examInfo.resultVisibility !== 'immediate' ? (
          <Text style={styles.meta}>Điểm sẽ được công bố sau khi đề đóng.</Text>
        ) : null}
        {closed ? <Text style={styles.errorText}>{closedMessage}</Text> : null}
      </Card>

      {!closed && examInfo.hasPassword ? (
        <PasswordField
          label="Mật khẩu đề"
          required
          editable={!starting}
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
          autoCorrect={false}
        />
      ) : null}
      {startError ? <Text style={styles.errorText}>{startError}</Text> : null}
      {!closed ? (
        <PrimaryButton
          title={
            starting
              ? 'Đang mở…'
              : hasStoredAttempt
                ? 'Tiếp tục làm bài'
                : !sessionToken
                  ? '⚡ Bắt đầu làm thử ngay (Kèm Casio)'
                  : 'Bắt đầu làm bài'
          }
          loading={starting}
          onPress={() => {
            if (examInfo.hasPassword && !password.trim()) {
              setStartError('Hãy nhập mật khẩu đề.');
              return;
            }
            const gateMode = examInfo.formulaGateMode ?? 'recommended';
            if (sessionToken && !hasStoredAttempt && gateMode !== 'off') {
              setStartError(null);
              setPhase('formula_gate');
              return;
            }
            void start();
          }}
          disabled={starting}
        />
      ) : (
        <PrimaryButton
          title="Quay lại"
          onPress={() =>
            router.canGoBack()
              ? router.back()
              : router.replace(sessionToken ? '/(app)/(tabs)/library' : '/public-library')
          }
        />
      )}
      {!sessionToken ? (
        <SecondaryButton
          title="← Về Thư viện đề chuẩn"
          onPress={() => router.replace('/public-library')}
        />
      ) : null}
    </Screen>
  );
}

// Trả lời ngắn: đúng 4 ô ký tự riêng (đáp án kiểu -1,5), chặn tuyệt đối quá
// 4 ký tự. Chỉ nhận số, dấu phẩy, dấu chấm, dấu trừ. Giá trị đưa ra ngoài
// vẫn là chuỗi ghép 4 ô như ô nhập tự do trước đây nên logic chấm/autosave
// không đổi. KHÔNG đặt maxLength=1: Android sẽ cắt chuỗi dán còn 1 ký tự
// trước khi onChangeText kịp rải vào các ô; việc chặn do code dưới đây lo,
// ô hiển thị luôn là value kiểm soát (tối đa 1 ký tự).
const SHORT_ANSWER_CELLS = 4;
const SHORT_ANSWER_ALLOWED = /[^0-9.,-]/g;

function normalizeShortAnswer(raw: string): string {
  let clean = raw.replace(SHORT_ANSWER_ALLOWED, '');
  if (clean.length > SHORT_ANSWER_CELLS) {
    if (/^-0[.,]/.test(clean)) {
      clean = '-' + clean.slice(2);
    } else if (/^0[.,]/.test(clean)) {
      clean = clean.slice(1);
    }
  }
  return clean.slice(0, SHORT_ANSWER_CELLS);
}

function shortAnswerCells(value: string): string[] {
  const chars = normalizeShortAnswer(value).split('');
  while (chars.length < SHORT_ANSWER_CELLS) chars.push('');
  return chars;
}

function ShortAnswerInput({
  value,
  onChange,
}: {
  value: string;
  onChange: (text: string) => void;
}) {
  const [cells, setCells] = useState<string[]>(() => shortAnswerCells(value));
  const [focused, setFocused] = useState<number | null>(null);
  const focusedRef = useRef<number | null>(null);
  focusedRef.current = focused;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const inputRefs = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);
  const lastCellCommitRef = useRef<{ idx: number; ch: string; at: number }>({ idx: -1, ch: '', at: 0 });

  // Đăng ký ô Trả lời ngắn với ngăn kéo Casio để bấm "Chép KQ" điền nhanh kết quả
  useEffect(() => {
    return registerCasioAnswerTarget({
      id: 'exam-short-answer',
      isFocused: () => focusedRef.current !== null,
      fill: (rawVal: string) => {
        const nextCells = shortAnswerCells(rawVal);
        setCells(nextCells);
        onChangeRef.current(nextCells.join(''));
      },
    });
  }, []);

  // Đồng bộ khi value đổi từ bên ngoài (khôi phục bài dở, nháp máy chủ ghi
  // đè) mà không phá vị trí ô đang gõ: chỉ nạp lại khi value khác chuỗi
  // ghép hiện tại (tức không phải do chính lần gõ vừa rồi gây ra). Đáp án
  // cũ dài hơn 4 ký tự/chứa ký tự lạ chỉ bị cắt khi học sinh sửa, không tự
  // ghi đè nháp lúc mới hiện.
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    if (value !== cells.join('')) setCells(shortAnswerCells(value));
  }

  const commit = (next: string[]) => {
    setCells(next);
    onChange(next.join(''));
  };

  const handleChangeText = (index: number, text: string) => {
    const chars = text.replace(SHORT_ANSWER_ALLOWED, '');
    const nowTs = Date.now();
    // Chặn bàn phím Android cũ (Galaxy Tab 4) bắn đúp cùng 1 số sang ô kế tiếp trong < 40ms
    if (
      chars.length === 1 &&
      index === lastCellCommitRef.current.idx + 1 &&
      chars === lastCellCommitRef.current.ch &&
      nowTs - lastCellCommitRef.current.at < 40
    ) {
      return;
    }
    if (chars.length === 0) {
      // Xóa ký tự trong ô (hoặc gõ ký tự không được phép): ô về trống,
      // con trỏ ở nguyên ô này; xóa tiếp sẽ lùi ô trước (onKeyPress).
      if (cells[index] !== '') {
        const next = [...cells];
        next[index] = '';
        commit(next);
      }
      return;
    }
    if (chars.length === 1) {
      // Gõ ký tự không hợp lệ cạnh ký tự cũ (ví dụ "1a" -> "1"): giữ nguyên, không nhảy ô.
      if (chars === cells[index]) return;
      const next = [...cells];
      next[index] = chars;
      lastCellCommitRef.current = { idx: index, ch: chars, at: nowTs };
      commit(next);
      if (index < SHORT_ANSWER_CELLS - 1) inputRefs.current[index + 1]?.focus();
      return;
    }
    // Gõ thêm 1 ký tự vào ô đã có sẵn ký tự (trên Android khi con trỏ nằm sau ký tự cũ):
    // - Ở ô cuối khi đã đủ 4 ký tự: chặn tuyệt đối, không ghi đè ký tự thứ 4.
    // - Ở ô trước đó: nếu ô kế đang trống thì điền sang ô kế, ngược lại thay chính ô hiện tại.
    if (chars.length === 2 && cells[index] !== '' && chars[0] === cells[index]) {
      const added = chars[1];
      if (index === SHORT_ANSWER_CELLS - 1) {
        if (/^[0-9]$/.test(added)) {
          if (cells[0] === '-' && cells[1] === '0' && (cells[2] === ',' || cells[2] === '.')) {
            commit(['-', cells[2], cells[3], added]);
          } else if (cells[0] === '0' && (cells[1] === ',' || cells[1] === '.')) {
            commit([cells[1], cells[2], cells[3], added]);
          }
        }
        return;
      }
      const next = [...cells];
      if (cells[index + 1] === '') {
        next[index + 1] = added;
        commit(next);
        if (index + 1 < SHORT_ANSWER_CELLS - 1) inputRefs.current[index + 2]?.focus();
      } else {
        next[index] = added;
        commit(next);
        inputRefs.current[index + 1]?.focus();
      }
      return;
    }
    // Dán nhiều ký tự: rải từ ô hiện tại, cắt bỏ phần vượt quá ô thứ 4.
    const next = [...cells];
    let lastFilled = index;
    const source = index === 0 && chars.length > SHORT_ANSWER_CELLS ? normalizeShortAnswer(chars) : chars;
    for (let i = 0; i < source.length && index + i < SHORT_ANSWER_CELLS; i++) {
      next[index + i] = source[i];
      lastFilled = index + i;
    }
    commit(next);
    inputRefs.current[Math.min(lastFilled + 1, SHORT_ANSWER_CELLS - 1)]?.focus();
  };

  const handleKeyPress = (index: number, key: string) => {
    // Backspace ở ô đang trống: lùi về ô trước và xóa luôn ký tự ở ô đó để
    // giữ nhịp xóa liên tục (giống gõ trong một ô duy nhất).
    if (key !== 'Backspace' || cells[index] !== '' || index === 0) return;
    const next = [...cells];
    next[index - 1] = '';
    commit(next);
    inputRefs.current[index - 1]?.focus();
  };

  return (
    <View>
      <View style={styles.shortAnswerRow}>
        {cells.map((char, i) => (
          <TextInput
            key={i}
            ref={(ref) => {
              inputRefs.current[i] = ref;
            }}
            style={[styles.shortAnswerCell, focused === i && styles.shortAnswerCellFocused]}
            value={char}
            onChangeText={(text) => handleChangeText(i, text)}
            onKeyPress={({ nativeEvent }) => handleKeyPress(i, nativeEvent.key)}
            onFocus={() => setFocused(i)}
            onBlur={() => setFocused((f) => (f === i ? null : f))}
            // iOS: bàn phím số + dấu câu (có trừ/phẩy/chấm). Android không
            // hỗ trợ numbers-and-punctuation nên dùng decimal-pad (số, dấu
            // thập phân, dấu trừ tùy bàn phím); ký tự lạ vẫn bị lọc ở trên.
            keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'decimal-pad'}
            autoCapitalize="none"
            autoCorrect={false}
            selectTextOnFocus
            accessibilityLabel={`Ký tự ${i + 1} của đáp án`}
          />
        ))}
      </View>
      <Text style={styles.shortAnswerHint}>Đáp án tối đa 4 ký tự, ví dụ -1,5</Text>
    </View>
  );
}

function SecondaryButton({
  title,
  onPress,
  disabled,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondaryButton,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text style={styles.secondaryButtonText}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: '#F4F5F3' },
  flex: { flex: 1 },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: 640,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    gap: 6,
  },
  title: { fontSize: 20, fontWeight: '800', color: '#1c2420', flexShrink: 1 },
  meta: { fontSize: 14, color: '#5a665e' },
  errorText: { fontSize: 15, color: '#c0392b' },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  progress: { fontSize: 15, fontWeight: '700', color: '#33413a', flexShrink: 1 },
  countdown: { fontSize: 18, fontWeight: '800', color: ACCENT, fontVariant: ['tabular-nums'] },
  countdownUrgent: { color: '#c0392b' },
  headerToggle: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navScroll: { flexGrow: 0, flexShrink: 0 },
  navRow: { gap: 6, paddingVertical: 0 },
  navChip: {
    width: 36,
    height: 36,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  navChipDone: { backgroundColor: ACCENT, borderColor: ACCENT },
  navChipPartial: { backgroundColor: '#e3efe9', borderColor: ACCENT },
  navChipCurrent: { borderWidth: 2.5, borderColor: '#083f30' },
  navChipText: { fontSize: 15, fontWeight: '700', color: '#33413a' },
  navChipTextDone: { color: '#fff' },
  navChipTextPartial: { color: ACCENT },
  questionScroll: { gap: 12, paddingBottom: 8 },
  tfRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tfLabel: { width: 28, fontSize: 16, fontWeight: '700', color: '#33413a' },
  tfButton: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  tfButtonActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  tfButtonText: { fontSize: 15, fontWeight: '700', color: '#33413a' },
  tfButtonTextActive: { color: '#fff' },
  answerInput: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 16,
    color: '#1c2420',
  },
  answerInputMultiline: { minHeight: 140, textAlignVertical: 'top' },
  shortAnswerRow: { flexDirection: 'row', gap: 10 },
  shortAnswerCell: {
    width: 56,
    height: 60,
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 12,
    fontSize: 24,
    fontWeight: '700',
    color: '#1c2420',
    textAlign: 'center',
    padding: 0,
  },
  shortAnswerCellFocused: { borderColor: ACCENT, backgroundColor: '#e9f4ee' },
  shortAnswerHint: { fontSize: 13, color: '#5a665e', marginTop: 6 },
  footerRow: { flexDirection: 'row', gap: 10 },
  secondaryButton: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: ACCENT,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  secondaryButtonText: { fontSize: 16, fontWeight: '700', color: ACCENT },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.85 },
  score: { fontSize: 36, fontWeight: '800', color: ACCENT },
  scoreTotal: { fontSize: 20, fontWeight: '700', color: '#5a665e' },
  scoreTitle: { fontSize: 20, fontWeight: '800', color: ACCENT },
});

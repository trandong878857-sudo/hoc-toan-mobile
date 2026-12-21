import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  askSolutionStepTutor,
  markStepTutorUnderstood,
  type StepTutorTargetKind,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { extractCasioKeysFromText } from '../lib/casioControl';
import { openQuickAskWithContext } from '../lib/quickAskContext';
import { CasioGuideButton, CasioHeaderButton } from './CasioBottomSheet';
import { MathContent } from './MathContent';
import { StudentFeedbackButton } from './StudentFeedbackButton';
import { StudentPlusModal, useStudentPlusStatus } from './StudentPlusModal';
import { ACCENT, errorMessage } from './ui';

const QUICK_CHIPS = [
  'Sao suy ra bước này?',
  'Vì sao có điều kiện này?',
  'Giải thích chậm từng dòng',
] as const;

export function formatVideoSec(sec: number | null | undefined): string {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec < 0) return '00:00';
  const whole = Math.floor(sec);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function splitSolutionSteps(explanationTex?: string): string[] {
  if (!explanationTex) return [];
  const lines = explanationTex
    .replace(/\r\n?/g, '\n')
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4);
  if (lines.length >= 2) return lines.slice(0, 12);
  const single = lines[0] ?? '';
  if (single.length < 70) return [];
  const byBreak = single
    .split(/(?:\\\\|(?<=\.)\s+(?=(?:Ta\s+có|Suy\s+ra|Khi\s+đó|Do\s+đó|Vậy|Bước\s+\d|Xét|Đặt|Thay|Từ\s+đó)\b))/i)
    .map((s) => s.trim())
    .filter((s) => s.length >= 6);
  return byBreak.length >= 2 ? byBreak.slice(0, 10) : [];
}

function cleanStepPreview(tex: string): string {
  return tex
    .replace(/\$\$?/g, '')
    .replace(/\\(?:textbf|textit|text|mathrm)\{([^}]*)\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

type TutorTurn = {
  role: 'student' | 'tutor';
  text: string;
  locatedStep?: string;
  checkQuestion?: string;
  onTopic?: boolean;
};

export type SolutionStepTutorProps = {
  targetKind: StepTutorTargetKind;
  targetId: number;
  isLessonVideo?: boolean;
  questionLabel?: string;
  questionPromptTex?: string;
  explanationTex?: string;
  level?: number;
  videoTimestampSec?: number;
  defaultExpanded?: boolean;
  onNeedPlus?: (reason: string) => void;
  onClose?: () => void;
};

export function SolutionStepTutor({
  targetKind,
  targetId,
  isLessonVideo,
  questionLabel,
  questionPromptTex,
  explanationTex,
  level,
  videoTimestampSec,
  defaultExpanded,
  onNeedPlus,
  onClose,
}: SolutionStepTutorProps) {
  const { token } = useAuth();
  const queryClient = useQueryClient();
  const plusStatus = useStudentPlusStatus(Boolean(token));

  const stepTutorEnabled = plusStatus.data?.limits.stepTutorEnabled ?? true;
  const minLevel = plusStatus.data?.limits.stepTutorMinLevel ?? 3;
  const maxTurnsDefault = plusStatus.data?.limits.maxTurnsPerDeepQuestion ?? 8;

  const isProminent =
    defaultExpanded === true ||
    (typeof level === 'number' ? level >= minLevel : false);

  const [expanded, setExpanded] = useState(isProminent);
  const [userToggled, setUserToggled] = useState(false);
  const [focusedStep, setFocusedStep] = useState('');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<TutorTurn[]>([]);
  const [sessionId, setSessionId] = useState<number | undefined>(undefined);
  const [turn, setTurn] = useState(0);
  const [maxTurns, setMaxTurns] = useState(maxTurnsDefault);
  const [understood, setUnderstood] = useState(false);
  const [errorText, setErrorText] = useState('');
  const [needPlusReason, setNeedPlusReason] = useState('');
  const [localPlusOpen, setLocalPlusOpen] = useState(false);

  useEffect(() => {
    if (!userToggled) setExpanded(isProminent);
  }, [isProminent, userToggled]);

  useEffect(() => {
    setMaxTurns(maxTurnsDefault);
  }, [maxTurnsDefault]);

  const steps = useMemo(() => splitSolutionSteps(explanationTex), [explanationTex]);

  const triggerPlusModal = (reason: string) => {
    setNeedPlusReason(reason);
    if (onNeedPlus) onNeedPlus(reason);
    else setLocalPlusOpen(true);
  };

  const askMutation = useMutation({
    mutationFn: (questionText: string) =>
      askSolutionStepTutor({
        sessionToken: token ?? undefined,
        targetKind,
        targetId,
        isLessonVideo,
        questionText,
        focusedStepTex: focusedStep || undefined,
        videoTimestampSec,
        sessionId,
      }),
    onMutate: (questionText) => {
      setErrorText('');
      setNeedPlusReason('');
      setUnderstood(false);
      setMessages((prev) => [...prev, { role: 'student', text: questionText }]);
      setInput('');
    },
    onSuccess: (res) => {
      setSessionId(res.sessionId);
      setTurn(res.turn);
      setMaxTurns(res.maxTurns);
      setMessages((prev) => [
        ...prev,
        {
          role: 'tutor',
          text: res.replyTex,
          locatedStep: res.locatedStep || undefined,
          checkQuestion: res.checkQuestion || undefined,
          onTopic: res.onTopic,
        },
      ]);
      void queryClient.invalidateQueries({ queryKey: ['studentPlusStatus'] });
    },
    onError: (err) => {
      setMessages((prev) => prev.slice(0, -1));
      const raw = errorMessage(err);
      if (raw.includes('NEED_PLUS_UPGRADE')) {
        const clean =
          raw.replace(/^[\s\S]*?NEED_PLUS_UPGRADE:\s*/i, '').trim() ||
          'Hôm nay em đã dùng hết lượt hỏi sâu miễn phí. Nâng cấp Học Tốt Plus để hỏi sâu tiếp nhé!';
        triggerPlusModal(clean);
        return;
      }
      setErrorText(raw);
    },
  });

  const markUnderstoodMutation = useMutation({
    mutationFn: () => {
      if (!sessionId) return Promise.resolve({ ok: true, sessionId: 0 });
      return markStepTutorUnderstood({
        sessionToken: token ?? undefined,
        sessionId,
      });
    },
    onSuccess: () => setUnderstood(true),
  });

  if (!token || !stepTutorEnabled) return null;

  const submitQuestion = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || askMutation.isPending) return;
    askMutation.mutate(trimmed);
  };

  if (!expanded) {
    return (
      <View style={styles.collapsedWrap}>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setUserToggled(true);
            setExpanded(true);
          }}
          style={({ pressed }) => [styles.toggleBtn, pressed && styles.pressed]}
        >
          <Text style={styles.toggleBtnText}>
            🧑‍🏫 {questionLabel ? `${questionLabel} · ` : ''}Hỏi thêm bước giải
          </Text>
        </Pressable>
      </View>
    );
  }

  const limitReached = turn >= maxTurns;

  return (
    <View style={styles.card}>
      <View style={styles.headRow}>
        <View style={styles.titleWrap}>
          <Text style={styles.title}>
            🙋 Trợ giảng Hỏi sâu{questionLabel ? ` · ${questionLabel}` : ''}
          </Text>
          {typeof videoTimestampSec === 'number' ? (
            <View style={styles.tsBadge}>
              <Text style={styles.tsBadgeText}>Tại {formatVideoSec(videoTimestampSec)}</Text>
            </View>
          ) : null}
          {turn > 0 ? (
            <View style={styles.turnBadge}>
              <Text style={styles.turnBadgeText}>
                Lượt {turn}/{maxTurns}
              </Text>
            </View>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <CasioHeaderButton compact />
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => {
              if (onClose) onClose();
              else {
                setUserToggled(true);
                setExpanded(false);
              }
            }}
          >
            <Text style={styles.closeText}>{onClose ? 'Đóng' : 'Thu gọn'}</Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.sub}>
        {typeof videoTimestampSec === 'number'
          ? 'Hỏi đúng khúc vừa dừng — trợ giảng bung nhỏ từng bước biến đổi.'
          : 'Chọn dòng em chưa rõ rồi bấm hỏi — trợ giảng giải thích sâu đúng bài này.'}
      </Text>

      {steps.length >= 2 ? (
        <View style={styles.stepsBlock}>
          <Text style={styles.stepsLabel}>Chọn dòng đang vướng (tùy chọn):</Text>
          {steps.map((step, idx) => {
            const selected = focusedStep === step;
            return (
              <Pressable
                key={idx}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setFocusedStep(selected ? '' : step)}
                style={[styles.stepBtn, selected && styles.stepBtnSelected]}
              >
                <Text style={styles.stepIdx}>Dòng {idx + 1}</Text>
                <Text style={styles.stepPreview} numberOfLines={2}>
                  {cleanStepPreview(step)}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {messages.length > 0 ? (
        <View style={styles.thread}>
          {messages.map((m, idx) =>
            m.role === 'student' ? (
              <View key={idx} style={styles.studentBubble}>
                <Text style={styles.studentBubbleText}>{m.text}</Text>
              </View>
            ) : (
              <View
                key={idx}
                style={[styles.tutorBubble, m.onTopic === false && styles.tutorOffTopic]}
              >
                {m.locatedStep ? (
                  <View style={styles.locatedPill}>
                    <Text style={styles.locatedText} numberOfLines={2}>
                      Đang gỡ bước: {cleanStepPreview(m.locatedStep)}
                    </Text>
                  </View>
                ) : null}
                <MathContent tex={m.text} autoHeight />
                {m.checkQuestion ? (
                  <View style={styles.checkBox}>
                    <Text style={styles.checkLabel}>Kiểm tra nhanh:</Text>
                    <MathContent tex={m.checkQuestion} autoHeight />
                  </View>
                ) : null}
              </View>
            ),
          )}
          {askMutation.isPending ? (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={ACCENT} />
              <Text style={styles.loadingText}>Đang bung từng bước giải thích…</Text>
            </View>
          ) : null}
        </View>
      ) : null}

      {needPlusReason ? (
        <View style={styles.plusAlert}>
          <Text style={styles.plusAlertText}>{needPlusReason}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={() => triggerPlusModal(needPlusReason)}
            style={({ pressed }) => [styles.plusBtn, pressed && styles.pressed]}
          >
            <Text style={styles.plusBtnText}>⚡ Nâng cấp Plus</Text>
          </Pressable>
        </View>
      ) : null}

      {errorText ? <Text style={styles.errorText}>{errorText}</Text> : null}

      {understood ? (
        <View style={styles.understoodBox}>
          <Text style={styles.understoodText}>✅ Tuyệt vời! Em đã nắm rõ bước này.</Text>
          {!limitReached ? (
            <Pressable onPress={() => setUnderstood(false)}>
              <Text style={styles.askMoreLink}>Hỏi bước khác</Text>
            </Pressable>
          ) : null}
        </View>
      ) : !limitReached ? (
        <>
          <View style={styles.chipsRow}>
            {QUICK_CHIPS.map((chip) => (
              <Pressable
                key={chip}
                accessibilityRole="button"
                disabled={askMutation.isPending}
                onPress={() => submitQuestion(chip)}
                style={({ pressed }) => [
                  styles.chipBtn,
                  pressed && styles.pressed,
                  askMutation.isPending && styles.disabled,
                ]}
              >
                <Text style={styles.chipText}>{chip}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              maxLength={500}
              editable={!askMutation.isPending}
              placeholder={
                focusedStep
                  ? 'Hỏi về dòng em vừa chọn…'
                  : 'Gõ chỗ em chưa hiểu (<= 500 ký tự)…'
              }
              placeholderTextColor="#8b968e"
              returnKeyType="send"
              onSubmitEditing={() => submitQuestion(input)}
            />
            <Pressable
              accessibilityRole="button"
              disabled={askMutation.isPending || input.trim().length < 3}
              onPress={() => submitQuestion(input)}
              style={({ pressed }) => [
                styles.sendBtn,
                (askMutation.isPending || input.trim().length < 3) && styles.disabled,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.sendBtnText}>
                {askMutation.isPending ? '…' : 'Hỏi'}
              </Text>
            </Pressable>
          </View>

          {messages.length > 0 ? (
            <View style={styles.footerRow}>
              <Pressable
                accessibilityRole="button"
                disabled={markUnderstoodMutation.isPending}
                onPress={() => markUnderstoodMutation.mutate()}
                style={({ pressed }) => [styles.doneBtn, pressed && styles.pressed]}
              >
                <Text style={styles.doneBtnText}>✅ Em hiểu rồi!</Text>
              </Pressable>
              <Text style={styles.hintText}>
                Còn {Math.max(0, maxTurns - turn)} lượt trong bài này
              </Text>
            </View>
          ) : null}

          <View style={styles.quickAskJumpRow}>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                const label = questionLabel
                  ? `${questionLabel}`
                  : typeof videoTimestampSec === 'number'
                    ? `Video tại ${formatVideoSec(videoTimestampSec)}`
                    : `Bài #${targetId}`;
                const parts: string[] = [];
                if (questionPromptTex?.trim()) {
                  parts.push(`Đề bài:\n${questionPromptTex.trim()}`);
                }
                if (focusedStep.trim()) {
                  parts.push(`Bước em đang vướng:\n${focusedStep.trim()}`);
                } else if (explanationTex?.trim()) {
                  parts.push(`Lời giải tham khảo:\n${explanationTex.trim().slice(0, 600)}`);
                }
                const promptText =
                  parts.length > 0
                    ? `Thầy/cô giải thích kỹ thêm giúp em ${label} này với ạ:\n\n${parts.join('\n\n')}`
                    : `Thầy/cô giải thích kỹ thêm giúp em ${label} với ạ.`;
                openQuickAskWithContext({
                  promptText,
                  contextKind:
                    targetKind === 'video' ? (isLessonVideo ? 'lesson' : 'general') : targetKind,
                  contextId: targetKind === 'video' && !isLessonVideo ? undefined : targetId,
                  contextLabel: label,
                });
              }}
              style={({ pressed }) => [styles.quickAskJumpBtn, pressed && styles.pressed]}
            >
              <Text style={styles.quickAskJumpText}>💬 Hỏi liền câu này</Text>
            </Pressable>
            {(() => {
              const casioKeys = extractCasioKeysFromText(explanationTex);
              return casioKeys.length > 0 ? (
                <CasioGuideButton keys={casioKeys} guideTitle={questionLabel} />
              ) : null;
            })()}
            <StudentFeedbackButton
              targetKind={
                targetKind === 'bank'
                  ? 'bank_question'
                  : targetKind === 'library'
                    ? 'library_question'
                    : 'solution_video'
              }
              targetId={targetId}
              compact
            />
          </View>
        </>
      ) : (
        <View style={styles.understoodBox}>
          <Text style={styles.understoodText}>Đã hết {maxTurns} lượt hỏi cho bài này.</Text>
          <Pressable
            accessibilityRole="button"
            disabled={markUnderstoodMutation.isPending}
            onPress={() => markUnderstoodMutation.mutate()}
          >
            <Text style={styles.askMoreLink}>✅ Em hiểu rồi!</Text>
          </Pressable>
        </View>
      )}

      {!onNeedPlus ? (
        <StudentPlusModal
          visible={localPlusOpen}
          reason={needPlusReason}
          onClose={() => setLocalPlusOpen(false)}
          onUpgraded={() => {
            setLocalPlusOpen(false);
            setNeedPlusReason('');
            void queryClient.invalidateQueries({ queryKey: ['studentPlusStatus'] });
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  collapsedWrap: {
    marginTop: 6,
    alignItems: 'flex-start',
  },
  toggleBtn: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: '#e7f2ec',
    borderWidth: 1,
    borderColor: '#b7d7c7',
  },
  toggleBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: ACCENT,
  },
  card: {
    marginTop: 8,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#f6faf7',
    borderWidth: 1.5,
    borderColor: '#b7d7c7',
    gap: 10,
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  titleWrap: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1c2420',
  },
  tsBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#dff0e6',
  },
  tsBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: ACCENT,
  },
  turnBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#e8eee9',
  },
  turnBadgeText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#5a665e',
  },
  closeText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#5a665e',
  },
  sub: {
    fontSize: 13,
    color: '#526058',
    lineHeight: 18,
  },
  stepsBlock: {
    gap: 6,
  },
  stepsLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#5a665e',
  },
  stepBtn: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d9e3dc',
  },
  stepBtnSelected: {
    borderColor: ACCENT,
    backgroundColor: '#e6f3ec',
  },
  stepIdx: {
    fontSize: 11.5,
    fontWeight: '800',
    color: ACCENT,
    backgroundColor: '#dff0e6',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  stepPreview: {
    flex: 1,
    fontSize: 13,
    color: '#1c2420',
    lineHeight: 18,
  },
  thread: {
    gap: 8,
  },
  studentBubble: {
    alignSelf: 'flex-end',
    maxWidth: '88%',
    backgroundColor: ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  studentBubbleText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  tutorBubble: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#d9e3dc',
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  tutorOffTopic: {
    borderColor: '#f59e0b',
    backgroundColor: '#fffbeb',
  },
  locatedPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#eaf4ee',
  },
  locatedText: {
    fontSize: 12,
    fontWeight: '700',
    color: ACCENT,
  },
  checkBox: {
    padding: 8,
    borderRadius: 9,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    gap: 4,
  },
  checkLabel: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#065f46',
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 8,
  },
  loadingText: {
    fontSize: 13,
    color: '#5a665e',
    fontStyle: 'italic',
  },
  plusAlert: {
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#fff7ed',
    borderWidth: 1,
    borderColor: '#fed7aa',
    gap: 8,
  },
  plusAlertText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#9a3412',
    lineHeight: 19,
  },
  plusBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: ACCENT,
  },
  plusBtnText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#b91c1c',
    backgroundColor: '#fef2f2',
    padding: 8,
    borderRadius: 8,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  chipBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cdd9d2',
  },
  chipText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#1c2420',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 42,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#cdd9d2',
    fontSize: 14,
    color: '#1c2420',
  },
  sendBtn: {
    minHeight: 42,
    paddingHorizontal: 16,
    borderRadius: 10,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  doneBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#e6f5ec',
    borderWidth: 1,
    borderColor: '#9ad0b4',
  },
  doneBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#14532d',
  },
  hintText: {
    fontSize: 12,
    color: '#5a665e',
  },
  quickAskJumpRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'flex-start',
  },
  quickAskJumpBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#e8f4ee',
    borderWidth: 1,
    borderColor: '#9dd0b7',
  },
  quickAskJumpText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#085a42',
  },
  understoodBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#a7f3d0',
    flexWrap: 'wrap',
  },
  understoodText: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#065f46',
  },
  askMoreLink: {
    fontSize: 13,
    fontWeight: '800',
    color: ACCENT,
  },
  pressed: {
    opacity: 0.75,
  },
  disabled: {
    opacity: 0.45,
  },
});

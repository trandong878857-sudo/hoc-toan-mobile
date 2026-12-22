import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import {
  adaptiveSocraticTurn,
  adaptiveSubmitDrill,
  getSelfPracticeSimilarQuestions,
  type AdaptiveDrillResult,
  type AdaptiveResultInfo,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { extractCasioKeysFromText } from '../lib/casioControl';
import { openQuickAskWithContext } from '../lib/quickAskContext';
import { CasioGuideButton, CasioHeaderButton } from './CasioBottomSheet';
import { MathContent, normalizeFormulaSummaryTex } from './MathContent';
import { ACCENT, CARD_BORDER, errorMessage } from './ui';

type Props = {
  questionId: number;
  questionLabel?: string;
  questionPromptTex?: string;
  adaptive?: AdaptiveResultInfo | null;
};

type DrillItemLike = {
  questionId: number;
  variantId?: number;
  source?: 'bank' | 'ai_variant';
  promptTex: string;
  options: string[];
  difficultyLevel: number;
};

function DrillItem({ drill }: { drill: DrillItemLike }) {
  const { token, student } = useAuth();
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<AdaptiveDrillResult | null>(null);
  const startedAt = useRef(Date.now());

  const submit = useMutation({
    mutationFn: () =>
      adaptiveSubmitDrill({
        sessionToken: token as string,
        questionId: drill.questionId,
        variantId: drill.variantId,
        selectedIndex: picked ?? 0,
        timeSpentMs: Date.now() - startedAt.current,
      }),
    onSuccess: (data) => {
      setResult(data);
      void queryClient.invalidateQueries({ queryKey: ['adaptiveMastery', student?.id] });
    },
  });

  return (
    <View
      style={[
        styles.drillCard,
        result ? (result.correct ? styles.drillCorrect : styles.drillWrong) : null,
      ]}
    >
      <Text style={styles.drillBadge}>
        {drill.source === 'ai_variant' ? '✨ Biến thể AI · ' : 'Câu tương tự · '}Mức{' '}
        {drill.difficultyLevel}
      </Text>
      <MathContent
        sections={[
          {
            id: drill.variantId ? `var-${drill.variantId}` : String(drill.questionId),
            tex: drill.promptTex,
            options: drill.options,
            selectedIndex: picked,
            correctIndex: result ? result.correctIndex : null,
            explanationTex: result?.explanationTex || undefined,
          },
        ]}
        autoHeight
        onSelectOption={(_sectionId, optionIndex) => {
          if (result || submit.isPending) return;
          setPicked(optionIndex);
        }}
      />
      {result ? (
        <View style={styles.drillResultBox}>
          {result.correct ? (
            <Text style={[styles.drillVerdict, styles.textOk]}>Chính xác</Text>
          ) : (
            <MathContent tex={`**Đáp án đúng:** ${result.answerTex}`} autoHeight />
          )}
          {result.isRapidGuess ? (
            <Text style={styles.rapidNote}>
              Em trả lời nhanh bất thường nên lượt này chưa tính vào mức vững.
            </Text>
          ) : null}
        </View>
      ) : (
        <Pressable
          style={[styles.smallBtn, (picked === null || submit.isPending) && styles.btnDisabled]}
          disabled={picked === null || submit.isPending}
          onPress={() => submit.mutate()}
        >
          <Text style={styles.smallBtnText}>
            {submit.isPending ? 'Đang chấm…' : 'Kiểm tra câu này'}
          </Text>
        </Pressable>
      )}
      {submit.isError ? <Text style={styles.error}>{errorMessage(submit.error)}</Text> : null}
    </View>
  );
}

function SocraticChat({
  questionSource,
  questionId,
  selectedOption,
}: {
  questionSource: 'bank' | 'library' | 'lesson';
  questionId: number;
  selectedOption?: string | null;
}) {
  const { token } = useAuth();
  const [sessionId, setSessionId] = useState<number | null>(null);
  const [messages, setMessages] = useState<{ role: 'tutor' | 'student'; text: string }[]>([]);
  const [reply, setReply] = useState('');
  const [turn, setTurn] = useState(0);
  const [maxTurns, setMaxTurns] = useState(4);
  const [canContinue, setCanContinue] = useState(true);

  const send = useMutation({
    mutationFn: (studentReply?: string) =>
      adaptiveSocraticTurn({
        sessionToken: token as string,
        questionSource,
        questionId,
        sessionId: sessionId ?? undefined,
        selectedOption: selectedOption ?? undefined,
        studentReply,
      }),
    onSuccess: (data, studentReply) => {
      setSessionId(data.sessionId);
      setTurn(data.turn);
      setMaxTurns(data.maxTurns || 4);
      setCanContinue(data.canContinue);
      setMessages((current) => [
        ...current,
        ...(studentReply ? [{ role: 'student' as const, text: studentReply }] : []),
        { role: 'tutor' as const, text: data.reply },
      ]);
      setReply('');
    },
  });

  if (!messages.length && !send.isPending && !send.isError) {
    return (
      <Pressable style={styles.outlineBtn} onPress={() => send.mutate(undefined)}>
        <Text style={styles.outlineBtnText}>Hỏi Gia sư AI Socrates</Text>
      </Pressable>
    );
  }

  return (
    <View style={styles.socraticBox}>
      <Text style={styles.socraticTitle}>
        Gia sư AI Socrates{turn > 0 ? ` · lượt ${turn}/${maxTurns}` : ''}
      </Text>
      {messages.map((msg, idx) => (
        <View
          key={idx}
          style={msg.role === 'tutor' ? styles.tutorBubble : styles.studentBubble}
        >
          <Text style={styles.bubbleRole}>{msg.role === 'tutor' ? 'Gia sư' : 'Em'}</Text>
          {msg.role === 'tutor' ? (
            <MathContent tex={msg.text} autoHeight />
          ) : (
            <Text style={styles.studentText}>{msg.text}</Text>
          )}
        </View>
      ))}
      {send.isPending ? <Text style={styles.meta}>Gia sư đang nghĩ…</Text> : null}
      {send.isError ? <Text style={styles.error}>{errorMessage(send.error)}</Text> : null}
      {canContinue && messages.length > 0 ? (
        <View style={styles.replyRow}>
          <TextInput
            value={reply}
            onChangeText={setReply}
            placeholder="Nhập hướng nghĩ hoặc bước giải của em…"
            style={styles.replyInput}
            editable={!send.isPending}
          />
          <Pressable
            style={[styles.smallBtn, (!reply.trim() || send.isPending) && styles.btnDisabled]}
            disabled={!reply.trim() || send.isPending}
            onPress={() => {
              const trimmed = reply.trim();
              if (trimmed) send.mutate(trimmed);
            }}
          >
            <Text style={styles.smallBtnText}>Gửi</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

// Khối hỗ trợ thích ứng gắn dưới mỗi câu học sinh làm sai:
// cảnh báo đoán nhanh RTE, lý do phương án nhiễu, tóm tắt công thức,
// ôn nhanh 3 câu tương tự và Gia sư AI Socrates tối đa 4 lượt.
export function AdaptiveWrongHelp({
  questionId,
  questionLabel,
  questionPromptTex,
  adaptive,
}: Props) {
  const { token } = useAuth();
  const [showDrill, setShowDrill] = useState(false);
  const [showSimilar, setShowSimilar] = useState(false);
  const [similarItems, setSimilarItems] = useState<DrillItemLike[]>([]);
  const [similarMeta, setSimilarMeta] = useState<{
    allowAiSimilarGen: boolean;
    notice?: string;
  } | null>(null);

  const loadSimilar = useMutation({
    mutationFn: (mode: 'bank_first' | 'ai_variant') =>
      getSelfPracticeSimilarQuestions({
        sessionToken: token as string,
        sourceKind: adaptive?.questionSource ?? 'bank',
        questionId,
        count: mode === 'ai_variant' ? 1 : 5,
        mode,
        excludeVariantIds: similarItems
          .map((item) => item.variantId)
          .filter((id): id is number => typeof id === 'number'),
      }),
    onSuccess: (res, mode) => {
      setShowSimilar(true);
      setSimilarMeta({
        allowAiSimilarGen: res.allowAiSimilarGen,
        notice: res.notice,
      });
      if (mode === 'ai_variant') {
        setSimilarItems((prev) => [...prev, ...res.items]);
      } else {
        setSimilarItems(res.items);
      }
    },
  });

  if (!token || !adaptive) return null;

  const handleOpenQuickAsk = () => {
    const label = questionLabel ? `${questionLabel} (làm sai)` : `Câu #${questionId}`;
    const trimmedPrompt = (questionPromptTex ?? '').trim();
    const fallbackNote = [
      adaptive.diagnosis?.title,
      adaptive.diagnosis?.misconception ?? adaptive.distractorReason?.misconception,
      adaptive.formulaSummaryTex,
    ]
      .filter((part): part is string => Boolean(part && part.trim()))
      .join('\n');
    const promptText = trimmedPrompt
      ? `Em vừa làm sai ${questionLabel || 'câu này'}, thầy/cô giải thích từng bước giúp em với ạ:\n\n${trimmedPrompt}`
      : `Em vừa làm sai ${questionLabel || `câu #${questionId}`}, thầy/cô giải thích lại giúp em với ạ.${fallbackNote ? `\n\nGợi ý đang hiện:\n${fallbackNote}` : ''}`;
    openQuickAskWithContext({
      promptText,
      contextKind: adaptive.questionSource,
      contextId: questionId,
      contextLabel: label,
    });
  };

  if (adaptive.isRapidGuess) {
    return (
      <View style={styles.rapidCard}>
        {questionLabel ? <Text style={styles.qLabel}>{questionLabel}</Text> : null}
        <Text style={styles.rapidTitle}>Chọn nhanh bất thường</Text>
        <Text style={styles.rapidText}>
          Em trả lời câu này quá nhanh nên hệ thống chưa mở gợi ý và chưa tính vào mức vững. Em hãy
          đọc kỹ lại đề rồi làm cẩn thận nhé.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {questionLabel ? <Text style={styles.qLabel}>{questionLabel} · Gợi ý ôn lại</Text> : null}

      {(() => {
        const lines: string[] = [];
        if (adaptive.diagnosis) {
          const title = adaptive.diagnosis.title?.trim();
          if (title) lines.push(title.includes('*') ? title : `**${title}**`);
          if (adaptive.diagnosis.reason?.trim()) lines.push(adaptive.diagnosis.reason.trim());
          if (adaptive.diagnosis.summary?.trim()) lines.push(adaptive.diagnosis.summary.trim());
          for (const ws of adaptive.diagnosis.wrongStatements) {
            const head = `**Ý ${ws.letter}:** em chọn ${ws.submitted}, đúng là ${ws.expected}`;
            lines.push(ws.reason?.trim() ? `${head}\n${ws.reason.trim()}` : head);
          }
          if (adaptive.diagnosis.misconception?.trim()) {
            lines.push(`**Lỗi thường gặp:** ${adaptive.diagnosis.misconception.trim()}`);
          }
          if (adaptive.diagnosis.hint?.trim()) {
            lines.push(`**Gợi ý sửa:** ${adaptive.diagnosis.hint.trim()}`);
          }
        } else if (adaptive.distractorReason) {
          lines.push(`**Vì sao phương án ${adaptive.distractorReason.option} chưa đúng**`);
          if (adaptive.distractorReason.reason?.trim()) {
            lines.push(adaptive.distractorReason.reason.trim());
          }
          if (adaptive.distractorReason.misconception?.trim()) {
            lines.push(`**Lỗi thường gặp:** ${adaptive.distractorReason.misconception.trim()}`);
          }
        }
        if (adaptive.prerequisiteLabel?.trim()) {
          lines.push(`**Kiến thức nền nên ôn:** ${adaptive.prerequisiteLabel.trim()}`);
        }
        if (lines.length === 0) return null;
        return (
          <View style={styles.reasonBox}>
            <MathContent tex={lines.join('\n\n')} autoHeight />
          </View>
        );
      })()}

      {adaptive.formulaSummaryTex ? (() => {
        const raw = adaptive.formulaSummaryTex.trim();
        const tipMatch = raw.match(/\nMẹo:\s*([\s\S]+)$/i);
        const mainFormula = normalizeFormulaSummaryTex(
          tipMatch ? raw.slice(0, tipMatch.index).trim() : raw,
        );
        const tipText = normalizeFormulaSummaryTex((tipMatch?.[1] ?? '').trim());
        return (
          <View style={styles.formulaBox}>
            <Text style={styles.formulaTitle}>Công thức cần nhớ</Text>
            <MathContent tex={mainFormula} autoHeight />
            {tipText ? (
              <View style={styles.formulaTipBox}>
                <Text style={styles.formulaTipTitle}>💡 Mẹo tránh bẫy</Text>
                <MathContent tex={tipText} autoHeight />
              </View>
            ) : null}
          </View>
        );
      })() : null}

      <View style={styles.actionsRow}>
        <Pressable
          style={styles.outlineBtn}
          disabled={loadSimilar.isPending}
          onPress={() => {
            if (showSimilar && similarItems.length > 0) {
              setShowSimilar(false);
            } else {
              loadSimilar.mutate('bank_first');
            }
          }}
        >
          <Text style={styles.outlineBtnText}>
            {loadSimilar.isPending
              ? 'Đang tìm 5 câu tương tự…'
              : showSimilar
                ? 'Ẩn 5 câu tương tự'
                : '🔁 Luyện 5 câu tương tự dạng này'}
          </Text>
        </Pressable>
        {adaptive.drill.length > 0 ? (
          <Pressable style={styles.outlineBtn} onPress={() => setShowDrill((v) => !v)}>
            <Text style={styles.outlineBtnText}>
              {showDrill ? 'Ẩn ôn nhanh' : `Ôn nhanh ${adaptive.drill.length} câu`}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          style={styles.quickAskBtn}
          onPress={handleOpenQuickAsk}
        >
          <Text style={styles.quickAskBtnText}>💬 Hỏi liền câu này</Text>
        </Pressable>
        <CasioHeaderButton compact />
        {(() => {
          const hintBlob = [
            adaptive.diagnosis?.reason,
            adaptive.diagnosis?.hint,
            adaptive.formulaSummaryTex,
          ]
            .filter(Boolean)
            .join('\n');
          const casioKeys = extractCasioKeysFromText(hintBlob);
          return casioKeys.length > 0 ? (
            <CasioGuideButton keys={casioKeys} guideTitle={questionLabel || `Câu #${questionId}`} />
          ) : null;
        })()}
      </View>

      {showSimilar ? (
        <View style={styles.drillList}>
          {similarItems.length > 0 ? (
            similarItems.map((item, idx) => (
              <DrillItem
                key={item.variantId ? `var-${item.variantId}` : `bank-${item.questionId}-${idx}`}
                drill={item}
              />
            ))
          ) : (
            <Text style={styles.meta}>
              Chưa tìm thấy thêm câu trắc nghiệm tương tự chưa làm trong kho.
            </Text>
          )}
          {similarMeta?.notice ? <Text style={styles.meta}>{similarMeta.notice}</Text> : null}
          {loadSimilar.isError ? (
            <Text style={styles.error}>{errorMessage(loadSimilar.error)}</Text>
          ) : null}
          {similarMeta?.allowAiSimilarGen ? (
            <Pressable
              style={[styles.outlineBtn, loadSimilar.isPending && styles.btnDisabled]}
              disabled={loadSimilar.isPending}
              onPress={() => loadSimilar.mutate('ai_variant')}
            >
              <Text style={styles.outlineBtnText}>
                {loadSimilar.isPending
                  ? 'AI đang tạo biến thể…'
                  : '✨ Tạo biến thể mới tương tự câu này'}
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {showDrill ? (
        <View style={styles.drillList}>
          {adaptive.drill.map((item) => (
            <DrillItem key={item.questionId} drill={item} />
          ))}
        </View>
      ) : null}

      <SocraticChat
        questionSource={adaptive.questionSource}
        questionId={questionId}
        selectedOption={adaptive.selectedOption}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d7e6de',
    padding: 12,
    gap: 10,
  },
  qLabel: { fontSize: 13, fontWeight: '800', color: ACCENT },
  rapidCard: {
    backgroundColor: '#fff8e6',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#f0d58c',
    padding: 12,
    gap: 4,
  },
  rapidTitle: { fontSize: 14, fontWeight: '800', color: '#8a5a00' },
  rapidText: { fontSize: 13, color: '#6b4700', lineHeight: 19 },
  rapidNote: { fontSize: 12, color: '#8a5a00' },
  reasonBox: { backgroundColor: '#fdf2f2', borderRadius: 10, padding: 10, gap: 4 },
  reasonTitle: { fontSize: 13, fontWeight: '700', color: '#9b1c1c' },
  reasonText: { fontSize: 13, color: '#333', lineHeight: 19 },
  misconception: { fontSize: 12, color: '#7a2e2e', fontStyle: 'italic' },
  formulaTipBox: {
    marginTop: 6,
    backgroundColor: '#fef9c3',
    borderWidth: 1,
    borderColor: '#fde047',
    borderRadius: 8,
    padding: 8,
    gap: 2,
  },
  formulaTipTitle: { fontSize: 12.5, fontWeight: '800', color: '#713f12' },
  wrongStatement: { gap: 2, paddingLeft: 8, borderLeftWidth: 2, borderLeftColor: '#e2a4a4' },
  wrongStatementTitle: { fontSize: 13, fontWeight: '700', color: '#9b1c1c' },
  formulaBox: { backgroundColor: '#f3f8f5', borderRadius: 10, padding: 10, gap: 4 },
  formulaTitle: { fontSize: 13, fontWeight: '700', color: ACCENT },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  outlineBtn: {
    borderWidth: 1,
    borderColor: ACCENT,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  outlineBtnText: { color: ACCENT, fontSize: 13, fontWeight: '700' },
  quickAskBtn: {
    backgroundColor: '#E8F4EE',
    borderWidth: 1,
    borderColor: '#9DD0B7',
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  quickAskBtnText: { color: '#085A42', fontSize: 13, fontWeight: '800' },
  smallBtn: {
    backgroundColor: ACCENT,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignSelf: 'flex-start',
  },
  smallBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  btnDisabled: { opacity: 0.45 },
  drillList: { gap: 10 },
  drillCard: {
    borderWidth: 1,
    borderColor: CARD_BORDER,
    borderRadius: 10,
    padding: 10,
    gap: 8,
    backgroundColor: '#fafcfa',
  },
  drillCorrect: { borderColor: '#66b88e', backgroundColor: '#f1faf5' },
  drillWrong: { borderColor: '#e2a4a4', backgroundColor: '#fff6f6' },
  drillBadge: { fontSize: 12, fontWeight: '700', color: '#4d5c54' },
  drillResultBox: { gap: 4 },
  drillVerdict: { fontSize: 13, fontWeight: '800' },
  textOk: { color: '#0B6B4F' },
  textErr: { color: '#b00020' },
  socraticBox: {
    borderWidth: 1,
    borderColor: '#dbe6e0',
    borderRadius: 10,
    padding: 10,
    gap: 8,
    backgroundColor: '#f8fbf9',
  },
  socraticTitle: { fontSize: 13, fontWeight: '800', color: ACCENT },
  tutorBubble: {
    backgroundColor: '#fff',
    borderRadius: 9,
    padding: 8,
    borderWidth: 1,
    borderColor: '#e1ebe5',
    gap: 2,
  },
  studentBubble: {
    backgroundColor: '#e7f3ec',
    borderRadius: 9,
    padding: 8,
    gap: 2,
    alignSelf: 'flex-end',
    maxWidth: '90%',
  },
  bubbleRole: { fontSize: 11, fontWeight: '700', color: '#4d5c54' },
  studentText: { fontSize: 13, color: '#1a1a1a' },
  replyRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  replyInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    backgroundColor: '#fff',
    color: '#1a1a1a',
  },
  meta: { fontSize: 12, color: '#5a665e' },
  error: { fontSize: 12, color: '#c0392b' },
});

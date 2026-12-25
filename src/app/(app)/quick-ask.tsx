import { useMutation, useQuery } from '@tanstack/react-query';
import { formatInlineTexForNativeText } from '../../components/MobileInlineMathTitle';
import { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { MathContent } from '../../components/MathContent';
import { ACCENT, Card, Chip, PrimaryButton, Screen, errorMessage } from '../../components/ui';
import { getStudentDashboardBySession } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import {
  MOBILE_QUICK_ASK_MODES,
  askQuickMathTutorMobile,
  buildMobileGradeAwareStarters,
  getQuickAskStateMobile,
  type MobileQuickAskMode,
} from '../../lib/todaySyncApi';

type ChatTurn = {
  id: string;
  role: 'user' | 'assistant';
  mode?: MobileQuickAskMode;
  text: string;
  followUps?: string[];
};

export default function MobileQuickAskScreen() {
  const { token, student } = useAuth();
  const [askMode, setAskMode] = useState<MobileQuickAskMode>('step_by_step');
  const [input, setInput] = useState('');
  const [turns, setTurns] = useState<ChatTurn[]>([]);

  const dashboard = useQuery({
    queryKey: ['mobile-quick-ask-dashboard', student?.id],
    queryFn: ({ signal }) => getStudentDashboardBySession(token as string, signal),
    enabled: Boolean(token),
  });

  const profileGrade = dashboard.data?.profile?.grade ?? null;

  const stateQuery = useQuery({
    queryKey: ['mobile-quick-ask-state', student?.id, profileGrade],
    queryFn: ({ signal }) => getQuickAskStateMobile(token, profileGrade, signal),
  });

  const resolvedGrade: '10' | '11' | '12' = useMemo(() => {
    const g = stateQuery.data?.grade ?? profileGrade ?? '12';
    return g === '10' || g === '11' || g === '12' ? g : '12';
  }, [stateQuery.data?.grade, profileGrade]);

  const starters = useMemo(() => {
    const fromServer = stateQuery.data?.suggestedPrompts;
    if (fromServer && fromServer.length > 0) {
      return fromServer.map((item) => ({
        tag: item.tag || `Gợi ý đón trước +1 tuần · Toán ${resolvedGrade}`,
        prompt: item.prompt,
        mode: item.askMode ?? ('step_by_step' as MobileQuickAskMode),
      }));
    }
    return buildMobileGradeAwareStarters(resolvedGrade);
  }, [stateQuery.data?.suggestedPrompts, resolvedGrade]);

  const activeModeMeta =
    MOBILE_QUICK_ASK_MODES.find((m) => m.key === askMode) ?? MOBILE_QUICK_ASK_MODES[1]!;

  const askMut = useMutation({
    mutationFn: async (questionText: string) => {
      const history = turns.slice(-6).map((t) => ({
        role: t.role,
        content: t.text,
      }));
      return askQuickMathTutorMobile({
        prompt: questionText,
        askMode,
        gradeHint: resolvedGrade,
        sessionToken: token,
        history,
      });
    },
    onSuccess: (res, questionText) => {
      setTurns((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: 'user', mode: askMode, text: questionText },
        {
          id: `a-${Date.now() + 1}`,
          role: 'assistant',
          text: res.answerMarkdown,
          followUps: res.followUps,
        },
      ]);
      setInput('');
      void stateQuery.refetch();
    },
    onError: (err) => {
      Alert.alert('Gia sư AI đang bận', errorMessage(err));
    },
  });

  const handleSend = (overrideText?: string, overrideMode?: MobileQuickAskMode) => {
    const q = (overrideText ?? input).trim();
    if (!q || askMut.isPending) return;
    if (overrideMode) setAskMode(overrideMode);
    askMut.mutate(q);
  };

  const hint = stateQuery.data?.upcomingLessonHint;

  return (
    <Screen header keyboard>
      <Card>
        <View style={styles.topBadgeRow}>
          <Text style={styles.kicker}>💬 HỎI LIỀN GIA SƯ TOÁN · KHỐI {resolvedGrade}</Text>
          {typeof stateQuery.data?.remainingToday === 'number' ? (
            <Text style={styles.quotaBadge}>
              Còn {stateQuery.data.remainingToday}/{stateQuery.data.dailyLimit ?? 15} lượt hôm nay
            </Text>
          ) : null}
        </View>

        {hint ? (
          <View style={styles.aheadBox}>
            {typeof hint === 'string' ? (
              <Text style={styles.aheadTitle}>
                🚀 {formatInlineTexForNativeText(hint)}
              </Text>
            ) : (
              <>
                <Text style={styles.aheadTitle}>
                  🚀 Đón trước +1 tuần (Tuần {hint.weekNumber}): {typeof hint.lessonTitle === 'string' ? formatInlineTexForNativeText(hint.lessonTitle) : hint.lessonTitle}
                </Text>
                {hint.chapterTitle ? <Text style={styles.aheadSub}>{typeof hint.chapterTitle === 'string' ? formatInlineTexForNativeText(hint.chapterTitle) : hint.chapterTitle}</Text> : null}
              </>
            )}
          </View>
        ) : (
          <Text style={styles.sub}>
            Chọn đúng chế độ câu hỏi bên dưới để Gia sư giải độc lập, chính xác từng biến đổi và dò bẫy điều kiện.
          </Text>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <View style={styles.modeRow}>
            {MOBILE_QUICK_ASK_MODES.map((m) => (
              <Chip
                key={m.key}
                label={m.label}
                active={askMode === m.key}
                onPress={() => setAskMode(m.key)}
              />
            ))}
          </View>
        </ScrollView>

        {askMode === 'check_one_question' ? (
          <View style={styles.cropNotice}>
            <Text style={styles.cropNoticeText}>
              📌 Mẹo dò nháp chuẩn xác: Mỗi lượt em chỉ gửi gọn đúng 1 câu kèm dòng nháp của em. Gia sư sẽ tự giải độc lập ra đáp số trước rồi mới đối chiếu từng dòng nháp của em.
            </Text>
          </View>
        ) : null}

        <TextInput
          value={input}
          onChangeText={setInput}
          multiline
          placeholder={activeModeMeta.placeholder}
          placeholderTextColor="#9aa39c"
          style={styles.input}
        />

        <PrimaryButton
          title={askMut.isPending ? 'Gia sư đang giải từng bước…' : 'Gửi câu hỏi cho Gia sư →'}
          disabled={!input.trim() || askMut.isPending}
          onPress={() => handleSend()}
        />
      </Card>

      {turns.length === 0 ? (
        <Card>
          <Text style={styles.starterHeading}>
            ✨ Gợi ý câu hỏi sát chương trình Toán {resolvedGrade} tuần tới
          </Text>
          <View style={{ gap: 8, marginTop: 4 }}>
            {starters.map((st, idx) => (
              <Pressable
                key={idx}
                style={styles.starterCard}
                onPress={() => {
                  setAskMode(st.mode);
                  setInput(st.prompt);
                }}
              >
                <Text style={styles.starterTag}>{st.tag}</Text>
                <Text style={styles.starterPrompt}>{st.prompt}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          {turns.map((turn) => (
            <Card key={turn.id}>
              <Text style={turn.role === 'user' ? styles.userRole : styles.aiRole}>
                {turn.role === 'user' ? '🧑‍🎓 Câu hỏi của em' : '👨‍🏫 Gia sư Học Gì Học Đi'}
              </Text>
              <MathContent tex={turn.text} autoHeight />
              {turn.followUps && turn.followUps.length > 0 ? (
                <View style={styles.followRow}>
                  {turn.followUps.map((f, fi) => (
                    <Chip key={fi} label={f} onPress={() => handleSend(f)} />
                  ))}
                </View>
              ) : null}
            </Card>
          ))}
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  kicker: { fontSize: 12, fontWeight: '800', color: ACCENT },
  quotaBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1d4ed8',
    backgroundColor: '#eff6ff',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  aheadBox: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#bbf7d0',
    borderRadius: 10,
    padding: 10,
    gap: 2,
  },
  aheadTitle: { fontSize: 13, fontWeight: '800', color: '#166534' },
  aheadSub: { fontSize: 12, color: '#15803d' },
  sub: { fontSize: 13, color: '#4b5563', lineHeight: 18 },
  modeRow: { flexDirection: 'row', gap: 6, paddingVertical: 2 },
  cropNotice: {
    backgroundColor: '#fffbeb',
    borderWidth: 1,
    borderColor: '#fde68a',
    borderRadius: 10,
    padding: 10,
  },
  cropNoticeText: { fontSize: 12, color: '#92400e', lineHeight: 17 },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 84,
    textAlignVertical: 'top',
    fontSize: 15,
    color: '#1c2420',
  },
  starterHeading: { fontSize: 14, fontWeight: '800', color: '#1c2420' },
  starterCard: {
    backgroundColor: '#F7FAF8',
    borderWidth: 1,
    borderColor: '#dfe5df',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  starterTag: { fontSize: 11, fontWeight: '800', color: ACCENT },
  starterPrompt: { fontSize: 13, color: '#1c2420', lineHeight: 18 },
  userRole: { fontSize: 12, fontWeight: '800', color: '#2563eb' },
  aiRole: { fontSize: 12, fontWeight: '800', color: ACCENT },
  followRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
});

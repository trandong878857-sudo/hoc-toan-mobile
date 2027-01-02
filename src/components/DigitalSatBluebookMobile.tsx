import { themeTokensV605 } from "../lib/themeTokensV605";
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useCallback, useEffect, useRef, useState } from 'react'; import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View, Platform } from 'react-native';
import { SafeAreaView } from "react-native-safe-area-context"; import { WebView } from 'react-native-webview';
const OFFICIAL_CB_DESMOS_URL = 'https://www.desmos.com/testing/cb-sat-ap/graphing';
const LETTERS = ['A', 'B', 'C', 'D'] as const; export interface MobileSatQuestion { libQuestionId: number; moduleIndex: 1 | 2; numberInModule: number;
  questionType: 'multiple_choice' | 'short_answer'; stemTex: string; options: string[]; satDomain: string; }
export interface DigitalSatBluebookMobileProps { examId: number; examTitle: string; apiCall: (action: string, payload: Record<string, unknown>) => Promise<any>;
  renderMathText: (tex: string) => React.ReactNode; onExit: () => void; }
function formatSec(sec: number): string { const s = Math.max(0, Math.floor(sec)); const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0'); return `${mm}:${ss}`; }
function isValidSatSpr(raw: string): boolean {
  const t = raw.trim();
  if (!t) return true;
  if (t.length > (t.startsWith('-') ? 6 : 5)) return false;
  return /^-?(?:\d+(?:\.\d*)?|\.\d+|\d+\/\d+)$/.test(t) && !/\/0+$/.test(t);
}
export const DigitalSatBluebookMobile: React.FC<DigitalSatBluebookMobileProps> = ({ examId, examTitle, apiCall, renderMathText, onExit, }) => {
  const [loading, setLoading] = useState(true); const [attemptId, setAttemptId] = useState<number | null>(null);
  const [status, setStatus] = useState<'IN_MODULE_1' | 'IN_MODULE_2' | 'COMPLETED'>('IN_MODULE_1'); const [moduleIndex, setModuleIndex] = useState<1 | 2>(1);
  const [questions, setQuestions] = useState<MobileSatQuestion[]>([]); const [currentIdx, setCurrentIdx] = useState(0);
  const [draft, setDraft] = useState<Record<string, { answer: string; markedForReview?: boolean }>>({}); const draftRef = useRef(draft);
  draftRef.current = draft; const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null); const submittingRef = useRef(false); const [submitting, setSubmitting] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null); const [remainingSec, setRemainingSec] = useState(2100);
  const [showDesmosSheet, setShowDesmosSheet] = useState(false); const [showRefModal, setShowRefModal] = useState(false);
  const [reviewResult, setReviewResult] = useState<any | null>(null);
  const guestTokenRef = useRef<string>('');
  useEffect(() => { let active = true; (async () => { setLoading(true); setLoadError(null);
      try {
        let gTok = await AsyncStorage.getItem('ht_dsat_mobile_guest_token_v602').catch(() => null);
        if (!gTok || gTok.length < 12) {
          gTok = `dsatmob_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
          await AsyncStorage.setItem('ht_dsat_mobile_guest_token_v602', gTok).catch(() => undefined);
        }
        guestTokenRef.current = gTok;
        const res = await apiCall('startOrResumeSatAttempt', { examId, guestToken: gTok }); if (!active) return;
        if (res?.guestToken) { guestTokenRef.current = String(res.guestToken); void AsyncStorage.setItem('ht_dsat_mobile_guest_token_v602', guestTokenRef.current).catch(() => undefined); }
        setAttemptId(res.attemptId); setStatus(res.status);
        setModuleIndex(res.moduleIndex); setQuestions(res.questions || []); setDraft(res.draft || {}); setRemainingSec(res.remainingSec ?? 2100);
      } catch (err) { if (active) { setLoadError(err instanceof Error ? err.message : 'Không mở được phòng thi Digital SAT.'); } } finally {
        if (active) setLoading(false); } })(); return () => { active = false; }; }, [examId, apiCall]); useEffect(() => () => { if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current); }, []);
  const submitCurrentModule = useCallback(async () => {
    if (!attemptId || submittingRef.current) return;
    if (draftSaveTimerRef.current) { clearTimeout(draftSaveTimerRef.current); draftSaveTimerRef.current = null; }
    submittingRef.current = true; setSubmitting(true); try { const latestDraft = draftRef.current;
      if (moduleIndex === 1) { const res = await apiCall('submitSatModule1AndRoute', { attemptId, finalDraftMap: latestDraft, guestToken: guestTokenRef.current }); setStatus('IN_MODULE_2');
        setModuleIndex(2); setQuestions(res.questions || []); setDraft(res.draft || {}); setRemainingSec(res.remainingSec ?? 2100); setCurrentIdx(0); } else {
        const review = await apiCall('submitSatModule2AndFinish', { attemptId, finalDraftMap: latestDraft, guestToken: guestTokenRef.current }); setStatus('COMPLETED'); setReviewResult(review);
      } } catch (err) { Alert.alert('Chưa nộp được bài', err instanceof Error ? err.message : 'Kết nối gián đoạn — em bấm nộp lại nhé.',); } finally {
      submittingRef.current = false; setSubmitting(false); } }, [attemptId, moduleIndex, apiCall]); useEffect(() => {
    if (loading || status === 'COMPLETED' || !attemptId) return;
    const id = setInterval(() => { setRemainingSec((prev) => (prev <= 1 ? 0 : prev - 1)); }, 1000);
    return () => clearInterval(id);
  }, [loading, status, attemptId, moduleIndex]);
  useEffect(() => {
    if (!loading && status !== 'COMPLETED' && Boolean(attemptId) && remainingSec === 0) { void submitCurrentModule(); }
  }, [remainingSec, loading, status, attemptId, submitCurrentModule]);
  const currentQuestion = questions[currentIdx]; const qKey = currentQuestion ? String(currentQuestion.libQuestionId) : '';
  const currentAnswer = draft[qKey]?.answer ?? '';
  const answeredCount = questions.filter((q) => Boolean(draft[String(q.libQuestionId)]?.answer?.trim())).length;
  const setAnswer = (val: string) => {
    if (!qKey || status === 'COMPLETED') return;
    const next = { ...draftRef.current, [qKey]: { ...draftRef.current[qKey], answer: val } };
    draftRef.current = next; setDraft(next);
    if (attemptId) {
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
      draftSaveTimerRef.current = setTimeout(() => {
        draftSaveTimerRef.current = null;
        void apiCall('saveSatModuleDraft', { attemptId, moduleIndex, draftMap: draftRef.current, guestToken: guestTokenRef.current }).catch(() => undefined);
      }, 600);
    }
  }; if (loading) { return (
      <SafeAreaView style={styles.center}>
        <Text style={styles.loadingText}>Đang tải Phòng thi Digital SAT...</Text>
      </SafeAreaView>); }
  if (loadError) { return (<SafeAreaView style={styles.center}>
        <Text style={[styles.loadingText, { color: '#b91c1c', textAlign: 'center', paddingHorizontal: 20 }]}>
          {loadError}
        </Text>
        <Pressable style={[styles.navBtn, { marginTop: 14 }]} onPress={onExit}>
          <Text style={styles.navPrimaryText}>← Quay lại</Text>
        </Pressable>
      </SafeAreaView>); }
  return (<SafeAreaView style={styles.container}>
      { }
      <View style={styles.topBar}>
        <Pressable onPress={onExit}>
          <Text style={styles.backLink}>← Thoát</Text>
        </Pressable>
        <Text style={[styles.clock, remainingSec <= 300 && styles.clockUrgent]}>
          {status === 'COMPLETED' ? 'HOÀN TẤT' : `Mod ${moduleIndex} · ${formatSec(remainingSec)}`}
        </Text>
        <View style={styles.toolGroup}>
          <Pressable style={styles.toolBtn} onPress={() => setShowDesmosSheet(true)}>
            <Text style={styles.toolBtnText}>Desmos</Text>
          </Pressable>
          <Pressable style={styles.toolBtn} onPress={() => setShowRefModal(true)}>
            <Text style={styles.toolBtnText}>Công thức</Text>
          </Pressable>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.scrollBody}>
        {status === 'COMPLETED' && reviewResult ? (<View style={styles.scoreCard}>
            <Text style={styles.scoreLabel}>ĐIỂM DIGITAL SAT MATH</Text>
            <Text style={styles.scoreBig}>{reviewResult.scaledScore} / 800</Text>
            <Text style={styles.scoreSub}>
              Module 1: {reviewResult.module1Correct}/{reviewResult.module1Total} · Module 2 ({reviewResult.routedModule2}): {reviewResult.module2Correct}/
              {reviewResult.module2Total}
            </Text>
          </View>) : currentQuestion ? (<View style={styles.questionBox}>
            <View style={styles.qHeader}>
              <Text style={styles.qBadge}>
                Câu {currentQuestion.numberInModule} / {questions.length}
              </Text>
              <Text style={styles.domainText}>{currentQuestion.satDomain}</Text>
            </View>
            <View style={styles.stemWrap}>{renderMathText(currentQuestion.stemTex)}</View>
            {currentQuestion.questionType === 'multiple_choice' ? (<View style={styles.optionsCol}>
                {LETTERS.map((letter, idx) => { const raw = currentQuestion.options[idx] ?? ''; const selected = currentAnswer.toUpperCase() === letter;
                  return (<Pressable
                      key={letter}
                      style={[styles.optBtn, selected && styles.optBtnSelected]}
                      onPress={() => setAnswer(letter)}
                    >
                      <Text style={[styles.optLetter, selected && styles.optLetterSelected]}>
                        {letter}
                      </Text>
                      <View style={{ flex: 1 }}>
                        {renderMathText(raw.replace(/^\s*(?:\*\*|\$|\\textbf\{)?\s*[A-Da-d]\s*(?:\}|\*\*|\$)?\s*[.)]\s*(?:\*\*|\$)?\s*/, ''))}
                      </View>
                    </Pressable>); })}
              </View>) : (<View style={styles.sprWrap}>
                <Text style={styles.sprHint}>
                  Điền đáp số ngắn SPR (nhận phân số kiểu 23/4 hoặc thập phân 5.75, tối đa 5-6 ký tự):
                </Text>
                <TextInput
                  style={[styles.sprInput, !isValidSatSpr(currentAnswer) && { borderColor: '#dc2626' }]}
                  value={currentAnswer}
                  onChangeText={setAnswer}
                  maxLength={currentAnswer.trim().startsWith('-') ? 6 : 5}
                  keyboardType={Platform.OS === "ios" ? "numbers-and-punctuation" : "decimal-pad"}
                  autoCapitalize="none"
                  placeholder="Ví dụ: 23/4 hoặc 5.75"
                />
                {!isValidSatSpr(currentAnswer) ? (<Text style={{ fontSize: 12, color: '#dc2626', fontWeight: '600' }}>
                  Định dạng SPR chỉ nhận chữ số, dấu trừ đầu, dấu chấm thập phân (.) hoặc phân số tối giản (a/b).
                </Text>) : null}
              </View>)}
          </View>) : null}
      </ScrollView>
      { }
      {status !== 'COMPLETED' && (<View style={styles.bottomBar}>
          <Pressable
            style={[styles.navBtn, styles.navSecondary]}
            disabled={currentIdx === 0}
            onPress={() => setCurrentIdx((i) => Math.max(0, i - 1))}
          >
            <Text style={styles.navSecondaryText}>Câu trước</Text>
          </Pressable>
          <Text style={styles.progressLabel} numberOfLines={1}>{answeredCount}/{questions.length} đã làm · {examTitle}</Text>
          {currentIdx < questions.length - 1 ? (<Pressable
              style={styles.navBtn}
              onPress={() => setCurrentIdx((i) => i + 1)}
            >
              <Text style={styles.navPrimaryText}>Câu tiếp</Text>
            </Pressable>) : (<Pressable
              style={[styles.navBtn, { backgroundColor: '#15803d', opacity: submitting ? 0.6 : 1 }]}
              disabled={submitting}
              onPress={() => void submitCurrentModule()}
            >
              <Text style={styles.navPrimaryText}>
                {submitting ? 'Đang nộp…' : moduleIndex === 1 ? 'Nộp Mod 1' : 'Nộp bài'}
              </Text>
            </Pressable>)}
        </View>)}
      { }
      <Modal visible={showDesmosSheet} animationType="slide" transparent onRequestClose={() => setShowDesmosSheet(false)}>
        <View style={styles.sheetBackdrop}>
          <View style={styles.sheetContainer}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Máy tính đồ thị Desmos (SAT Math)</Text>
              <Pressable onPress={() => setShowDesmosSheet(false)}>
                <Text style={styles.closeBtn}>Thu gọn ✕</Text>
              </Pressable>
            </View>
            <WebView
              source={{ uri: OFFICIAL_CB_DESMOS_URL }}
              style={{ flex: 1 }}
              javaScriptEnabled
              domStorageEnabled
            />
          </View>
        </View>
      </Modal>
      { }
      <Modal visible={showRefModal} animationType="fade" transparent onRequestClose={() => setShowRefModal(false)}>
        <View style={styles.sheetBackdrop}>
          <View style={[styles.sheetContainer, { height: '58%', padding: 18 }]}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Bảng công thức SAT Math</Text>
              <Pressable onPress={() => setShowRefModal(false)}>
                <Text style={styles.closeBtn}>Đóng ✕</Text>
              </Pressable>
            </View>
            <ScrollView style={{ marginTop: 12 }}>
              <Text style={styles.refLine}>• Hình tròn: A = πr² | C = 2πr</Text>
              <Text style={styles.refLine}>• Tam giác: A = ½bh | Pythagoras: c² = a² + b²</Text>
              <Text style={styles.refLine}>• Tam giác 30°–60°–90°: cạnh x, x√3, 2x</Text>
              <Text style={styles.refLine}>• Tam giác 45°–45°–90°: cạnh s, s, s√2</Text>
              <Text style={styles.refLine}>• Khối trụ: V = πr²h | Khối cầu: V = (4/3)πr³</Text>
              <Text style={styles.refLine}>• Khối nón: V = (1/3)πr²h | Chóp HCN: V = (1/3)lwh</Text>
              <Text style={styles.refLine}>• Một vòng tròn = 360° = 2π radian</Text>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>); }; const styles = StyleSheet.create({ container: { flex: 1, backgroundColor: themeTokensV605.bgSubtle },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' }, loadingText: { fontSize: 15, fontWeight: '600', color: themeTokensV605.textPrimary }, topBar: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: "wrap" as const, backgroundColor: '#1e293b', paddingHorizontal: 14, paddingVertical: 10, },
  backLink: { color: '#cbd5e1', fontSize: 13, fontWeight: '600' }, clock: { color: '#f8fafc', fontSize: 15, fontWeight: '700' },
  clockUrgent: { color: '#fca5a5' }, toolGroup: { flexDirection: 'row', gap: 6 }, toolBtn: { backgroundColor: '#2563eb', paddingHorizontal: 10,
    paddingVertical: 5, borderRadius: 6, }, toolBtnText: { color: '#ffffff', fontSize: 12, fontWeight: '700' }, scrollBody: { padding: 16 }, questionBox: {
    backgroundColor: themeTokensV605.bgSurface, borderRadius: 12, padding: 16, borderWidth: 1, borderColor: '#e2e8f0', }, qHeader: { flexDirection: 'row',
    justifyContent: 'space-between', flexWrap: "wrap" as const, marginBottom: 12, }, qBadge: { fontWeight: '700', fontSize: 14, color: themeTokensV605.textPrimary },
  domainText: { fontSize: 12, color: '#475569' }, stemWrap: { marginBottom: 16 }, optionsCol: { gap: 10 }, optBtn: { flexDirection: 'row', alignItems: 'center',
    gap: 12, padding: 12, borderRadius: 10, borderWidth: 1.5, borderColor: '#94a3b8', }, optBtnSelected: { borderColor: '#1d4ed8', backgroundColor: themeTokensV605.bgBlueSoft },
  optLetter: { fontWeight: '700', fontSize: 14, color: themeTokensV605.textSecondary }, optLetterSelected: { color: '#1d4ed8' }, sprWrap: { marginTop: 8, gap: 8 },
  sprHint: { fontSize: 13, color: '#475569', lineHeight: 19 }, sprInput: { height: 46, borderWidth: 2, borderColor: '#334155', borderRadius: 8,
    paddingHorizontal: 12, fontSize: 18, fontWeight: '600', }, bottomBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: "wrap" as const,
    paddingHorizontal: 14, paddingVertical: 10, backgroundColor: themeTokensV605.bgSurface, borderTopWidth: 1, borderTopColor: '#cbd5e1', },
  progressLabel: { fontSize: 12, color: '#475569', maxWidth: '42%' }, navBtn: { backgroundColor: '#1d4ed8', paddingHorizontal: 16, paddingVertical: 9,
    borderRadius: 999, }, navSecondary: { backgroundColor: '#e2e8f0' }, navPrimaryText: { color: '#ffffff', fontWeight: '700', fontSize: 13 },
  navSecondaryText: { color: themeTokensV605.textPrimary, fontWeight: '700', fontSize: 13 }, scoreCard: { backgroundColor: '#0f172a', borderRadius: 14, padding: 20,
    alignItems: 'center', }, scoreLabel: { color: '#cbd5e1', fontSize: 12, fontWeight: '600' },
  scoreBig: { color: '#93c5fd', fontSize: 38, fontWeight: '800', marginVertical: 6 }, scoreSub: { color: '#f8fafc', fontSize: 13 }, sheetBackdrop: { flex: 1,
    backgroundColor: 'rgba(15,23,42,0.5)', justifyContent: 'flex-end', }, sheetContainer: { height: '76%', backgroundColor: themeTokensV605.bgSurface, borderTopLeftRadius: 16,
    borderTopRightRadius: 16, overflow: 'hidden', }, sheetHeader: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: "wrap" as const, alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 10, backgroundColor: '#0f172a', }, sheetTitle: { color: '#ffffff', fontWeight: '700', fontSize: 14 },
  closeBtn: { color: '#93c5fd', fontWeight: '700', fontSize: 13 }, refLine: { fontSize: 14, color: themeTokensV605.textPrimary, marginBottom: 10, lineHeight: 20 }, });
export default DigitalSatBluebookMobile;

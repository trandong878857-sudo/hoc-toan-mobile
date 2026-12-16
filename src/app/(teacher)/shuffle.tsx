import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView as RNWebView, type WebViewMessageEvent } from 'react-native-webview';
import { MathContent } from '../../components/MathContent';
import { VietQrBox } from '../../components/VietQrBox';
import {
  ACCENT,
  Card,
  Chip,
  ErrorState,
  Field,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../components/ui';
import {
  adminGrantShuffleCredits,
  analyzeDocxBase64Shuffle,
  analyzeTexShuffle,
  buildShuffleFileUrl,
  createShuffleOrder,
  getShuffleAdminOverview,
  getShuffleOrderStatus,
  getShuffleStatus,
  runDocxBase64Shuffle,
  runTexShuffle,
  saveShuffleAdminSettings,
  unlockShuffleJob,
  type ShuffleActiveOrder,
  type ShuffleAdminOverview,
  type ShuffleAnalyzeResponse,
  type ShuffleCreditPackage,
  type ShuffleRunResponse,
  type ShuffleStatusInfo,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';

const WebView = RNWebView as React.ComponentType<Record<string, unknown>>;

const MCQ_LETTERS = ['A', 'B', 'C', 'D'] as const;
const SUB_LABELS = ['a)', 'b)', 'c)', 'd)'] as const;
const PART_NUM_BY_KEY: Record<string, string> = { I: '1', II: '2', III: '3', IV: '4' };

const SAMPLE_TEX_DEMO = String.raw`\documentclass[12pt,a4paper]{article}
\usepackage[utf8]{vietnam}
\usepackage{ex_test}
% Mã đề: 305
\begin{document}
\section*{PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn.}
\begin{ex}
Cho hàm số $y = x^3 - 3x + 2$. Giá trị cực đại của hàm số bằng
\choice
  {$0$}
  {\True $4$}
  {$2$}
  {$-2$}
\end{ex}

\begin{ex}
Trong không gian $Oxyz$, mặt phẳng $(P): 2x - y + 3z - 1 = 0$ có một vectơ pháp tuyến là
\choice
  {$(2; 1; 3)$}
  {$(2; -1; -1)$}
  {\True $(2; -1; 3)$}
  {$(-2; -1; 3)$}
\end{ex}

\section*{PHẦN II. Câu trắc nghiệm đúng sai.}
\begin{ex}
Cho hàm số $f(x) = x^2 - 4x + 3$. Xét tính đúng sai của các mệnh đề sau:
\choiceTF
  {\True $f(0) = 3$}
  {Hàm số đồng biến trên khoảng $(0; 3)$}
  {Giá trị nhỏ nhất của $f(x)$ trên $\mathbb{R}$ bằng $1$}
  {\True Đồ thị hàm số cắt trục hoành tại hai điểm phân biệt}
\end{ex}

\section*{PHẦN III. Câu trắc nghiệm trả lời ngắn.}
\begin{ex}
Tìm nghiệm của phương trình $4x + 1 = 0$ (viết dưới dạng số thập phân).
\shortans{$-0{,}25$}
\end{ex}
\end{document}`;

const FILE_PICKER_HTML = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1"/></head>
<body style="margin:0;padding:0;background:transparent;overflow:hidden;">
<label style="display:flex;align-items:center;justify-content:center;height:46px;border-radius:10px;border:1.5px dashed #0B6B4F;background:#eef6f2;color:#0B6B4F;font-family:-apple-system,Roboto,sans-serif;font-size:14px;font-weight:700;cursor:pointer;">
  📂 Chọn tệp đề (.docx hoặc .tex) từ máy
  <input id="f" type="file" style="display:none"/>
</label>
<script>
document.getElementById('f').addEventListener('change', function(ev) {
  var file = ev.target.files && ev.target.files[0];
  if (!file) return;
  var name = file.name || 'de-goc';
  var lower = name.toLowerCase();
  var isTex = lower.endsWith('.tex') || lower.endsWith('.txt');
  var isDocx = lower.endsWith('.docx');
  if (!isTex && !isDocx) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ kind: 'error', name: name, size: file.size, message: '"' + name + '" — chỉ nhận tệp đề Word (.docx), LaTeX (.tex) hoặc văn bản (.txt).' }));
    ev.target.value = '';
    return;
  }
  var reader = new FileReader();
  if (isTex) {
    reader.onload = function() {
      window.ReactNativeWebView.postMessage(JSON.stringify({ kind: 'tex', name: name, size: file.size, text: String(reader.result || '') }));
    };
    reader.readAsText(file, 'utf-8');
  } else {
    reader.onload = function() {
      window.ReactNativeWebView.postMessage(JSON.stringify({ kind: 'docx', name: name, size: file.size, base64: String(reader.result || '') }));
    };
    reader.readAsDataURL(file);
  }
  ev.target.value = '';
});
</script></body></html>`;

function normalizeTruthChars(ans: string): string[] {
  const chars: string[] = [];
  for (const ch of (ans || '').toUpperCase()) {
    if (ch === 'Đ' || ch === 'D') chars.push('Đ');
    else if (ch === 'S') chars.push('S');
  }
  while (chars.length < 4) chars.push('');
  return chars.slice(0, 4);
}

function formatVnd(n: number): string {
  return `${n.toLocaleString('vi-VN')}đ`;
}

export default function TeacherShuffleScreen() {
  const { teacherAuth } = useAuth();
  const creds = useMemo(() => teacherAuth?.creds ?? {}, [teacherAuth]);

  const [mode, setMode] = useState<'docx' | 'tex'>('tex');
  const [status, setStatus] = useState<ShuffleStatusInfo | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);

  const [docxName, setDocxName] = useState('');
  const [docxBase64, setDocxBase64] = useState('');
  const [texName, setTexName] = useState('de-goc.tex');
  const [texSource, setTexSource] = useState('');
  const [texConfirmed, setTexConfirmed] = useState(false);

  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeErr, setAnalyzeErr] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<ShuffleAnalyzeResponse | null>(null);
  const [editedAnswers, setEditedAnswers] = useState<Record<string, string[]>>({});
  const [answersModified, setAnswersModified] = useState(false);
  const [expandedParts, setExpandedParts] = useState<Record<string, boolean>>({});

  const [numVersions, setNumVersions] = useState('4');
  const [examCodePrefix, setExamCodePrefix] = useState('101');
  const [customTitle, setCustomTitle] = useState('');
  const [seedInput, setSeedInput] = useState('');
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [shuffleOptions, setShuffleOptions] = useState(true);
  const [shuffleStatements, setShuffleStatements] = useState(true);
  const [pairStatements, setPairStatements] = useState(true);
  const [stripMarks, setStripMarks] = useState(true);
  const [selectedParts, setSelectedParts] = useState<Record<string, boolean>>({});

  const [shuffling, setShuffling] = useState(false);
  const [shuffleRes, setShuffleRes] = useState<ShuffleRunResponse | null>(null);
  const [jobUnlocked, setJobUnlocked] = useState(false);
  const [unlocking, setUnlocking] = useState(false);
  const [activeVerIdx, setActiveVerIdx] = useState(0);

  // Modal nạp VietQR SePay
  const [payOpen, setPayOpen] = useState(false);
  const [selectedPkgId, setSelectedPkgId] = useState('pack10');
  const [creatingOrder, setCreatingOrder] = useState(false);
  const [activeOrder, setActiveOrder] = useState<ShuffleActiveOrder | null>(null);
  const pendingUrlRef = useRef<string | null>(null);

  // Admin panel cho Owner ngay trên điện thoại
  const [adminOpen, setAdminOpen] = useState(false);
  const [adminOverview, setAdminOverview] = useState<ShuffleAdminOverview | null>(null);
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [grantEmail, setGrantEmail] = useState('');
  const [grantDelta, setGrantDelta] = useState('10');

  const refreshStatus = useCallback(async () => {
    try {
      const s = await getShuffleStatus(creds);
      setStatus(s);
      if (s.packages?.[0]) {
        setSelectedPkgId((cur) => (s.packages.some((p) => p.id === cur) ? cur : (s.packages[0]?.id ?? 'pack10')));
      }
    } catch {
      // bỏ qua lỗi tạm
    } finally {
      setLoadingStatus(false);
    }
  }, [creds]);

  useEffect(() => {
    void refreshStatus();
  }, [refreshStatus]);

  const loadAdmin = useCallback(async () => {
    if (!status?.isOwner) return;
    try {
      const ov = await getShuffleAdminOverview(creds);
      setAdminOverview(ov);
    } catch {
      // bỏ qua
    }
  }, [creds, status?.isOwner]);

  useEffect(() => {
    if (adminOpen && status?.isOwner) void loadAdmin();
  }, [adminOpen, status?.isOwner, loadAdmin]);

  const initFromAnalysis = (res: ShuffleAnalyzeResponse, isTex: boolean) => {
    const ans: Record<string, string[]> = {};
    const partsSel: Record<string, boolean> = {};
    const exp: Record<string, boolean> = {};
    for (const p of res.parts) {
      ans[p.part] = p.questions.map((q) => q.answer ?? '');
      const pNum = PART_NUM_BY_KEY[p.part] ?? p.part;
      partsSel[pNum] = p.kind !== 'essay';
      exp[p.part] = isTex;
    }
    setEditedAnswers(ans);
    setAnswersModified(false);
    setSelectedParts(partsSel);
    setExpandedParts(exp);
    setTexConfirmed(!isTex);
  };

  const handleAnalyzeTex = async (raw: string, fName: string) => {
    if (!raw.trim()) {
      Alert.alert('Thiếu nội dung LaTeX', 'Hãy chọn tệp .tex hoặc dán mã nguồn LaTeX vào ô bên dưới.');
      return;
    }
    setAnalyzing(true);
    setAnalyzeErr(null);
    setAnalysis(null);
    setShuffleRes(null);
    setJobUnlocked(false);
    try {
      const res = await analyzeTexShuffle(creds, { texSource: raw, fileName: fName });
      setAnalysis(res);
      initFromAnalysis(res, true);
    } catch (err) {
      setAnalyzeErr(errorMessage(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleAnalyzeDocx = async (b64: string, fName: string) => {
    setAnalyzing(true);
    setAnalyzeErr(null);
    setAnalysis(null);
    setShuffleRes(null);
    setJobUnlocked(false);
    try {
      const res = await analyzeDocxBase64Shuffle(creds, { fileName: fName, fileBase64: b64 });
      setAnalysis(res);
      initFromAnalysis(res, false);
    } catch (err) {
      setAnalyzeErr(errorMessage(err));
    } finally {
      setAnalyzing(false);
    }
  };

  const onPickerMessage = (ev: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(ev.nativeEvent.data) as {
        kind: 'tex' | 'docx' | 'error';
        name: string;
        size: number;
        text?: string;
        base64?: string;
        message?: string;
      };
      if (msg.kind === 'error') {
        Alert.alert('Tệp không đúng định dạng', msg.message ?? 'Chỉ nhận tệp .docx, .tex hoặc .txt.');
      } else if (msg.kind === 'tex') {
        setMode('tex');
        const txt = msg.text ?? '';
        setTexName(msg.name);
        setTexSource(txt);
        void handleAnalyzeTex(txt, msg.name);
      } else {
        setMode('docx');
        const b64 = msg.base64 ?? '';
        setDocxName(msg.name);
        setDocxBase64(b64);
        void handleAnalyzeDocx(b64, msg.name);
      }
    } catch {
      Alert.alert('Lỗi đọc tệp', 'Không đọc được tệp đã chọn từ thiết bị.');
    }
  };

  const updateAnswer = (partKey: string, qIdx: number, val: string) => {
    setEditedAnswers((prev) => {
      const next = [...(prev[partKey] ?? [])];
      next[qIdx] = val;
      return { ...prev, [partKey]: next };
    });
    setAnswersModified(true);
  };

  const toggleTfChar = (partKey: string, qIdx: number, subIdx: number) => {
    const cur = (editedAnswers[partKey] ?? [])[qIdx] ?? '';
    const chars = normalizeTruthChars(cur);
    const nextChar = (chars[subIdx] ?? 'S') === 'Đ' ? 'S' : 'Đ';
    const filled = chars.map((c, idx) => (idx === subIdx ? nextChar : c || 'S'));
    updateAnswer(partKey, qIdx, filled.join(''));
  };

  const handleRunShuffle = async () => {
    if (!analysis) return;
    if (mode === 'tex' && !texConfirmed) {
      Alert.alert('Xác nhận đáp án', 'Hãy bật công tắc xác nhận bạn đã kiểm tra đề LaTeX và khóa đáp án trước khi trộn.');
      return;
    }
    const maxAllowed = status?.maxVersionsAllowed ?? 4;
    const reqVersions = Math.max(1, Math.floor(Number(numVersions) || 1));
    if (reqVersions > maxAllowed) {
      Alert.alert(
        'Vượt số mã đề gói hiện tại',
        `Tài khoản hiện trộn tối đa ${maxAllowed} mã đề/lần. Hãy nạp gói lượt (từ 10.000đ) để mở khóa tới 50 mã đề/lần.`,
      );
      return;
    }

    const activePartNums = Object.entries(selectedParts)
      .filter(([, on]) => on)
      .map(([num]) => Number(num));

    const akPayload: Record<string, string[]> = {};
    let hasAnyKey = false;
    for (const p of analysis.parts) {
      if (p.kind === 'essay') continue;
      const arr = editedAnswers[p.part] ?? [];
      if (arr.some((v) => v.trim() !== '')) {
        akPayload[p.part] = arr.map((v) => v.trim());
        hasAnyKey = true;
      }
    }

    setShuffling(true);
    try {
      const seedVal = seedInput.trim() && /^\d+$/.test(seedInput.trim()) ? Number(seedInput.trim()) : undefined;
      const res =
        mode === 'tex'
          ? await runTexShuffle(creds, {
              texSource,
              fileName: texName,
              numVersions: reqVersions,
              seed: seedVal,
              examCodePrefix: examCodePrefix.trim() || '101',
              customTitle: customTitle.trim(),
              shuffleQuestions,
              shuffleOptions,
              shuffleStatements,
              pairStatements,
              shuffleParts: activePartNums,
              answerKey: hasAnyKey ? akPayload : null,
              stripMarks,
            })
          : await runDocxBase64Shuffle(creds, {
              fileName: docxName || 'de-goc.docx',
              fileBase64: docxBase64,
              numVersions: reqVersions,
              seed: seedVal,
              examCodePrefix: examCodePrefix.trim() || '101',
              customTitle: customTitle.trim(),
              shuffleQuestions,
              shuffleOptions,
              shuffleStatements,
              pairStatements,
              shuffleParts: activePartNums,
              answerKey: answersModified ? akPayload : null,
              stripMarks,
            });
      setShuffleRes(res);
      setJobUnlocked(Boolean(res.unlocked) || Boolean(status?.isOwner) || status?.billingEnabled === false);
      setActiveVerIdx(0);
    } catch (err) {
      Alert.alert('Trộn đề thất bại', errorMessage(err));
    } finally {
      setShuffling(false);
    }
  };

  const openPayModal = useCallback(
    async (pkgId?: string) => {
      const chosen = pkgId ?? selectedPkgId;
      setSelectedPkgId(chosen);
      setPayOpen(true);
      setCreatingOrder(true);
      setActiveOrder(null);
      try {
        const ord = await createShuffleOrder(creds, chosen);
        setActiveOrder(ord);
      } catch (err) {
        Alert.alert('Không tạo được đơn nạp lượt', errorMessage(err));
      } finally {
        setCreatingOrder(false);
      }
    },
    [creds, selectedPkgId],
  );

  const handleUnlockAndOpenUrl = async (rawPath: string) => {
    if (!shuffleRes) return;
    const isTexJob = shuffleRes.source_format === 'tex' || mode === 'tex';
    const fullUrl = buildShuffleFileUrl(rawPath, creds, isTexJob ? undefined : shuffleRes.job_id);
    if (jobUnlocked || status?.isOwner || status?.billingEnabled === false) {
      await Linking.openURL(fullUrl);
      return;
    }
    setUnlocking(true);
    try {
      const kind = isTexJob ? 'tex' : 'docx';
      const res = await unlockShuffleJob(creds, kind, shuffleRes.job_id);
      if (!res.unlocked || res.needPayment) {
        pendingUrlRef.current = fullUrl;
        void openPayModal();
        return;
      }
      setJobUnlocked(true);
      await refreshStatus();
      await Linking.openURL(fullUrl);
    } catch (err) {
      Alert.alert('Không mở khóa được bộ đề', errorMessage(err));
    } finally {
      setUnlocking(false);
    }
  };

  // Poll trạng thái thanh toán VietQR / SePay mỗi 2.5 giây
  useEffect(() => {
    if (!payOpen || !activeOrder) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const st = await getShuffleOrderStatus(creds, activeOrder.orderCode);
        if (cancelled) return;
        if (st.status === 'paid') {
          cancelled = true;
          clearInterval(timer);
          setPayOpen(false);
          setActiveOrder(null);
          await refreshStatus();
          const waiting = pendingUrlRef.current;
          pendingUrlRef.current = null;
          if (waiting && shuffleRes) {
            const kind = shuffleRes.source_format === 'tex' || mode === 'tex' ? 'tex' : 'docx';
            const ur = await unlockShuffleJob(creds, kind, shuffleRes.job_id);
            if (ur.unlocked) {
              setJobUnlocked(true);
              await refreshStatus();
              await Linking.openURL(waiting);
              return;
            }
          }
          Alert.alert('Thanh toán thành công', `Đã cộng +${activeOrder.credits} lượt tải đề trộn vào tài khoản.`);
        }
      } catch {
        // chờ lần poll tiếp theo
      }
    }, 2500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [payOpen, activeOrder, creds, refreshStatus, shuffleRes, mode]);

  const handleSaveAdmin = async () => {
    if (!adminOverview) return;
    setSavingAdmin(true);
    try {
      await saveShuffleAdminSettings(creds, adminOverview.settings);
      await refreshStatus();
      await loadAdmin();
      Alert.alert('Đã lưu cấu hình', 'Cấu hình thu phí và SePay đã áp dụng trên toàn hệ thống.');
    } catch (err) {
      Alert.alert('Không lưu được', errorMessage(err));
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleGrantCredits = async () => {
    if (!grantEmail.trim()) return;
    try {
      const res = await adminGrantShuffleCredits(creds, {
        email: grantEmail.trim(),
        delta: Number(grantDelta) || 10,
      });
      setGrantEmail('');
      await loadAdmin();
      Alert.alert('Đã cập nhật ví lượt', `${res.email} hiện có ${res.credits} lượt.`);
    } catch (err) {
      Alert.alert('Lỗi cập nhật ví lượt', errorMessage(err));
    }
  };

  const activeVersion = shuffleRes?.results[activeVerIdx] ?? null;
  const isTexResult = shuffleRes?.source_format === 'tex' || (!shuffleRes?.source_format && mode === 'tex');
  const packages: ShuffleCreditPackage[] = status?.packages ?? [
    { id: 'pack10', label: 'Gói 10 lượt', credits: 10, amountVnd: 10_000 },
    { id: 'pack30', label: 'Gói 30 lượt', credits: 30, amountVnd: 25_000 },
    { id: 'pack80', label: 'Gói 80 lượt', credits: 80, amountVnd: 50_000 },
  ];

  if (loadingStatus) {
    return (
      <Screen header>
        <LoadingState />
      </Screen>
    );
  }

  return (
    <Screen header keyboard>
      {/* Thanh ví lượt & Quyền Admin */}
      <Card>
        <View style={styles.walletRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Trộn đề Word & LaTeX</Text>
            <Text style={styles.muted}>Xem trước miễn phí 100% — mở khóa tải tốn 1 lượt/đợt trộn.</Text>
          </View>
          {status?.isOwner ? (
            <Chip label={adminOpen ? 'Đóng Admin' : '⚙ Admin'} active={adminOpen} onPress={() => setAdminOpen((v) => !v)} />
          ) : status?.billingEnabled === false ? (
            <Text style={styles.freeBadge}>Đang miễn phí</Text>
          ) : (
            <Pressable style={styles.topupBtn} onPress={() => void openPayModal()}>
              <Text style={styles.topupText}>🎟 {status?.credits ?? 0} lượt · + Nạp</Text>
            </Pressable>
          )}
        </View>
      </Card>

      {/* Bảng quản trị nhanh cho Owner trên di động */}
      {status?.isOwner && adminOpen && adminOverview ? (
        <Card>
          <SectionTitle>Quản trị Thu phí & SePay (Admin)</SectionTitle>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Bật thu phí theo lượt tải Trộn đề</Text>
            <Switch
              value={adminOverview.settings.billingEnabled}
              onValueChange={(val) =>
                setAdminOverview((p) => (p ? { ...p, settings: { ...p.settings, billingEnabled: val } } : p))
              }
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Tự động duyệt tiền vào qua SePay</Text>
            <Switch
              value={adminOverview.settings.sepayAutoEnabled !== false}
              onValueChange={(val) =>
                setAdminOverview((p) => (p ? { ...p, settings: { ...p.settings, sepayAutoEnabled: val } } : p))
              }
            />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Mở nhận đơn mua khóa học mới</Text>
            <Switch
              value={adminOverview.settings.courseSalesEnabled !== false}
              onValueChange={(val) =>
                setAdminOverview((p) => (p ? { ...p, settings: { ...p.settings, courseSalesEnabled: val } } : p))
              }
            />
          </View>
          <View style={styles.grid2}>
            <View style={{ flex: 1 }}>
              <Field
                label="Lượt Free đăng ký"
                keyboardType="number-pad"
                value={String(adminOverview.settings.freeCreditsOnSignup)}
                onChangeText={(t) =>
                  setAdminOverview((p) =>
                    p ? { ...p, settings: { ...p.settings, freeCreditsOnSignup: Number(t) || 0 } } : p,
                  )
                }
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label="Trần nick Free/IP (30d)"
                keyboardType="number-pad"
                value={String(adminOverview.settings.maxFreeAccountsPerIp30d)}
                onChangeText={(t) =>
                  setAdminOverview((p) =>
                    p ? { ...p, settings: { ...p.settings, maxFreeAccountsPerIp30d: Number(t) || 2 } } : p,
                  )
                }
              />
            </View>
          </View>
          <View style={styles.grid2}>
            <View style={{ flex: 1 }}>
              <Field
                label="Trần mã đề Free/lần"
                keyboardType="number-pad"
                value={String(adminOverview.settings.freeMaxVersions)}
                onChangeText={(t) =>
                  setAdminOverview((p) =>
                    p ? { ...p, settings: { ...p.settings, freeMaxVersions: Number(t) || 4 } } : p,
                  )
                }
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field
                label="Trần mã đề Paid/lần"
                keyboardType="number-pad"
                value={String(adminOverview.settings.paidMaxVersions)}
                onChangeText={(t) =>
                  setAdminOverview((p) =>
                    p ? { ...p, settings: { ...p.settings, paidMaxVersions: Number(t) || 50 } } : p,
                  )
                }
              />
            </View>
          </View>
          <PrimaryButton title={savingAdmin ? 'Đang lưu…' : 'Lưu cấu hình Admin'} onPress={() => void handleSaveAdmin()} disabled={savingAdmin} />

          <View style={styles.divider} />
          <Text style={styles.subHeading}>Cộng / Trừ lượt cho Giáo viên</Text>
          <Field label="Email giáo viên" autoCapitalize="none" keyboardType="email-address" value={grantEmail} onChangeText={setGrantEmail} placeholder="giaovien@gmail.com" />
          <Field label="Số lượt cộng/trừ (ví dụ 10 hoặc -5)" keyboardType="numbers-and-punctuation" value={grantDelta} onChangeText={setGrantDelta} />
          <PrimaryButton title="Cập nhật ví lượt giáo viên" onPress={() => void handleGrantCredits()} />
        </Card>
      ) : null}

      {/* Chọn chế độ Word hoặc LaTeX */}
      <View style={styles.chipRow}>
        <Chip
          label="∑ LaTeX (.tex — ex_test & Tự do)"
          active={mode === 'tex'}
          onPress={() => {
            setMode('tex');
            setAnalysis(null);
            setShuffleRes(null);
          }}
        />
        <Chip
          label="📄 Word (.docx)"
          active={mode === 'docx'}
          onPress={() => {
            setMode('docx');
            setAnalysis(null);
            setShuffleRes(null);
          }}
        />
      </View>

      {/* Bước 1: Chọn tệp từ điện thoại hoặc dán TeX */}
      <Card>
        <SectionTitle>Bước 1 · Chọn tệp đề & Kiểm tra đáp án</SectionTitle>
        <View style={styles.pickerWebViewWrap}>
          <WebView
            originWhitelist={['*']}
            source={{ html: FILE_PICKER_HTML }}
            onMessage={onPickerMessage as unknown as (e: unknown) => void}
            scrollEnabled={false}
            style={styles.pickerWebView}
          />
        </View>

        {mode === 'tex' ? (
          <View style={{ gap: 8 }}>
            <View style={styles.chipRow}>
              <Chip
                label="⚡ Nạp mẫu ex_test thử nhanh"
                active={false}
                onPress={() => {
                  setTexSource(SAMPLE_TEX_DEMO);
                  setTexName('de-mau-ex-test.tex');
                  void handleAnalyzeTex(SAMPLE_TEX_DEMO, 'de-mau-ex-test.tex');
                }}
              />
            </View>
            <TextInput
              multiline
              numberOfLines={6}
              value={texSource}
              onChangeText={setTexSource}
              placeholder="Hoặc dán trực tiếp mã nguồn LaTeX (.tex) vào đây…"
              placeholderTextColor="#9aa39c"
              style={styles.texInput}
            />
            <PrimaryButton
              title={analyzing ? 'Đang phân tích đề LaTeX…' : 'Phân tích & Xem trước đề LaTeX'}
              onPress={() => void handleAnalyzeTex(texSource, texName)}
              disabled={analyzing || !texSource.trim()}
            />
          </View>
        ) : docxName ? (
          <Text style={styles.muted}>Đã chọn tệp Word: {docxName}</Text>
        ) : (
          <Text style={styles.muted}>Bấm nút chọn tệp ở trên để nạp đề gốc .docx từ điện thoại / iCloud / Google Drive.</Text>
        )}

        {analyzeErr ? <ErrorState message={analyzeErr} /> : null}

        {analysis ? (
          <View style={{ gap: 10, marginTop: 8 }}>
            <View style={styles.statsBar}>
              <Text style={styles.statPill}>Tổng: {analysis.total_questions} câu</Text>
              <Text style={styles.statPill}>Công thức: {analysis.total_formulas ?? 0}</Text>
              <Text style={styles.statPill}>Hình/TikZ: {analysis.total_images ?? 0}</Text>
            </View>

            {analysis.warnings?.map((w, idx) => (
              <Text key={idx} style={styles.warnText}>• {w}</Text>
            ))}

            {analysis.parts.map((part) => {
              const partAns = editedAnswers[part.part] ?? [];
              const expanded = Boolean(expandedParts[part.part]);
              return (
                <View key={part.part} style={styles.partBox}>
                  <View style={styles.partHeader}>
                    <Text style={styles.subHeading}>PHẦN {part.part} ({part.count} câu)</Text>
                    <Pressable onPress={() => setExpandedParts((p) => ({ ...p, [part.part]: !expanded }))}>
                      <Text style={styles.linkText}>{expanded ? 'Thu gọn đề ▲' : 'Xem câu hỏi ▼'}</Text>
                    </Pressable>
                  </View>

                  {part.questions.map((q, qi) => {
                    const curVal = partAns[qi] ?? '';
                    return (
                      <View key={q.index} style={styles.qRow}>
                        <View style={styles.qAnswerLine}>
                          <Text style={styles.qLabel}>Câu {q.index}:</Text>
                          {part.kind === 'mcq' ? (
                            <View style={styles.optBtns}>
                              {MCQ_LETTERS.map((lt) => {
                                const active = curVal.toUpperCase() === lt;
                                return (
                                  <Pressable
                                    key={lt}
                                    onPress={() => updateAnswer(part.part, qi, active ? '' : lt)}
                                    style={[styles.ansPill, active && styles.ansPillActive]}
                                  >
                                    <Text style={[styles.ansPillText, active && styles.ansPillTextActive]}>{lt}</Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          ) : part.kind === 'truefalse' ? (
                            <View style={styles.optBtns}>
                              {SUB_LABELS.map((lb, si) => {
                                const ch = normalizeTruthChars(curVal)[si] ?? '';
                                return (
                                  <Pressable
                                    key={lb}
                                    onPress={() => toggleTfChar(part.part, qi, si)}
                                    style={[styles.ansPill, ch === 'Đ' && styles.ansPillActive]}
                                  >
                                    <Text style={[styles.ansPillText, ch === 'Đ' && styles.ansPillTextActive]}>
                                      {lb[0]}:{ch || '?'}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </View>
                          ) : part.kind === 'short' ? (
                            <TextInput
                              value={curVal}
                              onChangeText={(t) => updateAnswer(part.part, qi, t)}
                              placeholder="Đáp số…"
                              style={styles.shortInput}
                            />
                          ) : (
                            <Text style={styles.muted}>Tự luận</Text>
                          )}
                        </View>
                        {expanded && q.stem ? (
                          <View style={{ marginTop: 4 }}>
                            <MathContent tex={q.stem} autoHeight />
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                </View>
              );
            })}

            {mode === 'tex' ? (
              <View style={styles.switchRow}>
                <Text style={[styles.switchLabel, { fontWeight: '700' }]}>
                  Tôi đã xem trước đề LaTeX và xác nhận đáp án chính xác
                </Text>
                <Switch value={texConfirmed} onValueChange={setTexConfirmed} />
              </View>
            ) : null}
          </View>
        ) : null}
      </Card>

      {/* Bước 2: Cấu hình trộn */}
      {analysis ? (
        <Card>
          <SectionTitle>Bước 2 · Cấu hình & Gửi máy trộn</SectionTitle>
          <View style={styles.grid2}>
            <View style={{ flex: 1 }}>
              <Field
                label={`Số mã đề (tối đa ${status?.maxVersionsAllowed ?? 4})`}
                keyboardType="number-pad"
                value={numVersions}
                onChangeText={setNumVersions}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Mã đề bắt đầu" value={examCodePrefix} onChangeText={setExamCodePrefix} placeholder="101" />
            </View>
          </View>
          <Field label="Tiêu đề đầu trang (tùy chọn)" value={customTitle} onChangeText={setCustomTitle} placeholder="Để trống nếu giữ nguyên khung gốc" />
          <Field label="Seed tái lập (tùy chọn)" keyboardType="number-pad" value={seedInput} onChangeText={setSeedInput} placeholder="Để trống = ngẫu nhiên" />

          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Trộn thứ tự câu hỏi trong từng phần</Text>
            <Switch value={shuffleQuestions} onValueChange={setShuffleQuestions} />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Trộn phương án A, B, C, D (Phần I)</Text>
            <Switch value={shuffleOptions} onValueChange={setShuffleOptions} />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Trộn mệnh đề Đúng/Sai a–d (Phần II)</Text>
            <Switch value={shuffleStatements} onValueChange={setShuffleStatements} />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Giữ cặp logic (a,b) và (c,d) ở Phần II</Text>
            <Switch value={pairStatements} disabled={!shuffleStatements} onValueChange={setPairStatements} />
          </View>
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>Xóa dấu đáp án trên đề in học sinh</Text>
            <Switch value={stripMarks} onValueChange={setStripMarks} />
          </View>

          <Text style={styles.subHeading}>Chọn phần cần trộn:</Text>
          <View style={styles.chipRow}>
            {analysis.parts.map((p) => {
              const pNum = PART_NUM_BY_KEY[p.part] ?? p.part;
              const on = Boolean(selectedParts[pNum]);
              return (
                <Chip
                  key={p.part}
                  label={`Phần ${p.part}`}
                  active={on}
                  onPress={() => setSelectedParts((prev) => ({ ...prev, [pNum]: !on }))}
                />
              );
            })}
          </View>

          <PrimaryButton
            title={shuffling ? 'Đang trộn đề…' : 'Gửi máy trộn (Miễn phí xem trước)'}
            onPress={() => void handleRunShuffle()}
            disabled={shuffling || analyzing || (mode === 'tex' && !texConfirmed)}
          />
        </Card>
      ) : null}

      {/* Bước 3: Xem trước & Tải xuống */}
      {shuffleRes && activeVersion ? (
        <Card>
          <SectionTitle>Bước 3 · Xem trước & Mở khóa Tải xuống</SectionTitle>
          <Text style={styles.muted}>
            {jobUnlocked
              ? '✓ Đã mở khóa toàn bộ tệp của đợt trộn này.'
              : 'Đang xem trước miễn phí — bấm tải xuống sẽ dùng 1 lượt cho trọn bộ.'}
          </Text>

          {shuffleRes.zip ? (
            <PrimaryButton
              title={
                jobUnlocked || status?.isOwner || status?.billingEnabled === false
                  ? `⬇ Tải trọn bộ ${shuffleRes.count} mã đề (.zip)`
                  : (status?.credits ?? 0) > 0
                    ? '🔓 Mở khóa & Tải trọn bộ (.zip) — 1 lượt'
                    : '💳 Nạp 10.000đ Mở khóa & Tải trọn bộ (.zip)'
              }
              onPress={() => void handleUnlockAndOpenUrl(shuffleRes.zip ?? '')}
              disabled={unlocking}
            />
          ) : null}

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {shuffleRes.results.map((ver, idx) => (
              <Chip
                key={ver.exam_code ?? idx}
                label={`Mã ${ver.exam_code ?? idx + 1}`}
                active={idx === activeVerIdx}
                onPress={() => setActiveVerIdx(idx)}
              />
            ))}
          </ScrollView>

          <View style={styles.chipRow}>
            {isTexResult ? (
              <>
                {activeVersion.files.exam_tex ? (
                  <Chip label="∑ Đề (.tex)" active={false} onPress={() => void handleUnlockAndOpenUrl(activeVersion.files.exam_tex ?? '')} />
                ) : null}
                {activeVersion.files.exam_docx ? (
                  <Chip label="📄 Đề (.docx)" active={false} onPress={() => void handleUnlockAndOpenUrl(activeVersion.files.exam_docx ?? '')} />
                ) : null}
                {activeVersion.files.answer_key_docx ? (
                  <Chip label="🔑 Đáp án (.docx)" active={false} onPress={() => void handleUnlockAndOpenUrl(activeVersion.files.answer_key_docx ?? '')} />
                ) : null}
              </>
            ) : (
              <>
                {activeVersion.files.exam ? (
                  <Chip label="📄 Đề (.docx)" active={false} onPress={() => void handleUnlockAndOpenUrl(activeVersion.files.exam ?? '')} />
                ) : null}
                {activeVersion.files.answer_key ? (
                  <Chip label="🔑 Đáp án (.docx)" active={false} onPress={() => void handleUnlockAndOpenUrl(activeVersion.files.answer_key ?? '')} />
                ) : null}
              </>
            )}
            <Chip label="📊 Đối chiếu (.csv)" active={false} onPress={() => void handleUnlockAndOpenUrl(activeVersion.files.mapping_csv)} />
          </View>

          {/* Xem nhanh thứ tự đảo câu & đáp án */}
          {activeVersion.parts.map((p) => (
            <View key={p.part} style={styles.partBox}>
              <Text style={styles.subHeading}>PHẦN {p.part}</Text>
              {p.questions.map((q) => (
                <View key={q.index} style={styles.previewRow}>
                  <Text style={styles.qLabel}>
                    Câu {q.index} (gốc Câu {q.orig_index}) · Đáp án: {jobUnlocked || status?.isOwner ? q.answer || '-' : '🔒'}
                  </Text>
                  {q.stem ? <MathContent tex={q.stem} autoHeight /> : null}
                </View>
              ))}
            </View>
          ))}
        </Card>
      ) : null}

      {/* Hộp thoại quét VietQR nạp lượt tự động qua SePay */}
      <Modal visible={payOpen} animationType="slide" transparent onRequestClose={() => setPayOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <View style={styles.partHeader}>
              <Text style={styles.title}>Nạp lượt tải đề trộn</Text>
              <Pressable onPress={() => setPayOpen(false)}>
                <Text style={styles.linkText}>Đóng</Text>
              </Pressable>
            </View>

            <View style={styles.chipRow}>
              {packages.map((pkg) => (
                <Chip
                  key={pkg.id}
                  label={`+${pkg.credits} lượt (${formatVnd(pkg.amountVnd)})`}
                  active={pkg.id === selectedPkgId}
                  onPress={() => void openPayModal(pkg.id)}
                />
              ))}
            </View>

            {creatingOrder ? (
              <LoadingState />
            ) : activeOrder ? (
              <View style={{ gap: 8, alignItems: 'center' }}>
                <VietQrBox payload={activeOrder.qrPayload} size={196} />
                <Text style={styles.bankLine}>
                  {activeOrder.bankName} · STK: <Text style={styles.monoBold} selectable>{activeOrder.accountNumber}</Text>
                </Text>
                <Text style={styles.bankLine}>
                  Chủ TK: <Text style={{ fontWeight: '700' }}>{activeOrder.accountHolder}</Text> · Số tiền:{' '}
                  <Text style={{ fontWeight: '800', color: ACCENT }}>{formatVnd(activeOrder.amountVnd)}</Text>
                </Text>
                <Text style={styles.bankLine}>
                  Nội dung CK bắt buộc: <Text style={styles.orderCodeBadge} selectable>{activeOrder.orderCode}</Text>
                </Text>
                <Text style={styles.sepayNote}>
                  {activeOrder.sepayConfigured
                    ? '⏳ Đang chờ ngân hàng xác nhận tự động qua SePay (3–5 giây sau khi chuyển khoản, ứng dụng tự mở khóa và tải bộ đề ngay).'
                    : 'Sau khi chuyển khoản đúng mã đơn trên, quản trị viên sẽ xác nhận cộng lượt cho bạn.'}
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  walletRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontSize: 18, fontWeight: '800', color: '#1c2420' },
  subHeading: { fontSize: 14, fontWeight: '700', color: '#1c2420' },
  muted: { fontSize: 13, color: '#5a665e' },
  freeBadge: { fontSize: 12, fontWeight: '700', color: ACCENT, backgroundColor: '#e3efe9', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  topupBtn: { backgroundColor: ACCENT, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  topupText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pickerWebViewWrap: { height: 50, width: '100%', overflow: 'hidden', borderRadius: 10 },
  pickerWebView: { flex: 1, backgroundColor: 'transparent' },
  texInput: {
    minHeight: 120,
    backgroundColor: '#f8faf8',
    borderWidth: 1,
    borderColor: '#c9d4ca',
    borderRadius: 10,
    padding: 10,
    fontSize: 13,
    color: '#1c2420',
    textAlignVertical: 'top',
  },
  statsBar: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  statPill: { backgroundColor: '#eef3ef', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, fontSize: 12, fontWeight: '700', color: '#1c2420' },
  warnText: { fontSize: 12.5, color: '#b45309' },
  partBox: { borderTopWidth: 1, borderTopColor: '#dfe5df', paddingTop: 10, gap: 8 },
  partHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  linkText: { fontSize: 13, fontWeight: '700', color: ACCENT },
  qRow: { backgroundColor: '#f8faf8', padding: 8, borderRadius: 8 },
  qAnswerLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  qLabel: { fontSize: 13, fontWeight: '700', color: '#1c2420' },
  optBtns: { flexDirection: 'row', gap: 6 },
  ansPill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 6, borderWidth: 1, borderColor: '#c9d4ca', backgroundColor: '#fff' },
  ansPillActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  ansPillText: { fontSize: 12, fontWeight: '700', color: '#1c2420' },
  ansPillTextActive: { color: '#fff' },
  shortInput: { flex: 1, minWidth: 100, backgroundColor: '#fff', borderWidth: 1, borderColor: '#c9d4ca', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, fontSize: 13, fontWeight: '700', color: '#1c2420' },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingVertical: 4 },
  switchLabel: { flex: 1, fontSize: 13.5, color: '#1c2420' },
  grid2: { flexDirection: 'row', gap: 10 },
  divider: { height: 1, backgroundColor: '#dfe5df', marginVertical: 6 },
  previewRow: { backgroundColor: '#f8faf8', padding: 8, borderRadius: 8, gap: 4 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 16, padding: 18, gap: 12 },
  bankLine: { fontSize: 13.5, color: '#1c2420', textAlign: 'center' },
  monoBold: { fontWeight: '800', color: '#1c2420' },
  orderCodeBadge: { fontWeight: '800', color: ACCENT, fontSize: 15 },
  sepayNote: { fontSize: 12.5, color: '#5a665e', textAlign: 'center', backgroundColor: '#f4f6f4', padding: 10, borderRadius: 8 },
});

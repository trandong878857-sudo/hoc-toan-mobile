import AsyncStorage from '@react-native-async-storage/async-storage';
import { formatInlineTexForNativeText } from './MobileInlineMathTitle';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  listCasioSkills,
  unlockCasioSkillForToday,
  type CasioAccessTier,
  type CasioSkillItem,
  type CasioTwinVideoItem,
  type StudentReviewHubResponse,
} from '../lib/api';
import {
  highlightCasioKeys,
  openCasioSheet,
  useCasioEnabled,
  type CasioModel,
} from '../lib/casioControl';
import { formatMathPlainLabel, MathContent } from './MathContent';
import { ACCENT } from './PrimaryButton';
import { ShareFrameButton } from './ShareFrameButton';
import { VideoPlayer } from './VideoPlayer';

const PREFERRED_MODEL_KEY = 'ht-preferred-casio-model';

/**
 * Tách chuỗi hướng dẫn bấm máy (`stepsTex`) theo mũi tên \to / → / -> thành từng dòng
 * gồm các chip ngắn gọn, tự động xuống dòng trên màn hình điện thoại (không tràn ngang).
 */
export function splitCasioStepsIntoLines(stepsTex: string): string[][] {
  const raw = String(stepsTex ?? '').replace(/\r\n/g, '\n').trim();
  if (!raw) return [];

  const unwrapped = raw.replace(/\$([^$]+)\$/g, (whole, inner: string) => {
    const hasArrow = /\\(?:long)?rightarrow\b|\\to\b|→|->/.test(inner);
    if (!hasArrow || /\\lim\b/.test(inner)) return whole;
    const arrowCount = (inner.match(/\\(?:long)?rightarrow\b|\\to\b|→|->/g) ?? []).length;
    const looksLikeKeyChain =
      arrowCount >= 2 ||
      /^\s*(?:\\text\{)?\s*(?:MENU|HOME|SHIFT|OPTN|TOOLS|ALPHA|CALC|AC|EXE|STAT|EQN|TABLE|VECTOR|Vct|Bước)\b/i.test(inner);
    if (!looksLikeKeyChain) return whole;
    return inner
      .replace(/\\text\{([^{}]*)\}/g, '$1')
      .replace(/\\(?:long)?rightarrow\b|\\to\b|-->|->/g, ' → ');
  });

  const lineSplit = unwrapped
    .replace(/([.;])\s+(?=Bước\s*\d+)/gi, '$1\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const splitLineOnArrows = (line: string): string[] => {
    const tokens: string[] = [];
    let buf = '';
    let inMath = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]!;
      if (ch === '$' && (i === 0 || line[i - 1] !== '\\')) {
        inMath = !inMath;
        buf += ch;
        continue;
      }
      if (!inMath) {
        const rest = line.slice(i);
        const arrowMatch = /^(?:\\longrightarrow\b|\\rightarrow\b|\\to\b|→|-->|->)/.exec(rest);
        if (arrowMatch) {
          if (buf.trim()) tokens.push(buf.trim());
          buf = '';
          i += arrowMatch[0].length - 1;
          continue;
        }
      }
      buf += ch;
    }
    if (buf.trim()) tokens.push(buf.trim());
    return tokens
      .map((tok) =>
        tok
          .replace(/^`+|`+$/g, '')
          .replace(/`([^`\n]+)`/g, '$1')
          .replace(/^[,;·]+\s*/, '')
          .trim(),
      )
      .filter(Boolean);
  };

  return lineSplit.map(splitLineOnArrows).filter((line) => line.length > 0);
}

function cleanStepTokenForNative(token: string): string {
  return token
    .replace(/\$/g, '')
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\\mathrm\{([^{}]*)\}/g, '$1')
    .replace(/\\operatorname\{([^{}]*)\}/g, '$1')
    .replace(/\\cdot/g, '·')
    .replace(/\\times/g, '×')
    .replace(/\\div/g, '÷')
    .replace(/\\le\b/g, '≤')
    .replace(/\\ge\b/g, '≥')
    .replace(/\\ne\b/g, '≠')
    .replace(/\\pm\b/g, '±')
    .replace(/\\Leftrightarrow/g, '⇔')
    .replace(/\\Rightarrow/g, '⇒')
    .replace(/\\to\b/g, '→')
    .replace(/\\sigma_x/g, 'σx')
    .replace(/\\bar\{x\}/g, 'x̄')
    .replace(/\\sqrt\{([^{}]*)\}/g, '√($1)')
    .replace(/\\d?frac\{([^{}]*)\}\{([^{}]*)\}/g, '($1)/($2)')
    .replace(/\\left|\\right/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function CasioStepsChips({
  stepsTex,
  label,
}: {
  stepsTex: string;
  label?: string;
}) {
  const lines = useMemo(() => splitCasioStepsIntoLines(stepsTex), [stepsTex]);
  if (!lines.length) return null;

  return (
    <View style={styles.stepsBox}>
      {label ? <Text style={styles.stepsHeading}>{label}:</Text> : null}
      <View style={{ gap: 6 }}>
        {lines.map((tokens, lineIdx) => (
          <View key={lineIdx} style={styles.stepsFlow}>
            {tokens.map((tok, tokIdx) => (
              <Fragment key={`${lineIdx}-${tokIdx}`}>
                {tokIdx > 0 ? <Text style={styles.stepArrow}>→</Text> : null}
                <View style={styles.stepChip}>
                  <Text style={styles.stepChipText}>{cleanStepTokenForNative(tok)}</Text>
                </View>
              </Fragment>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

function parseSkillCalculators(skill: CasioSkillItem): {
  steps580: string;
  steps880: string;
  keys580: string[];
  keys880: string[];
  video580Url: string | null;
  video880Url: string | null;
} {
  let calc: Record<string, { stepsTex?: unknown; keys?: unknown; videoUrl?: unknown } | null> = {};
  if (skill.calculatorsJson) {
    try {
      const parsed: unknown = JSON.parse(skill.calculatorsJson);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        calc = parsed as typeof calc;
      }
    } catch {
      // ignore malformed calculatorsJson
    }
  }
  const v580 = typeof calc.fx580vnx?.videoUrl === 'string' && calc.fx580vnx.videoUrl.trim()
    ? calc.fx580vnx.videoUrl.trim()
    : (skill.videoUrl || null);
  const v880 = typeof calc.fx880btg?.videoUrl === 'string' && calc.fx880btg.videoUrl.trim()
    ? calc.fx880btg.videoUrl.trim()
    : null;
  const steps580 = typeof calc.fx580vnx?.stepsTex === 'string' && calc.fx580vnx.stepsTex.trim()
    ? calc.fx580vnx.stepsTex.trim()
    : skill.steps580Tex;
  const steps880 = typeof calc.fx880btg?.stepsTex === 'string' && calc.fx880btg.stepsTex.trim()
    ? calc.fx880btg.stepsTex.trim()
    : skill.steps880Tex;
  const keys580 = Array.isArray(calc.fx580vnx?.keys) && calc.fx580vnx.keys.length
    ? calc.fx580vnx.keys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
    : skill.keys580;
  const keys880 = Array.isArray(calc.fx880btg?.keys) && calc.fx880btg.keys.length
    ? calc.fx880btg.keys.filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
    : skill.keys880;
  return { steps580, steps880, keys580, keys880, video580Url: v580, video880Url: v880 };
}

/**
 * Dải tham chiếu gọn dưới lời giải câu hỏi thi/luyện:
 * "🧮 Cách bấm máy nhanh dạng này: [Tên Bài tập nền SGK] →"
 * Bấm mở modal tại chỗ không rời bài làm, kèm chuyển 580/880, video và nút sáng phím máy ảo.
 */
export function CasioSkillReferenceStrip({ skillCodes }: { skillCodes?: string[] }) {
  const casioVisible = useCasioEnabled();
  const normalized = useMemo(
    () => (skillCodes ?? []).map((c) => c.trim().toLowerCase()).filter(Boolean),
    [skillCodes],
  );
  const catalog = useQuery({
    queryKey: ['casioSkillsCatalog'],
    queryFn: ({ signal }) => listCasioSkills({}, signal),
    staleTime: 120_000,
    enabled: casioVisible && normalized.length > 0,
  });

  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [model, setModel] = useState<CasioModel>('580');

  const matchedSkills = useMemo(() => {
    const all = catalog.data?.skills ?? [];
    if (!all.length || !normalized.length) return [];
    const byCode = new Map(all.map((s) => [s.code.toLowerCase(), s]));
    return normalized
      .map((c) => byCode.get(c))
      .filter((s): s is CasioSkillItem => Boolean(s));
  }, [catalog.data?.skills, normalized]);

  if (!casioVisible || !normalized.length || !matchedSkills.length) return null;

  const activeSkill = activeCode
    ? matchedSkills.find((s) => s.code.toLowerCase() === activeCode.toLowerCase()) ?? null
    : null;
  const parsed = activeSkill ? parseSkillCalculators(activeSkill) : null;
  const activeVideoUrl = parsed
    ? (model === '580' ? (parsed.video580Url || parsed.video880Url) : (parsed.video880Url || parsed.video580Url))
    : null;
  const activeSteps = parsed
    ? (model === '580' ? (parsed.steps580 || parsed.steps880) : (parsed.steps880 || parsed.steps580))
    : '';
  const activeKeys = parsed
    ? (model === '580' ? (parsed.keys580.length ? parsed.keys580 : parsed.keys880) : (parsed.keys880.length ? parsed.keys880 : parsed.keys580))
    : [];

  return (
    <>
      <View style={styles.refStrip}>
        <Text style={styles.refStripLabel}>🧮 Cách bấm máy nhanh dạng này:</Text>
        <View style={styles.refChipsRow}>
          {matchedSkills.map((skill) => (
            <Pressable
              key={skill.code}
              accessibilityRole="button"
              onPress={() => setActiveCode(skill.code)}
              style={({ pressed }) => [styles.refChip, pressed && styles.pressed]}
            >
              <Text style={styles.refChipText}>{formatMathPlainLabel(skill.title)} →</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <Modal
        visible={Boolean(activeSkill)}
        animationType="slide"
        onRequestClose={() => setActiveCode(null)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTopic}>
                {activeSkill?.topic}{activeSkill?.badge ? ` · ${activeSkill.badge}` : ''}
              </Text>
              <Text style={styles.modalTitle}>{formatMathPlainLabel(activeSkill?.title)}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {activeSkill ? (
                <ShareFrameButton
                  type="casio"
                  slug={activeSkill.code}
                  calc={model}
                  title={activeSkill.title}
                  compact
                />
              ) : null}
              <Pressable
                accessibilityRole="button"
                onPress={() => setActiveCode(null)}
                style={styles.modalCloseBtn}
              >
                <Text style={styles.modalCloseText}>Đóng ✕</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody}>
            <View style={styles.modelSwitchRow}>
              <Text style={styles.modelSwitchLabel}>Đời máy:</Text>
              <View style={styles.modelTabs}>
                <Pressable
                  accessibilityRole="tab"
                  onPress={() => setModel('580')}
                  style={[styles.modelTab, model === '580' && styles.modelTabActive]}
                >
                  <Text style={[styles.modelTabText, model === '580' && styles.modelTabTextActive]}>
                    fx-580VN X
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  onPress={() => setModel('880')}
                  style={[styles.modelTab, model === '880' && styles.modelTabActive]}
                >
                  <Text style={[styles.modelTabText, model === '880' && styles.modelTabTextActive]}>
                    fx-880BTG
                  </Text>
                </Pressable>
              </View>
            </View>

            {activeVideoUrl ? <VideoPlayer url={activeVideoUrl} /> : null}

            {activeSkill?.promptTex ? (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionLabel}>Bài tập mẫu chuẩn SGK</Text>
                <MathContent tex={activeSkill.promptTex} autoHeight />
              </View>
            ) : null}

            <CasioStepsChips
              label={`Thao tác ${model === '580' ? 'fx-580VN X' : 'fx-880BTG'}`}
              stepsTex={activeSteps}
            />

            {activeSkill?.expectedTex ? (
              <View style={styles.answerCard}>
                <Text style={styles.answerLabel}>Đáp số:</Text>
                <MathContent tex={activeSkill.expectedTex} autoHeight />
              </View>
            ) : null}

            {activeSkill?.tipTex ? (
              <View style={styles.tipCard}>
                <Text style={styles.tipLabel}>💡 Mẹo nhớ &amp; Lưu ý SGK:</Text>
                <MathContent tex={activeSkill.tipTex} autoHeight />
              </View>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const title = activeSkill?.title ?? 'Hướng dẫn bấm máy';
                  setActiveCode(null);
                  if (activeKeys.length > 0) {
                    highlightCasioKeys(activeKeys, { model, label: title });
                  } else {
                    openCasioSheet({ model });
                  }
                }}
                style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.primaryBtnText}>✨ Hướng dẫn bấm máy {model}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setActiveCode(null);
                  openCasioSheet({ model });
                }}
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryBtnText}>🧮 Mở máy ảo tự do</Text>
              </Pressable>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </>
  );
}

/**
 * Thẻ Video bấm máy Casio song ánh (fx-580VN X & fx-880BTG) dùng trong Kho video (Học sinh & Giáo viên).
 * Phát video theo nhu cầu (bấm "▶ Xem video") để cuộn danh sách 23 cặp mượt 60fps trên điện thoại.
 */
export function CasioTwinVideoCard({ item }: { item: CasioTwinVideoItem }) {
  const defaultModel: CasioModel = item.video580Url ? '580' : '880';
  const [model, setModel] = useState<CasioModel>(defaultModel);
  const [playing, setPlaying] = useState(false);
  const [showDetail, setShowDetail] = useState(false);

  const activeUrl = model === '580' ? (item.video580Url || item.video880Url) : (item.video880Url || item.video580Url);
  const activeSteps = model === '580' ? (item.steps580Tex || item.steps880Tex) : (item.steps880Tex || item.steps580Tex);
  const activeKeys = model === '580' ? (item.keys580.length ? item.keys580 : item.keys880) : (item.keys880.length ? item.keys880 : item.keys580);
  const hasBoth = Boolean(item.video580Url && item.video880Url);

  return (
    <View style={styles.twinCard}>
      <View style={styles.twinTopRow}>
        <View style={styles.twinBadges}>
          <Text style={styles.topicPill}>{typeof item.topic === 'string' ? formatInlineTexForNativeText(item.topic) : item.topic}</Text>
          {hasBoth ? <Text style={styles.twinPill}>🎬 580 &amp; 880</Text> : null}
        </View>
        <View style={styles.modelTabs}>
          <Pressable
            accessibilityRole="tab"
            disabled={!item.video580Url}
            onPress={() => setModel('580')}
            style={[
              styles.modelTab,
              model === '580' && styles.modelTabActive,
              !item.video580Url && styles.modelTabDisabled,
            ]}
          >
            <Text style={[styles.modelTabText, model === '580' && styles.modelTabTextActive]}>580</Text>
          </Pressable>
          <Pressable
            accessibilityRole="tab"
            disabled={!item.video880Url}
            onPress={() => setModel('880')}
            style={[
              styles.modelTab,
              model === '880' && styles.modelTabActive,
              !item.video880Url && styles.modelTabDisabled,
            ]}
          >
            <Text style={[styles.modelTabText, model === '880' && styles.modelTabTextActive]}>880</Text>
          </Pressable>
        </View>
      </View>

      <Text style={styles.twinTitle}>{formatMathPlainLabel(item.title)}</Text>

      {playing && activeUrl ? (
        <View style={{ marginVertical: 4 }}>
          <VideoPlayer url={activeUrl} />
        </View>
      ) : null}

      <CasioStepsChips label={model === '580' ? 'fx-580VN X' : 'fx-880BTG'} stepsTex={activeSteps} />

      {showDetail ? (
        <View style={{ gap: 6, marginTop: 4 }}>
          {item.promptTex ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionLabel}>Đề bài mẫu</Text>
              <MathContent tex={item.promptTex} autoHeight />
            </View>
          ) : null}
          {item.expectedTex ? (
            <View style={styles.answerCard}>
              <Text style={styles.answerLabel}>Đáp số:</Text>
              <MathContent tex={item.expectedTex} autoHeight />
            </View>
          ) : null}
          {item.tipTex ? (
            <View style={styles.tipCard}>
              <Text style={styles.tipLabel}>💡 Mẹo nhớ:</Text>
              <MathContent tex={item.tipTex} autoHeight />
            </View>
          ) : null}
        </View>
      ) : null}

      <View style={styles.twinActions}>
        {activeUrl ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setPlaying((v) => !v)}
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnText}>
              {playing ? 'Ẩn video' : `▶ Xem video ${model}`}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            if (activeKeys.length > 0) {
              highlightCasioKeys(activeKeys, { model, label: item.title });
            } else {
              openCasioSheet({ model });
            }
          }}
          style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
        >
          <Text style={styles.secondaryBtnText}>✨ Bấm thử {model}</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => setShowDetail((v) => !v)}
          style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}
        >
          <Text style={styles.ghostBtnText}>{showDetail ? 'Thu gọn' : 'Đề & Đáp số'}</Text>
        </Pressable>
        <ShareFrameButton
          type="casio"
          slug={item.code}
          calc={model}
          title={item.title}
          compact
        />
      </View>
    </View>
  );
}

type BentoItemSpec = {
  id: string;
  grade: string;
  tag: string;
  title: string;
  subtitle: string;
  matchKeywords: string[];
  fallbackPrompt: string;
  fallbackSteps580: string;
  fallbackSteps880: string;
  fallbackKeys: string[];
  fallbackExpected: string;
  fallbackTip: string;
};

const MOBILE_BENTO_ITEMS: BentoItemSpec[] = [
  {
    id: 'mat-cau-4-diem',
    grade: 'Lớp 12',
    tag: 'MENU 9 · Hệ 4 ẩn',
    title: 'Mặt cầu qua 4 điểm bằng Hệ 4 ẩn',
    subtitle: 'Nhập tọa độ 4 điểm vào hệ 4 ẩn ra ngay tâm I(a;b;c) & bán kính R.',
    matchKeywords: ['mat cau', '4 diem', 'he 4 an'],
    fallbackPrompt: 'Viết phương trình mặt cầu $(S)$ đi qua 4 điểm $A(1;0;0), B(0;2;0), C(0;0;3), O(0;0;0)$.',
    fallbackSteps580: 'MENU → 9 → 1 → 4 → nhập 4 phương trình hệ số → bấm =',
    fallbackSteps880: 'HOME → Equation → Simul Equation → 4 Unknowns → nhập hệ số → bấm EXE',
    fallbackKeys: ['menu', '9', '1', '4'],
    fallbackExpected: 'Tâm $I\\left(\\dfrac{1}{2}; 1; \\dfrac{3}{2}\\right)$, $R = \\dfrac{\\sqrt{14}}{2}$.',
    fallbackTip: 'Kiểm tra điều kiện $a^2+b^2+c^2-d>0$ ngay trên MENU 1.',
  },
  {
    id: 'dao-ham-solve',
    grade: 'Lớp 11–12',
    tag: 'd/dx + SOLVE',
    title: 'Đạo hàm d/dx + SOLVE đa điểm mồi',
    subtitle: 'Tìm tiếp điểm tiếp tuyến & nghiệm đạo hàm nhanh với nhiều điểm mồi.',
    matchKeywords: ['tiep tuyen', 'd/dx', 'dao ham', 'solve'],
    fallbackPrompt: 'Cho hàm số $f(x)=x\\sqrt{x^2+3}$. Tính hệ số góc tiếp tuyến tại $x_0 = 1$.',
    fallbackSteps580: 'MENU → 1 → SHIFT → ∫ → nhập $x\\sqrt{x^2+3}$ tại $x=1$ → bấm =',
    fallbackSteps880: 'HOME → 1 → CATALOG → Phân tích hàm → Đạo hàm (d/dx) → nhập $x\\sqrt{x^2+3}, x=1$ → EXE',
    fallbackKeys: ['menu', '1', 'shift', 'input-x'],
    fallbackExpected: '$\\left.\\dfrac{\\mathrm{d}}{\\mathrm{d}x}\\left(x\\sqrt{x^2+3}\\right)\\right|_{x=1} = 2{,}5 = \\dfrac{5}{2}$',
    fallbackTip: 'Thử công thức đạo hàm ở 4 đáp án A–D bằng cách tính tại $x = 1{,}7$.',
  },
  {
    id: 'oxyz-vecto',
    grade: 'Lớp 12',
    tag: 'MENU 5 · Vector',
    title: 'Khoảng cách & Góc Oxyz bằng Vectơ',
    subtitle: 'Bấm 1 dòng ra ngay khoảng cách 2 đường chéo nhau & góc không gian.',
    matchKeywords: ['cheo nhau', 'khoang cach', 'oxyz', 'vecto'],
    fallbackPrompt: 'Tính khoảng cách giữa hai đường thẳng chéo nhau bằng tích có hướng vectơ trong Oxyz.',
    fallbackSteps580: 'MENU → 5 → tạo VctA, VctB, VctC (3D) → AC → OPTN bấm phân số tích có hướng → =',
    fallbackSteps880: 'HOME → Vector → định nghĩa VctA, VctB, VctC (3D) → TOOLS → Cross & Dot Product → EXE',
    fallbackKeys: ['menu', '5', '1', '3'],
    fallbackExpected: '$d = \\dfrac{|([\\vec{a}, \\vec{b}] \\cdot \\overrightarrow{MN})|}{|[\\vec{a}, \\vec{b}]|}$',
    fallbackTip: 'Dùng phím Abs để lấy độ dài vectơ tích có hướng và trị tuyệt đối tử số.',
  },
  {
    id: 'thong-ke-ghep-nhom',
    grade: 'Lớp 11–12',
    tag: 'MENU 6 · Freq On',
    title: 'Thống kê ghép nhóm 1 lần bấm ra Phương sai',
    subtitle: 'Bật cột Freq, nhập giá trị đại diện & tần số đọc ngay x̄, σx², σx.',
    matchKeywords: ['tk-trung-binh-phuong-sai', 'phuong sai', 'ghep nhom'],
    fallbackPrompt: 'Cho bảng ghép nhóm $[10;20):4$, $[20;30):6$, $[30;40):10$. Tính $\\bar{x}, \\sigma_x^2, \\sigma_x$.',
    fallbackSteps580: 'SHIFT → MENU → ▼ → 3 → 1 (Bật Freq) → MENU → 6 → 1 → nhập ci và ni → AC → OPTN → 2',
    fallbackSteps880: 'HOME → Statistics → 1-Variable → TOOLS → Tần số bật (On) → nhập x và Freq → EXE',
    fallbackKeys: ['shift', 'menu', 'cursor-down', '3', '1', 'menu', '6', '1'],
    fallbackExpected: '$\\bar{x}=28,\\; \\sigma_x^2=56,\\; \\sigma_x\\approx 7{,}48$.',
    fallbackTip: 'SGK GDPT 2018 dùng dòng $\\sigma_x^2$ (không lấy nhầm $s_x^2$).',
  },
  {
    id: 'verify-luong-giac',
    grade: 'Lớp 10–11',
    tag: 'CALC · Verify',
    title: 'Kiểm chứng Đúng/Sai Verify lượng giác',
    subtitle: 'Đổi Radian và dùng CALC kiểm tra tức thì mệnh đề Đúng/Sai lượng giác.',
    matchKeywords: ['verify', 'luong giac', 'kiem chung'],
    fallbackPrompt: 'Kiểm tra nhanh công thức $\\cos 2x = 2\\cos^2 x - 1$ bằng CALC ở chế độ Radian.',
    fallbackSteps580: 'SHIFT → MENU → 2 → 2 (Rad) → MENU → 1 → nhập VT - VP → CALC X=1.23 → =',
    fallbackSteps880: 'HOME → Calculate → SETTINGS → Radian → nhập VT - VP → CALC X=1.23 → EXE',
    fallbackKeys: ['shift', 'menu', '2', '2', 'menu', '1'],
    fallbackExpected: 'Hiệu hai vế $= 0$ → Mệnh đề Đúng.',
    fallbackTip: 'Kiểm tra biểu tượng chữ R (Radian) trên đỉnh màn hình trước khi bấm.',
  },
];

function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}

/**
 * Khu vực "⚡ Tuyệt kỹ Casio Thực chiến 30s — Cầm máy bấm thử ngay" cho màn hình công khai trên Mobile
 * (mở tự do không cần đăng nhập, có video 9:16 song ánh và 2 nút mở thẳng máy ảo 580 / 880).
 */
export function CasioBentoShowcase() {
  const casioVisible = useCasioEnabled();
  const [model, setModel] = useState<CasioModel>('580');
  const [previewId, setPreviewId] = useState<string | null>(null);

  const catalog = useQuery({
    queryKey: ['casioSkillsCatalog'],
    queryFn: ({ signal }) => listCasioSkills({}, signal),
    staleTime: 120_000,
    enabled: casioVisible,
  });

  const resolved = useMemo(() => {
    const all = catalog.data?.skills ?? [];
    return MOBILE_BENTO_ITEMS.map((spec) => {
      const matched = all.find((s) => {
        const hay = stripAccents(`${s.code} ${s.title} ${s.topic} ${s.badge}`);
        return spec.matchKeywords.some((kw) => hay.includes(kw));
      }) ?? null;
      const calc = matched ? parseSkillCalculators(matched) : null;
      const activeVideoUrl = calc
        ? (model === '580' ? (calc.video580Url || calc.video880Url) : (calc.video880Url || calc.video580Url))
        : null;
      const stepsTex = calc
        ? (model === '580' ? (calc.steps580 || calc.steps880) : (calc.steps880 || calc.steps580))
        : (model === '580' ? spec.fallbackSteps580 : spec.fallbackSteps880);
      const keys = calc
        ? (model === '580' ? (calc.keys580.length ? calc.keys580 : spec.fallbackKeys) : (calc.keys880.length ? calc.keys880 : spec.fallbackKeys))
        : spec.fallbackKeys;
      return {
        spec,
        matched,
        promptTex: matched?.promptTex || spec.fallbackPrompt,
        expectedTex: matched?.expectedTex || spec.fallbackExpected,
        tipTex: matched?.tipTex || spec.fallbackTip,
        stepsTex,
        keys,
        activeVideoUrl,
      };
    });
  }, [catalog.data?.skills, model]);

  if (!casioVisible) return null;

  const activePreview = previewId ? resolved.find((r) => r.spec.id === previewId) ?? null : null;

  return (
    <View style={styles.bentoWrap}>
      <View style={styles.bentoHeader}>
        <Text style={styles.bentoKicker}>⚡ MIỄN PHÍ TRẢI NGHIỆM NGAY</Text>
        <Text style={styles.bentoTitle}>Hướng dẫn Bấm máy Thực chiến 30s</Text>
        <Text style={styles.bentoSub}>
          Xem video 9:16 cho cả 2 đời máy 580 &amp; 880 và bấm thử trực tiếp ngay trên điện thoại.
        </Text>
        <View style={styles.bentoTopActions}>
          <View style={styles.modelTabs}>
            <Pressable
              accessibilityRole="tab"
              onPress={() => setModel('580')}
              style={[styles.modelTab, model === '580' && styles.modelTabActive]}
            >
              <Text style={[styles.modelTabText, model === '580' && styles.modelTabTextActive]}>fx-580VN X</Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              onPress={() => setModel('880')}
              style={[styles.modelTab, model === '880' && styles.modelTabActive]}
            >
              <Text style={[styles.modelTabText, model === '880' && styles.modelTabTextActive]}>fx-880BTG</Text>
            </Pressable>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => openCasioSheet({ model })}
            style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnText}>🧮 Mở máy ảo {model}</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.bentoScroll}>
        {resolved.map((entry) => (
          <View key={entry.spec.id} style={styles.bentoCard}>
            <View style={styles.twinTopRow}>
              <View style={styles.twinBadges}>
                <Text style={styles.topicPill}>{entry.spec.grade}</Text>
                <Text style={styles.twinPill}>⏱ ~45s</Text>
                <Text style={styles.twinPill}>{entry.spec.tag}</Text>
              </View>
              {entry.matched?.code ? (
                <ShareFrameButton
                  type="casio"
                  slug={entry.matched.code}
                  calc={model}
                  title={entry.spec.title}
                  compact
                />
              ) : null}
            </View>
            <Text style={styles.bentoCardTitle}>{entry.spec.title}</Text>
            <Text style={styles.bentoCardSub} numberOfLines={3}>{entry.spec.subtitle}</Text>
            <View style={styles.bentoCardActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setPreviewId(entry.spec.id)}
                style={({ pressed }) => [styles.primaryBtn, { flex: 1 }, pressed && styles.pressed]}
              >
                <Text style={styles.primaryBtnText}>
                  {entry.activeVideoUrl ? '▶ Video 9:16' : '👁 Xem cách bấm'}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => highlightCasioKeys(entry.keys, { model, label: entry.spec.title })}
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryBtnText}>✨ Bấm thử</Text>
              </Pressable>
            </View>
          </View>
        ))}

        {/* Ô 6: Mở trực tiếp bàn phím giả lập Casio song song */}
        <View style={[styles.bentoCard, styles.bentoLaunchpad]}>
          <View style={styles.twinBadges}>
            <Text style={styles.topicPill}>2 ĐỜI MÁY TÍNH</Text>
          </View>
          <Text style={styles.bentoCardTitle}>🧮 Máy tính cầm tay trực tiếp</Text>
          <Text style={styles.bentoCardSub}>
            Mở ngay bàn phím fx-580VN X hoặc fx-880BTG chạy trực tiếp trong ứng dụng, có rung phản hồi phím.
          </Text>
          <View style={{ gap: 6, marginTop: 'auto' }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => openCasioSheet({ model: '580' })}
              style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.primaryBtnText}>🧮 Mở máy fx-580VN X</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => openCasioSheet({ model: '880' })}
              style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryBtnText}>🧮 Mở máy fx-880BTG</Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={Boolean(activePreview)}
        animationType="slide"
        onRequestClose={() => setPreviewId(null)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTopic}>
                {activePreview?.spec.grade} · ~45s · {activePreview?.spec.tag}
              </Text>
              <Text style={styles.modalTitle}>{activePreview?.spec.title}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {activePreview?.matched?.code ? (
                <ShareFrameButton
                  type="casio"
                  slug={activePreview.matched.code}
                  calc={model}
                  title={activePreview.spec.title}
                  compact
                />
              ) : null}
              <Pressable accessibilityRole="button" onPress={() => setPreviewId(null)} style={styles.modalCloseBtn}>
                <Text style={styles.modalCloseText}>Đóng ✕</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody}>
            <View style={styles.modelSwitchRow}>
              <Text style={styles.modelSwitchLabel}>Đời máy:</Text>
              <View style={styles.modelTabs}>
                <Pressable
                  accessibilityRole="tab"
                  onPress={() => setModel('580')}
                  style={[styles.modelTab, model === '580' && styles.modelTabActive]}
                >
                  <Text style={[styles.modelTabText, model === '580' && styles.modelTabTextActive]}>fx-580VN X</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="tab"
                  onPress={() => setModel('880')}
                  style={[styles.modelTab, model === '880' && styles.modelTabActive]}
                >
                  <Text style={[styles.modelTabText, model === '880' && styles.modelTabTextActive]}>fx-880BTG</Text>
                </Pressable>
              </View>
            </View>

            {activePreview?.activeVideoUrl ? <VideoPlayer url={activePreview.activeVideoUrl} /> : null}

            {activePreview?.promptTex ? (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionLabel}>Bài tập mẫu</Text>
                <MathContent tex={activePreview.promptTex} autoHeight />
              </View>
            ) : null}

            <CasioStepsChips
              label={`Thao tác ${model === '580' ? 'fx-580VN X' : 'fx-880BTG'}`}
              stepsTex={activePreview?.stepsTex ?? ''}
            />

            {activePreview?.expectedTex ? (
              <View style={styles.answerCard}>
                <Text style={styles.answerLabel}>Đáp số:</Text>
                <MathContent tex={activePreview.expectedTex} autoHeight />
              </View>
            ) : null}

            {activePreview?.tipTex ? (
              <View style={styles.tipCard}>
                <Text style={styles.tipLabel}>💡 Mẹo nhớ:</Text>
                <MathContent tex={activePreview.tipTex} autoHeight />
              </View>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  const p = activePreview;
                  setPreviewId(null);
                  if (p) highlightCasioKeys(p.keys, { model, label: p.spec.title });
                }}
                style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.primaryBtnText}>✨ Hướng dẫn bấm máy {model}</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => {
                  setPreviewId(null);
                  openCasioSheet({ model });
                }}
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryBtnText}>🧮 Mở máy ảo tự do</Text>
              </Pressable>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

function tierBadgeMeta(tier: CasioAccessTier | undefined, unlockedToday?: boolean) {
  if (tier === 'plus') {
    return unlockedToday
      ? { label: '🎁 Đã mở hôm nay', bg: '#DCFCE7', color: '#15803D' }
      : { label: '⚡ Học Tốt Plus', bg: '#FEF3C7', color: '#B45309' };
  }
  if (tier === 'free_member') {
    return { label: '📘 Thành viên Free', bg: '#DBEAFE', color: '#1D4ED8' };
  }
  return { label: '🏠 Miễn phí', bg: '#DCFCE7', color: '#047857' };
}

/**
 * Khối "🧮 Phòng bấm máy & Video" đặt trong bản đồ tổng quan 3 mục của tab Ôn tập.
 */
export function StudentCasioVideoHub({
  studentGrade,
  searchQuery = '',
  sessionToken,
  onOpenPlus,
  defaultCollapsed = true,
}: {
  studentGrade: '10' | '11' | '12';
  searchQuery?: string;
  sessionToken?: string;
  onOpenPlus: (reason?: string) => void;
  defaultCollapsed?: boolean;
}) {
  const casioVisible = useCasioEnabled();
  const queryClient = useQueryClient();
  const [gradeFilter, setGradeFilter] = useState<'10' | '11' | '12' | 'all'>(studentGrade);
  const [model, setModelState] = useState<CasioModel>('580');
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [expandedAll, setExpandedAll] = useState(false);
  const [activeSkillCode, setActiveSkillCode] = useState<string | null>(null);

  useEffect(() => {
    setGradeFilter(studentGrade);
  }, [studentGrade]);

  useEffect(() => {
    void AsyncStorage.getItem(PREFERRED_MODEL_KEY)
      .then((val) => {
        if (val === '580' || val === '880') setModelState(val);
      })
      .catch(() => {});
  }, []);

  const setModel = (next: CasioModel) => {
    setModelState(next);
    void AsyncStorage.setItem(PREFERRED_MODEL_KEY, next).catch(() => {});
  };

  const catalog = useQuery({
    queryKey: ['studentCasioHub', sessionToken ?? ''],
    queryFn: ({ signal }) =>
      listCasioSkills({ storefrontOnly: false, sessionToken: sessionToken || undefined }, signal),
    enabled: casioVisible && Boolean(sessionToken),
    staleTime: 60_000,
  });

  const unlockMut = useMutation({
    mutationFn: (code: string) =>
      unlockCasioSkillForToday({ sessionToken: sessionToken || undefined, code }),
    onSuccess: (res) => {
      if (res.unlocked) {
        Alert.alert(
          'Đã mở bài hướng dẫn bấm máy hôm nay!',
          'Em có thể xem trọn video 580 & 880 và bật đèn dẫn phím ngay bây giờ.',
        );
        void queryClient.invalidateQueries({ queryKey: ['studentCasioHub'] });
        void queryClient.invalidateQueries({ queryKey: ['studentReviewHub'] });
      } else {
        onOpenPlus('Hôm nay em đã dùng hết lượt mở thử miễn phí bài hướng dẫn bấm máy Plus.');
      }
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('NEED_PLUS_UPGRADE')) {
        onOpenPlus('Hôm nay em đã dùng hết lượt mở thử miễn phí bài hướng dẫn bấm máy Plus.');
        return;
      }
      Alert.alert('Chưa mở được', msg);
    },
  });

  const skills = catalog.data?.skills ?? [];
  const remainingToday = catalog.data?.remainingFreeUnlocksToday ?? 0;

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return skills.filter((s) => {
      if (gradeFilter !== 'all' && s.grade && String(s.grade) !== gradeFilter) return false;
      if (!q) return true;
      return `${s.title} ${s.topic} ${s.badge} ${s.code}`.toLowerCase().includes(q);
    });
  }, [skills, gradeFilter, searchQuery]);

  if (!casioVisible) return null;
  if (!catalog.isPending && skills.length === 0) return null;

  const visibleSkills = expandedAll || searchQuery.trim() ? filtered : filtered.slice(0, 4);
  const activeSkill = activeSkillCode ? skills.find((s) => s.code === activeSkillCode) ?? null : null;
  const activeParsed = activeSkill && !activeSkill.locked ? parseSkillCalculators(activeSkill) : null;
  const activeVideoUrl = activeParsed
    ? (model === '580' ? (activeParsed.video580Url || activeParsed.video880Url) : (activeParsed.video880Url || activeParsed.video580Url))
    : null;
  const activeSteps = activeParsed
    ? (model === '580' ? (activeParsed.steps580 || activeParsed.steps880) : (activeParsed.steps880 || activeParsed.steps580))
    : '';
  const activeKeys = activeParsed
    ? (model === '580' ? (activeParsed.keys580.length ? activeParsed.keys580 : activeParsed.keys880) : (activeParsed.keys880.length ? activeParsed.keys880 : activeParsed.keys580))
    : [];

  const isExpanded = Boolean(searchQuery.trim()) || !collapsed;

  return (
    <View style={styles.hubWrap}>
      <Pressable
        style={styles.hubHead}
        accessibilityRole="button"
        onPress={() => setCollapsed((v) => !v)}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.hubTitle}>🧮 Phòng bấm máy &amp; Video</Text>
          <Text style={styles.hubSub}>
            {skills.length > 0
              ? `${skills.length} bài hướng dẫn 2 đời máy 580 & 880 · Bấm để ${isExpanded ? 'thu gọn' : 'mở xem'}`
              : 'Hướng dẫn 2 đời máy 580 & 880 kèm video minh họa'}
          </Text>
        </View>
        <Text style={styles.expandToggleText}>{isExpanded ? '▴' : '▾'}</Text>
      </Pressable>

      {isExpanded ? (
        <>
          <View style={[styles.modelTabs, { alignSelf: 'flex-start', marginBottom: 8 }]}>
            <Pressable
              accessibilityRole="tab"
              onPress={() => setModel('580')}
              style={[styles.modelTab, model === '580' && styles.modelTabActive]}
            >
              <Text style={[styles.modelTabText, model === '580' && styles.modelTabTextActive]}>fx-580VN X</Text>
            </Pressable>
            <Pressable
              accessibilityRole="tab"
              onPress={() => setModel('880')}
              style={[styles.modelTab, model === '880' && styles.modelTabActive]}
            >
              <Text style={[styles.modelTabText, model === '880' && styles.modelTabTextActive]}>fx-880BTG</Text>
            </Pressable>
          </View>

          <View style={styles.gradeFilterRow}>
            {(['10', '11', '12', 'all'] as const).map((g) => (
              <Pressable
                key={g}
                onPress={() => {
                  setGradeFilter(g);
                  setExpandedAll(false);
                }}
                style={[styles.gradeChip, gradeFilter === g && styles.gradeChipActive]}
              >
                <Text style={[styles.gradeChipText, gradeFilter === g && styles.gradeChipTextActive]}>
                  {g === 'all' ? `Tất cả (${skills.length})` : `Toán ${g}`}
                </Text>
              </Pressable>
            ))}
          </View>

          {filtered.length === 0 ? (
            <Text style={styles.hubSub}>Không có bài hướng dẫn bấm máy khớp bộ lọc hiện tại.</Text>
          ) : (
        <View style={{ gap: 8 }}>
          {visibleSkills.map((skill) => {
            const tb = tierBadgeMeta(skill.accessTier, skill.unlockedToday);
            const parsed = !skill.locked ? parseSkillCalculators(skill) : null;
            const keys = parsed
              ? (model === '580' ? (parsed.keys580.length ? parsed.keys580 : parsed.keys880) : (parsed.keys880.length ? parsed.keys880 : parsed.keys580))
              : [];
            return (
              <View key={skill.code} style={[styles.hubCard, skill.locked && styles.hubCardLocked]}>
                <View style={styles.twinTopRow}>
                  <View style={styles.twinBadges}>
                    <Text style={[styles.tierPill, { backgroundColor: tb.bg, color: tb.color }]}>
                      {tb.label}
                    </Text>
                    {skill.grade ? <Text style={styles.twinPill}>Toán {skill.grade}</Text> : null}
                    {skill.badge ? <Text style={styles.twinPill}>{typeof skill.badge === 'string' ? formatInlineTexForNativeText(skill.badge) : skill.badge}</Text> : null}
                  </View>
                  <ShareFrameButton
                    type="casio"
                    slug={skill.code}
                    calc={model}
                    title={skill.title}
                    compact
                  />
                </View>

                <Text style={styles.hubCardTitle}>{formatMathPlainLabel(skill.title)}</Text>

                {skill.locked ? (
                  <View style={styles.lockedBox}>
                    {skill.previewStepTex ? (
                      <View style={styles.previewStepBox}>
                        <Text style={styles.previewStepLabel}>Định hướng bước 1:</Text>
                        <Text style={styles.previewStepText}>{cleanStepTokenForNative(skill.previewStepTex)}</Text>
                      </View>
                    ) : null}
                    <View style={styles.twinActions}>
                      {remainingToday > 0 ? (
                        <Pressable
                          disabled={unlockMut.isPending}
                          onPress={() => unlockMut.mutate(skill.code)}
                          style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
                        >
                          <Text style={styles.primaryBtnText}>
                            {unlockMut.isPending ? 'Đang mở…' : `🎁 Mở miễn phí hôm nay (còn ${remainingToday})`}
                          </Text>
                        </Pressable>
                      ) : null}
                      <Pressable
                        onPress={() => onOpenPlus('Mở trọn bộ hướng dẫn bấm máy Thực chiến cùng Học Tốt Plus.')}
                        style={({ pressed }) => [
                          remainingToday > 0 ? styles.secondaryBtn : styles.primaryBtn,
                          pressed && styles.pressed,
                        ]}
                      >
                        <Text style={remainingToday > 0 ? styles.secondaryBtnText : styles.primaryBtnText}>
                          ⚡ Mở khóa Plus
                        </Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <View style={styles.twinActions}>
                    <Pressable
                      onPress={() => setActiveSkillCode(skill.code)}
                      style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.primaryBtnText}>▶ Xem video &amp; cách bấm</Text>
                    </Pressable>
                    <Pressable
                      onPress={() => {
                        if (keys.length > 0) {
                          highlightCasioKeys(keys, { model, label: skill.title });
                        } else {
                          openCasioSheet({ model });
                        }
                      }}
                      style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.secondaryBtnText}>✨ Bấm thử {model}</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      {!searchQuery.trim() && filtered.length > 4 ? (
        <Pressable onPress={() => setExpandedAll((v) => !v)} style={styles.expandToggleBtn}>
          <Text style={styles.expandToggleText}>
            {expandedAll ? 'Thu gọn bớt ▴' : `Xem tất cả ${filtered.length} bài hướng dẫn bấm máy ▾`}
          </Text>
        </Pressable>
      ) : null}
        </>
      ) : null}

      <Modal
        visible={Boolean(activeSkill)}
        animationType="slide"
        onRequestClose={() => setActiveSkillCode(null)}
      >
        <SafeAreaView style={styles.modalSafe}>
          <View style={styles.modalHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.modalTopic}>
                {activeSkill?.topic}{activeSkill?.badge ? ` · ${activeSkill.badge}` : ''}
              </Text>
              <Text style={styles.modalTitle}>{formatMathPlainLabel(activeSkill?.title)}</Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              {activeSkill ? (
                <ShareFrameButton
                  type="casio"
                  slug={activeSkill.code}
                  calc={model}
                  title={activeSkill.title}
                  compact
                />
              ) : null}
              <Pressable onPress={() => setActiveSkillCode(null)} style={styles.modalCloseBtn}>
                <Text style={styles.modalCloseText}>Đóng ✕</Text>
              </Pressable>
            </View>
          </View>

          <ScrollView contentContainerStyle={styles.modalBody}>
            <View style={styles.modelSwitchRow}>
              <Text style={styles.modelSwitchLabel}>Đời máy:</Text>
              <View style={styles.modelTabs}>
                <Pressable
                  onPress={() => setModel('580')}
                  style={[styles.modelTab, model === '580' && styles.modelTabActive]}
                >
                  <Text style={[styles.modelTabText, model === '580' && styles.modelTabTextActive]}>fx-580VN X</Text>
                </Pressable>
                <Pressable
                  onPress={() => setModel('880')}
                  style={[styles.modelTab, model === '880' && styles.modelTabActive]}
                >
                  <Text style={[styles.modelTabText, model === '880' && styles.modelTabTextActive]}>fx-880BTG</Text>
                </Pressable>
              </View>
            </View>

            {activeVideoUrl ? <VideoPlayer url={activeVideoUrl} /> : null}

            {activeSkill?.promptTex ? (
              <View style={styles.sectionCard}>
                <Text style={styles.sectionLabel}>Bài tập mẫu</Text>
                <MathContent tex={activeSkill.promptTex} autoHeight />
              </View>
            ) : null}

            <CasioStepsChips
              label={`Thao tác ${model === '580' ? 'fx-580VN X' : 'fx-880BTG'}`}
              stepsTex={activeSteps}
            />

            {activeSkill?.expectedTex ? (
              <View style={styles.answerCard}>
                <Text style={styles.answerLabel}>Đáp số:</Text>
                <MathContent tex={activeSkill.expectedTex} autoHeight />
              </View>
            ) : null}

            {activeSkill?.tipTex ? (
              <View style={styles.tipCard}>
                <Text style={styles.tipLabel}>💡 Mẹo nhớ:</Text>
                <MathContent tex={activeSkill.tipTex} autoHeight />
              </View>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => {
                  const title = activeSkill?.title ?? 'Hướng dẫn bấm máy';
                  setActiveSkillCode(null);
                  if (activeKeys.length > 0) {
                    highlightCasioKeys(activeKeys, { model, label: title });
                  } else {
                    openCasioSheet({ model });
                  }
                }}
                style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.primaryBtnText}>✨ Hướng dẫn bấm máy {model}</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setActiveSkillCode(null);
                  openCasioSheet({ model });
                }}
                style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
              >
                <Text style={styles.secondaryBtnText}>🧮 Mở máy tính</Text>
              </Pressable>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

type ChapterCasioSkill = NonNullable<StudentReviewHubResponse['chapters'][number]['casioSkills']>[number];

/**
 * ĐIỂM CHẠM 2 (Mobile): Mục con "🧮 Kỹ năng bấm máy chương này" nằm ngay trong từng Chương SGK.
 */
export function ChapterCasioSkillsBlock({
  skills,
  remainingFreeUnlocksToday = 0,
  sessionToken,
  onOpenPlus,
}: {
  skills: ChapterCasioSkill[];
  remainingFreeUnlocksToday?: number;
  sessionToken?: string;
  onOpenPlus: (reason?: string) => void;
}) {
  const casioVisible = useCasioEnabled();
  const queryClient = useQueryClient();
  const [model, setModel] = useState<CasioModel>('580');
  const [openCode, setOpenCode] = useState<string | null>(null);

  useEffect(() => {
    void AsyncStorage.getItem(PREFERRED_MODEL_KEY)
      .then((val) => {
        if (val === '580' || val === '880') setModel(val);
      })
      .catch(() => {});
  }, []);

  const unlockMut = useMutation({
    mutationFn: (code: string) =>
      unlockCasioSkillForToday({ sessionToken: sessionToken || undefined, code }),
    onSuccess: (res) => {
      if (res.unlocked) {
        Alert.alert('Đã mở bài bấm máy hôm nay!', 'Em có thể xem trọn video và bật đèn dẫn phím ngay.');
        void queryClient.invalidateQueries({ queryKey: ['studentCasioHub'] });
        void queryClient.invalidateQueries({ queryKey: ['studentReviewHub'] });
      } else {
        onOpenPlus('Hôm nay em đã dùng hết lượt mở thử miễn phí.');
      }
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('NEED_PLUS_UPGRADE')) {
        onOpenPlus('Hôm nay em đã dùng hết lượt mở thử miễn phí.');
        return;
      }
      Alert.alert('Chưa mở được', msg);
    },
  });

  if (!casioVisible || !skills.length) return null;

  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.chapterCasioHeading}>🧮 Kỹ năng bấm máy chương này ({skills.length})</Text>
      {skills.map((skill) => {
        const tb = tierBadgeMeta(skill.accessTier, skill.unlockedToday);
        const isOpen = openCode === skill.code;
        const parsed = !skill.locked
          ? parseSkillCalculators({
              ...skill,
              anchorQuestionId: null,
              videoId: null,
              videoTitle: null,
              showOnStorefront: skill.accessTier === 'storefront',
              sortOrder: 0,
              createdByTeacherId: null,
              linkedQuestionCount: 0,
              updatedAt: '',
            })
          : null;
        const videoUrl = parsed
          ? (model === '580' ? (parsed.video580Url || parsed.video880Url) : (parsed.video880Url || parsed.video580Url))
          : null;
        const stepsTex = parsed
          ? (model === '580' ? (parsed.steps580 || parsed.steps880) : (parsed.steps880 || parsed.steps580))
          : '';
        const keys = parsed
          ? (model === '580' ? (parsed.keys580.length ? parsed.keys580 : parsed.keys880) : (parsed.keys880.length ? parsed.keys880 : parsed.keys580))
          : [];

        return (
          <View key={skill.code} style={[styles.hubCard, skill.locked && styles.hubCardLocked]}>
            <View style={styles.twinTopRow}>
              <View style={styles.twinBadges}>
                <Text style={[styles.tierPill, { backgroundColor: tb.bg, color: tb.color }]}>
                  {tb.label}
                </Text>
                {skill.badge ? <Text style={styles.twinPill}>{typeof skill.badge === 'string' ? formatInlineTexForNativeText(skill.badge) : skill.badge}</Text> : null}
              </View>
              <ShareFrameButton
                type="casio"
                slug={skill.code}
                calc={model}
                title={skill.title}
                compact
              />
            </View>

            <Text style={styles.hubCardTitle}>{formatMathPlainLabel(skill.title)}</Text>

            {skill.locked ? (
              <View style={styles.lockedBox}>
                {skill.previewStepTex ? (
                  <View style={styles.previewStepBox}>
                    <Text style={styles.previewStepLabel}>Định hướng bước 1:</Text>
                    <Text style={styles.previewStepText}>{cleanStepTokenForNative(skill.previewStepTex)}</Text>
                  </View>
                ) : null}
                <View style={styles.twinActions}>
                  {remainingFreeUnlocksToday > 0 ? (
                    <Pressable
                      disabled={unlockMut.isPending}
                      onPress={() => unlockMut.mutate(skill.code)}
                      style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
                    >
                      <Text style={styles.primaryBtnText}>
                        {unlockMut.isPending ? 'Đang mở…' : '🎁 Mở miễn phí hôm nay'}
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    onPress={() => onOpenPlus('Mở khóa trọn bộ hướng dẫn bấm máy cùng Học Tốt Plus.')}
                    style={({ pressed }) => [
                      remainingFreeUnlocksToday > 0 ? styles.secondaryBtn : styles.primaryBtn,
                      pressed && styles.pressed,
                    ]}
                  >
                    <Text style={remainingFreeUnlocksToday > 0 ? styles.secondaryBtnText : styles.primaryBtnText}>
                      ⚡ Mở khóa Plus
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <>
                <View style={styles.twinActions}>
                  <Pressable
                    onPress={() => setOpenCode(isOpen ? null : skill.code)}
                    style={({ pressed }) => [styles.primaryBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.primaryBtnText}>
                      {isOpen ? 'Thu gọn ▴' : '▶ Xem video & cách bấm'}
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      if (keys.length > 0) {
                        highlightCasioKeys(keys, { model, label: skill.title });
                      } else {
                        openCasioSheet({ model });
                      }
                    }}
                    style={({ pressed }) => [styles.secondaryBtn, pressed && styles.pressed]}
                  >
                    <Text style={styles.secondaryBtnText}>✨ Bấm thử {model}</Text>
                  </Pressable>
                </View>

                {isOpen ? (
                  <View style={{ gap: 8, marginTop: 4 }}>
                    {videoUrl ? <VideoPlayer url={videoUrl} /> : null}
                    <CasioStepsChips label={model === '580' ? 'fx-580VN X' : 'fx-880BTG'} stepsTex={stepsTex} />
                    {skill.expectedTex ? (
                      <View style={styles.answerCard}>
                        <Text style={styles.answerLabel}>Đáp số:</Text>
                        <MathContent tex={skill.expectedTex} autoHeight />
                      </View>
                    ) : null}
                    {skill.tipTex ? (
                      <View style={styles.tipCard}>
                        <Text style={styles.tipLabel}>💡 Mẹo nhớ:</Text>
                        <MathContent tex={skill.tipTex} autoHeight />
                      </View>
                    ) : null}
                  </View>
                ) : null}
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.78 },
  stepsBox: {
    backgroundColor: '#EEF4F9',
    borderColor: '#CFE0EF',
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    gap: 6,
  },
  stepsHeading: { fontSize: 12.5, fontWeight: '800', color: '#0B6B4F' },
  stepsFlow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  stepChip: {
    backgroundColor: '#FFFFFF',
    borderColor: '#CBD8D1',
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  stepChipText: { fontSize: 12.5, fontWeight: '600', color: '#1C2420' },
  stepArrow: { fontSize: 13, fontWeight: '800', color: ACCENT },

  refStrip: {
    marginTop: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#EDF6F2',
    borderWidth: 1,
    borderColor: '#B8DACB',
    gap: 6,
  },
  refStripLabel: { fontSize: 13, fontWeight: '800', color: '#1C2420' },
  refChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  refChip: {
    backgroundColor: '#FFFFFF',
    borderColor: '#0B6B4F',
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  refChipText: { fontSize: 12.5, fontWeight: '700', color: '#0B6B4F' },

  modalSafe: { flex: 1, backgroundColor: '#F4F5F3' },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E1E6E2',
  },
  modalTopic: { fontSize: 12, fontWeight: '700', color: '#0B6B4F' },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#1C2420', marginTop: 2 },
  modalCloseBtn: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#EEF2EF',
  },
  modalCloseText: { fontSize: 13, fontWeight: '700', color: '#1C2420' },
  modalBody: { padding: 16, gap: 12, paddingBottom: 32 },
  modelSwitchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  modelSwitchLabel: { fontSize: 13, fontWeight: '700', color: '#5A665E' },
  modelTabs: {
    flexDirection: 'row',
    backgroundColor: '#E7ECE9',
    borderRadius: 9,
    padding: 2,
    gap: 2,
  },
  modelTab: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 7 },
  modelTabActive: { backgroundColor: ACCENT },
  modelTabDisabled: { opacity: 0.4 },
  modelTabText: { fontSize: 12.5, fontWeight: '700', color: '#2E3A34' },
  modelTabTextActive: { color: '#FFFFFF' },

  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E1E6E2',
    gap: 4,
  },
  sectionLabel: { fontSize: 12, fontWeight: '800', color: '#5A665E', textTransform: 'uppercase' },
  answerCard: {
    backgroundColor: '#E8F5EE',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#B5DFC7',
    gap: 4,
  },
  answerLabel: { fontSize: 12.5, fontWeight: '800', color: '#0B6B4F' },
  tipCard: {
    backgroundColor: '#FEF7E7',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#F2D28B',
    gap: 4,
  },
  tipLabel: { fontSize: 12.5, fontWeight: '800', color: '#92400E' },
  modalActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },

  primaryBtn: {
    backgroundColor: ACCENT,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  secondaryBtn: {
    backgroundColor: '#EDF2EF',
    borderColor: '#CBD5CE',
    borderWidth: 1,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { color: '#1C2420', fontSize: 13, fontWeight: '700' },
  ghostBtn: { paddingHorizontal: 10, paddingVertical: 9, justifyContent: 'center' },
  ghostBtnText: { color: ACCENT, fontSize: 13, fontWeight: '700' },

  twinCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DCE3DE',
    padding: 13,
    gap: 8,
  },
  twinTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  twinBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, flex: 1 },
  topicPill: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#0B6B4F',
    backgroundColor: '#E3EFE9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  twinPill: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#475569',
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  twinTitle: { fontSize: 15.5, fontWeight: '800', color: '#1C2420', lineHeight: 21 },
  twinActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },

  bentoWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: '#B8DACB',
    padding: 14,
    gap: 12,
  },
  bentoHeader: { gap: 4 },
  bentoKicker: { fontSize: 11.5, fontWeight: '800', color: '#0B6B4F', letterSpacing: 0.4 },
  bentoTitle: { fontSize: 18, fontWeight: '800', color: '#1C2420' },
  bentoSub: { fontSize: 13.5, color: '#5A665E', lineHeight: 19 },
  bentoTopActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 6,
  },
  bentoScroll: { gap: 10, paddingRight: 4 },
  bentoCard: {
    width: 262,
    backgroundColor: '#F8FAF9',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DCE4DF',
    padding: 12,
    gap: 7,
  },
  bentoLaunchpad: {
    backgroundColor: '#EAF5F0',
    borderColor: '#99CBB6',
  },
  bentoCardTitle: { fontSize: 15, fontWeight: '800', color: '#1C2420', lineHeight: 20 },
  bentoCardSub: { fontSize: 13, color: '#4B5750', lineHeight: 18, flex: 1 },
  bentoCardActions: { flexDirection: 'row', gap: 6, marginTop: 4 },

  hubWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#DCE4DF',
    padding: 12,
    gap: 10,
  },
  hubHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  hubTitle: { fontSize: 15.5, fontWeight: '800', color: '#1C2420' },
  hubSub: { fontSize: 12.5, color: '#5A665E', lineHeight: 17.5, marginTop: 2 },
  gradeFilterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  gradeChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: '#F1F5F3',
    borderWidth: 1,
    borderColor: '#DCE4DF',
  },
  gradeChipActive: { backgroundColor: ACCENT, borderColor: ACCENT },
  gradeChipText: { fontSize: 12.5, fontWeight: '700', color: '#2E3A34' },
  gradeChipTextActive: { color: '#FFFFFF' },
  hubCard: {
    backgroundColor: '#F8FAF9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE4DF',
    padding: 10,
    gap: 7,
  },
  hubCardLocked: {
    borderStyle: 'dashed',
    borderColor: '#F59E0B',
    backgroundColor: '#FFFDF7',
  },
  hubCardTitle: { fontSize: 14.5, fontWeight: '800', color: '#1C2420', lineHeight: 19.5 },
  tierPill: {
    fontSize: 11.5,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
    overflow: 'hidden',
  },
  lockedBox: { gap: 7 },
  previewStepBox: {
    backgroundColor: '#EEF4F9',
    borderRadius: 8,
    padding: 8,
    borderWidth: 1,
    borderColor: '#CFE0EF',
    gap: 2,
  },
  previewStepLabel: { fontSize: 11.5, fontWeight: '800', color: '#0B6B4F' },
  previewStepText: { fontSize: 12.5, color: '#1C2420', lineHeight: 18 },
  expandToggleBtn: { alignItems: 'center', paddingVertical: 6 },
  expandToggleText: { fontSize: 13, fontWeight: '700', color: ACCENT },
  chapterCasioHeading: { fontSize: 13.5, fontWeight: '800', color: '#1C2420' },
});

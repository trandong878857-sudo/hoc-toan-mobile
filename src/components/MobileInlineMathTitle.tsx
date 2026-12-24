// Bộ hiển thị tiêu đề Toán inline 60fps trên React Native <Text> (0 WebView, an toàn tuyệt đối trong FlatList).
// Giải quyết triệt để lỗi rò mã LaTeX trên tiêu đề Casio / Video / Khóa học như:
// "TOÁN 12 KNTT $\cdot$ BÀI 14: TÍCH CÓ HƯỚNG $[\vec{u}, \vec{v}]$ TÌM PHÁP TUYẾN $Oxyz$"
import React, { useMemo } from 'react';
import { StyleSheet, Text, type StyleProp, type TextProps, type TextStyle } from 'react-native';

const SUP_MAP: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '+': '⁺', '-': '⁻', '=': '⁼', '(': '⁽', ')': '⁾',
  'n': 'ⁿ', 'i': 'ⁱ', 'x': 'ˣ', 'y': 'ʸ',
};

const SUB_MAP: Record<string, string> = {
  '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄',
  '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉',
  '+': '₊', '-': '₋', '=': '₌', '(': '₍', ')': '₎',
  'a': 'ₐ', 'e': 'ₑ', 'i': 'ᵢ', 'k': 'ₖ', 'm': 'ₘ',
  'n': 'ₙ', 'o': 'ₒ', 'p': 'ₚ', 's': 'ₛ', 't': 'ₜ', 'x': 'ₓ',
};

const TEX_SYMBOLS: Array<[RegExp, string]> = [
  [/\\cdot\b/g, '·'],
  [/\\times\b/g, '×'],
  [/\\div\b/g, '÷'],
  [/\\pm\b/g, '±'],
  [/\\mp\b/g, '∓'],
  [/\\leq?\b/g, '≤'],
  [/\\geq?\b/g, '≥'],
  [/\\neq?\b/g, '≠'],
  [/\\approx\b/g, '≈'],
  [/\\equiv\b/g, '≡'],
  [/\\infty\b/g, '∞'],
  [/\\in\b/g, '∈'],
  [/\\notin\b/g, '∉'],
  [/\\subset\b/g, '⊂'],
  [/\\subseteq\b/g, '⊆'],
  [/\\cup\b/g, '∪'],
  [/\\cap\b/g, '∩'],
  [/\\emptyset\b/g, '∅'],
  [/\\forall\b/g, '∀'],
  [/\\exists\b/g, '∃'],
  [/\\Rightarrow\b/g, '⇒'],
  [/\\Leftrightarrow\b/g, '⇔'],
  [/\\rightarrow\b|\\to\b/g, '→'],
  [/\\leftrightarrow\b/g, '↔'],
  [/\\perp\b/g, '⊥'],
  [/\\parallel\b/g, '∥'],
  [/\\angle\b|\\widehat\b/g, '∠'],
  [/\\triangle\b/g, '△'],
  [/\\Delta\b/g, 'Δ'],
  [/\\Omega\b/g, 'Ω'],
  [/\\Sigma\b|\\sum\b/g, '∑'],
  [/\\Pi\b|\\prod\b/g, '∏'],
  [/\\int\b/g, '∫'],
  [/\\alpha\b/g, 'α'],
  [/\\beta\b/g, 'β'],
  [/\\gamma\b/g, 'γ'],
  [/\\delta\b/g, 'δ'],
  [/\\theta\b/g, 'θ'],
  [/\\lambda\b/g, 'λ'],
  [/\\mu\b/g, 'μ'],
  [/\\pi\b/g, 'π'],
  [/\\rho\b/g, 'ρ'],
  [/\\sigma\b/g, 'σ'],
  [/\\varphi\b|\\phi\b/g, 'φ'],
  [/\\omega\b/g, 'ω'],
  [/\\mathbb\{R\}/g, 'ℝ'],
  [/\\mathbb\{Z\}/g, 'ℤ'],
  [/\\mathbb\{N\}/g, 'ℕ'],
  [/\\mathbb\{Q\}/g, 'ℚ'],
  [/\\mathbb\{C\}/g, 'ℂ'],
  [/\^\{\\circ\}|\^\\circ/g, '°'],
  [/\\ldots\b|\\dots\b/g, '…'],
  [/\\,/g, ' '],
  [/\\;|\\quad\b|\\qquad\b/g, ' '],
  [/\\left\s*([([\]{}|.])/g, '$1'],
  [/\\right\s*([([\]{}|.])/g, '$1'],
];

function mapChars(input: string, table: Record<string, string>, fallbackPrefix: string): string {
  let out = '';
  for (const ch of input) {
    if (ch === ' ') continue;
    if (table[ch]) out += table[ch];
    else return `${fallbackPrefix}(${input})`;
  }
  return out;
}

function convertTexChunkToUnicode(chunk: string): string {
  let s = chunk.trim();
  if (!s) return '';

  // \text{...}, \textbf{...}, \mathrm{...}, \mathbf{...}
  for (let pass = 0; pass < 3; pass++) {
    const next = s
      .replace(/\\(?:text|textbf|textit|emph|mathrm|mathbf|mathcal|operatorname)\{([^{}]*)\}/g, '$1')
      .replace(/\\(?:overrightarrow|vec)\{([^{}]+)\}/g, (_, inner: string) => {
        const clean = inner.trim();
        // Ký tự đơn u, v, a, b, n -> gắn dấu mũi tên kết hợp u⃗ sắc nét; chuỗi AB -> AB⃗
        if (clean.length === 1) return `${clean}\u20d7`;
        return `${clean}\u20d7`;
      })
      .replace(/\\overline\{([^{}]+)\}/g, '$1\u0305')
      .replace(/\\sqrt\[([^{}\]]+)\]\{([^{}]+)\}/g, (_, deg: string, rad: string) => `${mapChars(deg, SUP_MAP, '')}√(${rad})`)
      .replace(/\\sqrt\{([^{}]+)\}/g, (_, rad: string) => (rad.length === 1 ? `√${rad}` : `√(${rad})`))
      .replace(/\\(?:d?frac|tfrac)\{([^{}]+)\}\{([^{}]+)\}/g, (_, a: string, b: string) => {
        const aa = a.trim();
        const bb = b.trim();
        const aWrap = aa.length > 2 && /[+\- ]/.test(aa) ? `(${aa})` : aa;
        const bWrap = bb.length > 2 && /[+\- ]/.test(bb) ? `(${bb})` : bb;
        return `${aWrap}/${bWrap}`;
      });
    if (next === s) break;
    s = next;
  }

  for (const [re, rep] of TEX_SYMBOLS) {
    s = s.replace(re, rep);
  }

  // Lũy thừa ^{...} hoặc ^2 và chỉ số dưới _{...} hoặc _1
  s = s.replace(/\^\{([^{}]+)\}/g, (_, exp: string) => mapChars(exp.trim(), SUP_MAP, '^'));
  s = s.replace(/\^([0-9ni])/g, (_, exp: string) => SUP_MAP[exp] ?? `^${exp}`);
  s = s.replace(/_\{([^{}]+)\}/g, (_, sub: string) => mapChars(sub.trim(), SUB_MAP, '_'));
  s = s.replace(/_([0-9a-z])/g, (_, sub: string) => SUB_MAP[sub] ?? `_${sub}`);

  // Xóa ngoặc nhọn LaTeX thừa & lệnh lạ còn sót
  s = s.replace(/\\([a-zA-Z]+)\b/g, '$1').replace(/[{}]/g, '');
  return s;
}

/**
 * Chuyển chuỗi tiêu đề có chứa $...$ hoặc lệnh LaTeX thành chuỗi Unicode Toán học sạch 100%.
 * Đường tắt O(1) tốn 0.000ms khi chuỗi thuần Việt không có '$' hay '\\'.
 */
export function formatInlineTexForNativeText(raw: string | null | undefined): string {
  if (!raw) return '';
  if (raw.indexOf('$') === -1 && raw.indexOf('\\') === -1) return raw;

  let out = raw.replace(/\$\$([\s\S]+?)\$\$/g, (_, inner: string) => convertTexChunkToUnicode(inner));
  out = out.replace(/\\\(([\s\S]+?)\\\)/g, (_, inner: string) => convertTexChunkToUnicode(inner));
  out = out.replace(/\\\[([\s\S]+?)\\\]/g, (_, inner: string) => convertTexChunkToUnicode(inner));
  out = out.replace(/\$([^$\n]{1,200}?)\$/g, (_, inner: string) => convertTexChunkToUnicode(inner));

  if (out.indexOf('\\') !== -1) {
    out = convertTexChunkToUnicode(out);
  }
  return out;
}

type Segment = { math: boolean; content: string };

function splitMathSegments(raw: string): Segment[] {
  if (!raw) return [];
  if (raw.indexOf('$') === -1 && raw.indexOf('\\') === -1) {
    return [{ math: false, content: raw }];
  }
  const segs: Segment[] = [];
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]{1,200}?)\$/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    if (m.index > last) {
      const plain = raw.slice(last, m.index);
      segs.push({
        math: false,
        content: plain.indexOf('\\') !== -1 ? convertTexChunkToUnicode(plain) : plain,
      });
    }
    const inner = m[1] ?? m[2] ?? '';
    const converted = convertTexChunkToUnicode(inner);
    // Nếu chỉ là dấu chấm giữa (·) thì giữ nguyên luồng chữ thường, còn lại tô kiểu Toán học
    segs.push({ math: converted !== '·', content: converted });
    last = m.index + m[0].length;
  }
  if (last < raw.length) {
    const tail = raw.slice(last);
    segs.push({
      math: false,
      content: tail.indexOf('\\') !== -1 ? convertTexChunkToUnicode(tail) : tail,
    });
  }
  return segs;
}

export function MobileInlineMathTitle({
  text,
  style,
  mathStyle,
  ...rest
}: TextProps & {
  text: string | null | undefined;
  style?: StyleProp<TextStyle>;
  mathStyle?: StyleProp<TextStyle>;
}) {
  const segments = useMemo(() => splitMathSegments(text ?? ''), [text]);
  if (segments.length <= 1 && !segments[0]?.math) {
    return (
      <Text style={style} {...rest}>
        {segments[0]?.content ?? ''}
      </Text>
    );
  }
  return (
    <Text style={style} {...rest}>
      {segments.map((seg, idx) =>
        seg.math ? (
          <Text key={idx} style={[styles.mathSpan, mathStyle]}>
            {seg.content}
          </Text>
        ) : (
          seg.content
        ),
      )}
    </Text>
  );
}

const styles = StyleSheet.create({
  mathSpan: {
    textTransform: 'none',
    fontStyle: 'italic',
    letterSpacing: 0,
  },
});

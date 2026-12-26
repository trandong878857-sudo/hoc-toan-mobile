import { MOBILE_HIDE_COMMERCE } from '../lib/api';
import { useEffect, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';

interface VersionSpec {
  v: number;
  totalCodewords: number;
  ecCodewordsPerBlock: number;
  numBlocks1: number;
  dataCodewords1: number;
  numBlocks2: number;
  dataCodewords2: number;
  align: number[];
}

const VERSION_TABLE_L: VersionSpec[] = [
  { v: 1, totalCodewords: 26, ecCodewordsPerBlock: 7, numBlocks1: 1, dataCodewords1: 19, numBlocks2: 0, dataCodewords2: 0, align: [] },
  { v: 2, totalCodewords: 44, ecCodewordsPerBlock: 10, numBlocks1: 1, dataCodewords1: 34, numBlocks2: 0, dataCodewords2: 0, align: [6, 18] },
  { v: 3, totalCodewords: 70, ecCodewordsPerBlock: 15, numBlocks1: 1, dataCodewords1: 55, numBlocks2: 0, dataCodewords2: 0, align: [6, 22] },
  { v: 4, totalCodewords: 100, ecCodewordsPerBlock: 20, numBlocks1: 1, dataCodewords1: 80, numBlocks2: 0, dataCodewords2: 0, align: [6, 26] },
  { v: 5, totalCodewords: 134, ecCodewordsPerBlock: 26, numBlocks1: 1, dataCodewords1: 108, numBlocks2: 0, dataCodewords2: 0, align: [6, 30] },
  { v: 6, totalCodewords: 172, ecCodewordsPerBlock: 18, numBlocks1: 2, dataCodewords1: 68, numBlocks2: 0, dataCodewords2: 0, align: [6, 34] },
  { v: 7, totalCodewords: 196, ecCodewordsPerBlock: 20, numBlocks1: 2, dataCodewords1: 78, numBlocks2: 0, dataCodewords2: 0, align: [6, 22, 38] },
  { v: 8, totalCodewords: 242, ecCodewordsPerBlock: 24, numBlocks1: 2, dataCodewords1: 97, numBlocks2: 0, dataCodewords2: 0, align: [6, 24, 42] },
  { v: 9, totalCodewords: 292, ecCodewordsPerBlock: 30, numBlocks1: 2, dataCodewords1: 116, numBlocks2: 0, dataCodewords2: 0, align: [6, 26, 46] },
  { v: 10, totalCodewords: 346, ecCodewordsPerBlock: 18, numBlocks1: 2, dataCodewords1: 68, numBlocks2: 2, dataCodewords2: 69, align: [6, 28, 50] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255] ?? 0;
})();

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[(GF_LOG[a] ?? 0) + (GF_LOG[b] ?? 0)] ?? 0;
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i] ?? 1;
    for (let j = 0; j < poly.length; j++) {
      const pj = poly[j] ?? 0;
      next[j] = (next[j] ?? 0) ^ pj;
      next[j + 1] = (next[j + 1] ?? 0) ^ gfMul(pj, root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeRemainder(data: Uint8Array, degree: number): Uint8Array {
  const gen = rsGeneratorPoly(degree);
  const rem = new Uint8Array(degree);
  for (let i = 0; i < data.length; i++) {
    const factor = (data[i] ?? 0) ^ (rem[0] ?? 0);
    rem.copyWithin(0, 1);
    rem[degree - 1] = 0;
    for (let j = 0; j < degree; j++) {
      rem[j] = (rem[j] ?? 0) ^ gfMul(gen[j + 1] ?? 0, factor);
    }
  }
  return rem;
}

function encodeUtf8Bytes(str: string): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 0x3f));
    else if (c >= 0xd800 && c <= 0xdbff && i + 1 < str.length) {
      const c2 = str.charCodeAt(++i);
      const cp = 0x10000 + (((c & 0x3ff) << 10) | (c2 & 0x3ff));
      out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 0x3f), 0x80 | (c & 0x3f));
    }
  }
  return new Uint8Array(out);
}

export function generateQrMatrix(text: string): boolean[][] | null {
  if (!text) return null;
  const payload = encodeUtf8Bytes(text);
  let spec: VersionSpec | undefined;
  for (const cand of VERSION_TABLE_L) {
    const totalDataCap = cand.numBlocks1 * cand.dataCodewords1 + cand.numBlocks2 * cand.dataCodewords2;
    const countBits = cand.v <= 9 ? 8 : 16;
    if (4 + countBits + payload.length * 8 <= totalDataCap * 8) {
      spec = cand;
      break;
    }
  }
  if (!spec) return null;

  const totalDataBytes = spec.numBlocks1 * spec.dataCodewords1 + spec.numBlocks2 * spec.dataCodewords2;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4);
  pushBits(payload.length, spec.v <= 9 ? 8 : 16);
  for (let i = 0; i < payload.length; i++) pushBits(payload[i] ?? 0, 8);

  const term = Math.min(4, totalDataBytes * 8 - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataBytes = new Uint8Array(totalDataBytes);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | (bits[i + k] ?? 0);
    dataBytes[byteIdx++] = b;
  }
  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (byteIdx < totalDataBytes) {
    dataBytes[byteIdx++] = pads[padIdx % 2] ?? 0xec;
    padIdx++;
  }

  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;
  for (let i = 0; i < spec.numBlocks1; i++) {
    const blk = dataBytes.slice(offset, offset + spec.dataCodewords1);
    offset += spec.dataCodewords1;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeRemainder(blk, spec.ecCodewordsPerBlock));
  }
  for (let i = 0; i < spec.numBlocks2; i++) {
    const blk = dataBytes.slice(offset, offset + spec.dataCodewords2);
    offset += spec.dataCodewords2;
    dataBlocks.push(blk);
    ecBlocks.push(rsComputeRemainder(blk, spec.ecCodewordsPerBlock));
  }

  const finalCodewords: number[] = [];
  const maxDataLen = Math.max(spec.dataCodewords1, spec.dataCodewords2);
  for (let col = 0; col < maxDataLen; col++) {
    for (const blk of dataBlocks) {
      if (col < blk.length) finalCodewords.push(blk[col] ?? 0);
    }
  }
  for (let col = 0; col < spec.ecCodewordsPerBlock; col++) {
    for (const blk of ecBlocks) finalCodewords.push(blk[col] ?? 0);
  }

  const size = spec.v * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFunc = (r: number, c: number, dark: boolean) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    const rm = modules[r];
    const rf = isFunc[r];
    if (rm && rf) {
      rm[c] = dark;
      rf[c] = true;
    }
  };

  const drawFinder = (topR: number, leftC: number) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = topR + dr;
        const c = leftC + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const onBorder = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const inCenter = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setFunc(r, c, inOuter && (onBorder || inCenter));
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  for (const ar of spec.align) {
    for (const ac of spec.align) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFunc(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      if (!isFunc[8]?.[i]) setFunc(8, i, false);
      if (!isFunc[i]?.[8]) setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    setFunc(size - 1 - i, 8, false);
  }
  setFunc(size - 8, 8, true);

  if (spec.v >= 7) {
    let rem = spec.v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const vBits = (spec.v << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >>> i) & 1) !== 0;
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(b, a, dark);
      setFunc(a, b, dark);
    }
  }

  let bitIdx = 0;
  const totalBits = finalCodewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      const upward = ((right + 1) & 2) === 0;
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r]?.[c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          const cw = finalCodewords[bitIdx >>> 3] ?? 0;
          dark = ((cw >>> (7 - (bitIdx & 7))) & 1) !== 0;
          bitIdx++;
        }
        if ((r + c) % 2 === 0) dark = !dark;
        const rm = modules[r];
        if (rm) rm[c] = dark;
      }
    }
  }

  const fmtData = 0b01000;
  let fRem = fmtData;
  for (let i = 0; i < 10; i++) fRem = (fRem << 1) ^ ((fRem >>> 9) * 0x537);
  const fmtBits = ((fmtData << 10) | fRem) ^ 0x5412;

  const topLeftCoords: [number, number][] = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  ];
  for (let i = 0; i < 15; i++) {
    const bit = ((fmtBits >>> (14 - i)) & 1) !== 0;
    const coord = topLeftCoords[i];
    if (coord) setFunc(coord[0], coord[1], bit);
  }
  for (let i = 0; i < 7; i++) {
    setFunc(size - 1 - i, 8, ((fmtBits >>> (14 - i)) & 1) !== 0);
  }
  for (let i = 7; i < 15; i++) {
    setFunc(8, size - 15 + i, ((fmtBits >>> (14 - i)) & 1) !== 0);
  }

  return modules;
}

// === V3.8_OFFICIAL_RED_V_VIETQR_COMPACT ===
const BIN_TO_VIETQR_BANK_V38: Record<string, string> = {
  '970422': 'MBBank',
  '970436': 'Vietcombank',
  '970415': 'VietinBank',
  '970418': 'BIDV',
  '970407': 'Techcombank',
  '970416': 'ACB',
  '970432': 'VPBank',
  '970423': 'TPBank',
  '970403': 'Sacombank',
  '970405': 'Agribank',
  '970426': 'MSB',
  '970448': 'OCB',
  '970441': 'VIB',
  '970437': 'HDBank',
  '970454': 'VietCapitalBank',
  '970429': 'SCB',
  '970431': 'Eximbank',
  '970443': 'SHB',
  '970414': 'Oceanbank',
  '970452': 'KienLongBank',
  '970424': 'ShinhanBank',
};

function parseEmvTlvMapV38(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  let idx = 0;
  while (idx + 4 <= raw.length) {
    const tag = raw.slice(idx, idx + 2);
    const len = Number.parseInt(raw.slice(idx + 2, idx + 4), 10);
    if (!Number.isFinite(len) || len < 0 || idx + 4 + len > raw.length) break;
    out[tag] = raw.slice(idx + 4, idx + 4 + len);
    idx += 4 + len;
  }
  return out;
}

export function deriveOfficialCompactVietQrUrlsV38(
  payload: string | null | undefined,
  explicitImageUrl?: string | null,
): string[] {
  const urls: string[] = [];
  if (explicitImageUrl && explicitImageUrl.trim()) {
    urls.push(explicitImageUrl.trim().replace(/template=qronly\b/g, 'template=compact'));
  }
  const cleanPayload = (payload ?? '').trim();
  if (cleanPayload.startsWith('000201') && cleanPayload.includes('A000000727')) {
    const top = parseEmvTlvMapV38(cleanPayload);
    const t38 = top['38'] ? parseEmvTlvMapV38(top['38']) : {};
    const beneficiary = t38['01'] ? parseEmvTlvMapV38(t38['01']) : {};
    const bankBin = (beneficiary['00'] ?? '').replace(/\D+/g, '');
    const accountNumber = (beneficiary['01'] ?? '').replace(/\D+/g, '');
    const amountNum = Number.parseInt((top['54'] ?? '0').replace(/\D+/g, ''), 10);
    const t62 = top['62'] ? parseEmvTlvMapV38(top['62']) : {};
    const des = (t62['08'] ?? t62['01'] ?? '').trim();
    const bankSlug = BIN_TO_VIETQR_BANK_V38[bankBin] ?? bankBin;
    if (accountNumber && bankSlug) {
      const amtPart = Number.isFinite(amountNum) && amountNum > 0 ? `&amount=${amountNum}` : '';
      const desPart = des ? `&des=${encodeURIComponent(des)}` : '';
      const q = `acc=${encodeURIComponent(accountNumber)}&bank=${encodeURIComponent(bankSlug)}${amtPart}${desPart}&template=compact`;
      urls.push(`https://vietqr.app/img?${q}`);
      urls.push(`https://qr.sepay.vn/img?${q}`);
    }
  }
  return Array.from(new Set(urls));
}

export function VietQrBox(props: {
  payload: string | null;
  size?: number;
  imageUrl?: string | null;
}) {
  if (MOBILE_HIDE_COMMERCE) return null;
  return <VietQrBoxInner {...props} />;
}

function VietQrBoxInner({
  payload,
  size = 220,
  imageUrl = null,
}: {
  payload: string | null;
  size?: number;
  imageUrl?: string | null;
}) {
  const remoteCandidates = useMemo(
    () => deriveOfficialCompactVietQrUrlsV38(payload, imageUrl),
    [payload, imageUrl],
  );
  const [urlStep, setUrlStep] = useState(0);
  useEffect(() => {
    setUrlStep(0);
  }, [payload, imageUrl]);

  const matrix = useMemo(() => (payload ? generateQrMatrix(payload) : null), [payload]);
  const activeRemoteUrl = remoteCandidates[urlStep] ?? null;

  if (activeRemoteUrl) {
    const boxWidth = Math.max(220, size + 28);
    const boxHeight = Math.round(boxWidth * 1.18);
    return (
      <View style={[styles.wrap, { padding: 10 }]}>
        <Image
          source={{ uri: activeRemoteUrl }}
          style={{ width: boxWidth, height: boxHeight }}
          resizeMode="contain"
          accessibilityLabel="Mã VietQR chính thức"
          onError={() => setUrlStep((prev) => prev + 1)}
        />
      </View>
    );
  }

  if (!matrix || matrix.length === 0) {
    return (
      <View style={styles.fallback}>
        <Text style={styles.fallbackText}>Chuyển khoản thủ công theo đúng số tài khoản và nội dung mã đơn bên dưới.</Text>
      </View>
    );
  }
  const cell = Math.max(3, Math.floor(size / (matrix.length + 4)));
  return (
    <View style={[styles.wrap, { padding: cell * 2 }]}>
      {matrix.map((row, rIdx) => (
        <View key={rIdx} style={styles.row}>
          {row.map((dark, cIdx) => (
            <View
              key={cIdx}
              style={{
                width: cell,
                height: cell,
                backgroundColor: dark ? '#111' : '#fff',
              }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: '#fff',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#dfe5df',
    alignSelf: 'center',
  },
  row: {
    flexDirection: 'row',
  },
  fallback: {
    padding: 12,
    borderRadius: 10,
    backgroundColor: '#fef9e7',
    borderWidth: 1,
    borderColor: '#f5cba7',
  },
  fallbackText: {
    fontSize: 13,
    color: '#7e5109',
    textAlign: 'center',
  },
});

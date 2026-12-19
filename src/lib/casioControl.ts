import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { getPublicComplianceConfig, type PublicComplianceConfig } from './api';

export type CasioModel = '580' | '880';

export type CasioControlCommand =
  | { action: 'open'; model?: CasioModel }
  | { action: 'toggle'; model?: CasioModel }
  | { action: 'close' }
  | { action: 'highlight'; keys: string[]; model?: CasioModel; label?: string };

type Listener = (cmd: CasioControlCommand) => void;
const listeners = new Set<Listener>();

const CASIO_VISIBLE_CACHE_KEY = 'ht:casio-visible-cache';

const VALID_BITEX_KEYS = new Set<string>([
  'on', 'menu', 'shift', 'optn',
  'cursor-up', 'cursor-down', 'cursor-left', 'cursor-right',
  'clear', 'delete', 'equals',
  'add', 'subtract', 'multiply', 'divide',
  'dot', 'times10', 'open-paren', 'close-paren',
  'fraction', 'sqrt', 'square', 'power', 'logn',
  'sin', 'cos', 'tan', 'ans', 'input-x', 'toggle-exact',
  'negative', 'ln', 'log', 'reciprocal',
  'asin', 'acos', 'atan', 'abs',
  'mixed-number', 'nthroot', 'pi', 'exp',
  'percent', 'comma', 'toggle-insertion', 'approx',
  '0', '1', '2', '3', '4', '5', '6', '7', '8', '9',
]);

export function sanitizeCasioKeys(keys: string[]): string[] {
  return keys
    .map((k) => String(k ?? '').trim().toLowerCase())
    .filter((k) => VALID_BITEX_KEYS.has(k));
}

function emit(cmd: CasioControlCommand): void {
  listeners.forEach((fn) => {
    try {
      fn(cmd);
    } catch {
      // ignore listener errors
    }
  });
}

export function subscribeCasioControl(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function openCasioSheet(opts?: { model?: CasioModel }): void {
  emit({ action: 'open', model: opts?.model });
}

export function toggleCasioSheet(opts?: { model?: CasioModel }): void {
  emit({ action: 'toggle', model: opts?.model });
}

export function closeCasioSheet(): void {
  emit({ action: 'close' });
}

export function highlightCasioKeys(
  keys: string[],
  opts?: { model?: CasioModel; label?: string },
): void {
  emit({
    action: 'highlight',
    keys: sanitizeCasioKeys(keys),
    model: opts?.model,
    label: opts?.label,
  });
}

/** Tự động nhận diện chuỗi phím bấm Casio gợi ý từ lời giải / hướng dẫn AI Toán. */
export function extractCasioKeysFromText(rawText: string | null | undefined): string[] {
  const text = (rawText ?? '').trim();
  if (!text) return [];

  const tokenMap: Array<[RegExp, string]> = [
    [/^(?:menu|mode|home)$/i, 'menu'],
    [/^shift$/i, 'shift'],
    [/^(?:optn|option|tools)$/i, 'optn'],
    [/^(?:ac|clear)$/i, 'clear'],
    [/^(?:del|delete)$/i, 'delete'],
    [/^(?:=|exe|equals)$/i, 'equals'],
    [/^(?:s<=>d|s⇔d|sd|format)$/i, 'toggle-exact'],
    [/^(?:ans)$/i, 'ans'],
    [/^(?:x)$/i, 'input-x'],
    [/^(?:√|sqrt|can)$/i, 'sqrt'],
    [/^(?:x\^2|x²|square)$/i, 'square'],
    [/^(?:x\^|power|\^)$/i, 'power'],
    [/^(?:log_?a|log□|logn)$/i, 'logn'],
    [/^(?:ln)$/i, 'ln'],
    [/^(?:log|lg)$/i, 'log'],
    [/^(?:sin\^-1|asin|arcsin)$/i, 'asin'],
    [/^(?:cos\^-1|acos|arccos)$/i, 'acos'],
    [/^(?:tan\^-1|atan|arctan)$/i, 'atan'],
    [/^(?:sin)$/i, 'sin'],
    [/^(?:cos)$/i, 'cos'],
    [/^(?:tan)$/i, 'tan'],
    [/^(?:abs|\|x\|)$/i, 'abs'],
    [/^(?:pi|π)$/i, 'pi'],
    [/^(?:e\^|exp)$/i, 'exp'],
    [/^(?:phân số|fraction|a\/b)$/i, 'fraction'],
    [/^\+$/, 'add'],
    [/^-$/, 'subtract'],
    [/^(?:\*|×)$/i, 'multiply'],
    [/^(?:\/|÷)$/i, 'divide'],
    [/^[0-9]$/, 'DIGIT'],
  ];

  const explicitSeqRe =
    /(?:MENU|MODE|SHIFT|OPTN)(?:\s*(?:→|->|=>|\+|,|\s)\s*(?:\[?[A-Za-z0-9√²^=<>/+-]+\]?)){1,8}/gi;
  const seqMatch = text.match(explicitSeqRe);
  if (seqMatch && seqMatch[0]) {
    const rawTokens = seqMatch[0]
      .replace(/[\[\]`()]/g, ' ')
      .split(/\s*(?:→|->|=>|,|\+)\s*|\s+/)
      .filter(Boolean);
    const keys: string[] = [];
    for (const tok of rawTokens) {
      for (const [re, mapped] of tokenMap) {
        if (re.test(tok)) {
          keys.push(mapped === 'DIGIT' ? tok : mapped);
          break;
        }
      }
    }
    const clean = sanitizeCasioKeys(keys);
    if (clean.length >= 2) return clean.slice(0, 12);
  }

  const lower = text.toLocaleLowerCase('vi');
  const mentionsCalc =
    /casio|máy tính|bấm máy|table|fx-?580|fx-?880|mode\s*\d|menu\s*\d|shift\s*solve|calc\b/i.test(
      lower,
    );
  if (!mentionsCalc) return [];

  if (/table|bảng giá trị|menu\s*8/i.test(lower)) return ['menu', '8'];
  if (/hệ phương trình|menu\s*9\s*1/i.test(lower)) return ['menu', '9', '1'];
  if (/phương trình bậc|phương trình|menu\s*9\s*2/i.test(lower)) return ['menu', '9', '2'];
  if (/số phức|complex|menu\s*2/i.test(lower)) return ['menu', '2'];
  if (/ma trận|matrix|menu\s*4/i.test(lower)) return ['menu', '4'];
  if (/vectơ|vector|menu\s*5/i.test(lower)) return ['menu', '5'];
  if (/thống kê|statistics|menu\s*6/i.test(lower)) return ['menu', '6'];
  if (/logarit|\\log/i.test(lower)) return ['logn'];
  if (/\\ln\b/i.test(lower)) return ['ln'];
  if (/căn bậc|\\sqrt/i.test(lower)) return ['sqrt'];

  return [];
}

function computeVisibleFromConfig(cfg: PublicComplianceConfig): boolean {
  if (typeof cfg.casioVisible === 'boolean') return cfg.casioVisible;
  if (cfg.enableCasioEmulator === false) return false;
  if (cfg.commerceMode === 'review' && !cfg.forceCasioInReview) return false;
  return true;
}

/**
 * Đồng bộ công tắc Admin từ https://hocgihocdi.online:
 * - Ẩn toàn bộ nút mở máy tính nếu Admin tắt enableCasioEmulator hoặc hệ thống đang ở chế độ "review" BCT.
 * - Khi mất mạng (offline): fallback dùng trạng thái cache gần nhất (mặc định bật nếu đã từng tải cache).
 */
export function useCasioEnabled(): boolean {
  const [cachedVisible, setCachedVisible] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(CASIO_VISIBLE_CACHE_KEY)
      .then((raw) => {
        if (!active) return;
        if (raw === '1') setCachedVisible(true);
        else if (raw === '0') setCachedVisible(false);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const query = useQuery({
    queryKey: ['publicComplianceConfig'],
    queryFn: ({ signal }) => getPublicComplianceConfig(signal),
    staleTime: 60_000,
    retry: 1,
  });

  useEffect(() => {
    if (!query.data) return;
    const vis = computeVisibleFromConfig(query.data);
    setCachedVisible(vis);
    void AsyncStorage.setItem(CASIO_VISIBLE_CACHE_KEY, vis ? '1' : '0').catch(() => undefined);
  }, [query.data]);

  if (query.data) {
    return computeVisibleFromConfig(query.data);
  }
  if (query.isError) {
    return cachedVisible !== null ? cachedVisible : true;
  }
  return cachedVisible === true;
}

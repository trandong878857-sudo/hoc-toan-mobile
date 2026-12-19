import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import {
  highlightCasioKeys,
  sanitizeCasioKeys,
  subscribeCasioControl,
  toggleCasioSheet,
  useCasioEnabled,
  type CasioModel,
} from '../lib/casioControl';
import { ACCENT } from './ui';

const STORAGE_MODEL_KEY = 'ht:casio-model';

const CASIO_URLS: Record<CasioModel, { primary: string; fallback: string; label: string }> = {
  '580': {
    primary: 'https://hocgihocdi.online/casio-proxy/580/',
    fallback: 'https://bitex-calculator-beta.netlify.app/',
    label: 'fx-580VN X',
  },
  '880': {
    primary: 'https://hocgihocdi.online/casio-proxy/880/',
    fallback: 'https://fx880btgplus.netlify.app/',
    label: 'fx-880BTG',
  },
};

type SheetSnap = 'closed' | 'mini' | 'standard' | 'expanded';

/**
 * Script nhẹ tiêm vào WebView Casio:
 * 1) Khóa user-scalable=no và chặn bôi đen chữ khi bấm nhanh.
 * 2) Bắt pointerdown trên các vùng phím bấm gửi CASIO_KEY về React Native để rung Haptics Light.
 * 3) Cài trình nghe postMessage({ bitex: "highlight", id, keys }) hoạt động ổn định cả khi chạy top-level trong RN WebView.
 */
function buildCasioInjectedJs(model: CasioModel): string {
  return `
(function() {
  if (window.__htCasioRnInjected) return;
  window.__htCasioRnInjected = true;

  try {
    var vp = document.querySelector('meta[name="viewport"]');
    if (!vp) {
      vp = document.createElement('meta');
      vp.name = 'viewport';
      document.head.appendChild(vp);
    }
    vp.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover');
  } catch (e) {}

  try {
    var style = document.createElement('style');
    style.textContent =
      'html, body { overscroll-behavior: none !important; -webkit-tap-highlight-color: transparent !important; }' +
      '*, *::before, *::after { -webkit-user-select: none !important; user-select: none !important; -webkit-touch-callout: none !important; touch-action: manipulation !important; }' +
      '.bitex-guide { outline: 3px solid #f59e0b !important; box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.55) !important; animation: htGuidePulse 0.9s infinite alternate !important; }' +
      '@keyframes htGuidePulse { from { filter: brightness(1.05); } to { filter: brightness(1.3); } }';
    document.head.appendChild(style);
  } catch (e) {}

  // Rung phản hồi phím bấm vật lý (throttle 35ms để 1 cú chạm không rung kép)
  var lastKeyAt = 0;
  var KEY_SELECTOR = 'button, [data-key], [data-action], [data-digit], .key, g[id], rect, path';
  document.addEventListener('pointerdown', function(ev) {
    try {
      var target = ev.target && ev.target.closest ? ev.target.closest(KEY_SELECTOR) : null;
      if (!target) return;
      var now = Date.now();
      if (now - lastKeyAt < 35) return;
      lastKeyAt = now;
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CASIO_KEY' }));
      }
    } catch (e) {}
  }, true);

  // Bộ dẫn phím nội bộ chuẩn giao thức bridge.js (tương thích cả 580 và 880 khi chạy trực tiếp trong WebView)
  var MODEL = '${model}';
  var KEYMAP_880 = {
    on: ['on'], menu: ['home'], shift: ['shift'], optn: ['tools'],
    'cursor-up': ['up'], 'cursor-down': ['down'], 'cursor-left': ['left'], 'cursor-right': ['right'],
    clear: ['ac'], delete: ['delete'], equals: ['exe'],
    add: ['add'], subtract: ['subtract'], multiply: ['multiply'], divide: ['divide'],
    dot: ['dot'], times10: ['times-ten'], 'open-paren': ['open'], 'close-paren': ['close'],
    fraction: ['fraction'], sqrt: ['sqrt'], square: ['square'], power: ['power'], logn: ['logn'],
    sin: ['sin'], cos: ['cos'], tan: ['tan'], ans: ['ans'], 'input-x': ['x'], 'toggle-exact': ['format'],
    negative: ['shift', 'subtract'], ln: ['shift', 'logn'], log: ['shift', 'square'], reciprocal: ['shift', 'power'],
    asin: ['shift', 'sin'], acos: ['shift', 'cos'], atan: ['shift', 'tan'], abs: ['shift', 'multiply'],
    'mixed-number': ['shift', 'fraction'], nthroot: ['shift', 'sqrt'], pi: ['shift', '7'], exp: ['shift', '8'],
    percent: ['shift', 'divide'], comma: ['shift', 'close'], 'toggle-insertion': ['shift', 'delete'], approx: ['shift', 'exe']
  };
  for (var d = 0; d <= 9; d++) KEYMAP_880[String(d)] = [String(d)];

  var guide = null;
  function paintGuide() {
    var prev = document.querySelectorAll('#keypad .key.bitex-guide');
    for (var i = 0; i < prev.length; i++) prev[i].classList.remove('bitex-guide');
    if (!guide || guide.i >= guide.list.length) { guide = null; return; }
    guide.list[guide.i].classList.add('bitex-guide');
  }

  function runHighlight(names) {
    var list = [];
    if (!Array.isArray(names)) names = [];
    for (var i = 0; i < names.length; i++) {
      var name = names[i];
      if (typeof name !== 'string' || !/^[a-z0-9-]+$/.test(name)) continue;
      if (MODEL === '880') {
        var mapped = KEYMAP_880[name];
        if (!mapped) continue;
        var ok = true;
        var els = [];
        for (var j = 0; j < mapped.length; j++) {
          var el = document.querySelector('#keypad .key[data-key="' + mapped[j] + '"]');
          if (!el) { ok = false; break; }
          els.push(el);
        }
        if (ok) list.push.apply(list, els);
      } else {
        var plain = document.querySelector('#keypad .key[data-action="' + name + '"], #keypad .key[data-digit="' + name + '"]');
        if (plain) {
          list.push(plain);
        } else {
          var shifted = document.querySelector('#keypad .key[data-shift-action="' + name + '"]');
          if (shifted) {
            var shiftKey = document.querySelector('#keypad .key[data-action="shift"]');
            if (shiftKey) list.push(shiftKey);
            list.push(shifted);
          }
        }
      }
    }
    guide = list.length ? { list: list, i: 0 } : null;
    paintGuide();
    return list.length;
  }

  document.addEventListener('click', function(ev) {
    var key = ev.target && ev.target.closest ? ev.target.closest('.key') : null;
    if (guide && key && key === guide.list[guide.i]) {
      guide.i++;
      paintGuide();
    }
  }, true);

  window.addEventListener('message', function(ev) {
    var msg = ev.data;
    if (typeof msg === 'string') {
      try { msg = JSON.parse(msg); } catch (e) { return; }
    }
    if (!msg || typeof msg !== 'object') return;
    if (msg.bitex === 'highlight') {
      var count = runHighlight(msg.keys);
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CASIO_HIGHLIGHT_ACK', count: count }));
      }
    }
  });
})();
true;
`;
}

/** Nút mở Máy tính Casio gắn trên header Đề thi, Hỏi liền, Bài tập. */
export function CasioHeaderButton({
  compact = false,
  label = 'Máy tính',
}: {
  compact?: boolean;
  label?: string;
}) {
  const enabled = useCasioEnabled();
  if (!enabled) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Mở máy tính Casio ảo"
      hitSlop={6}
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        toggleCasioSheet();
      }}
      style={({ pressed }) => [
        styles.triggerBtn,
        compact && styles.triggerBtnCompact,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name="calculator-outline" size={compact ? 15 : 16} color={ACCENT} />
      <Text style={[styles.triggerBtnText, compact && styles.triggerBtnTextCompact]}>{label}</Text>
    </Pressable>
  );
}

/** Nút "✨ Dẫn phím trên máy" phát sáng từng phím trên Casio 580/880 ngay trong ngăn kéo WebView. */
export function CasioGuideButton({
  keys,
  label = '✨ Dẫn phím trên máy',
  guideTitle,
}: {
  keys: string[];
  label?: string;
  guideTitle?: string;
}) {
  const enabled = useCasioEnabled();
  const clean = sanitizeCasioKeys(keys);
  if (!enabled || clean.length === 0) return null;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        highlightCasioKeys(clean, { label: guideTitle });
      }}
      style={({ pressed }) => [styles.guideBtn, pressed && styles.pressed]}
    >
      <Text style={styles.guideBtnText}>{label}</Text>
    </Pressable>
  );
}

/**
 * Ngăn kéo Máy tính Casio ảo đôi (fx-580VN X & fx-880BTG) chạy trực tiếp trong App.
 * - Chia đôi màn hình: Tiêu chuẩn 62% (38% phía trên cuộn đọc đề tự do, KHÔNG có backdrop khóa đề),
 *   Mở rộng 76%, Thu gọn mini 44px.
 * - Giữ nguyên WebView đã khởi tạo suốt phiên để không mất Ans, A–F, Table f(x).
 */
export function CasioBottomSheet() {
  const enabled = useCasioEnabled();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [snap, setSnap] = useState<SheetSnap>('closed');
  const [model, setModel] = useState<CasioModel>('580');
  const [mountedModels, setMountedModels] = useState<{ '580': boolean; '880': boolean }>({
    '580': false,
    '880': false,
  });
  const [useFallback, setUseFallback] = useState<{ '580': boolean; '880': boolean }>({
    '580': false,
    '880': false,
  });
  const [loadedModels, setLoadedModels] = useState<{ '580': boolean; '880': boolean }>({
    '580': false,
    '880': false,
  });
  const [activeGuideLabel, setActiveGuideLabel] = useState<string>('');

  const webViewRefs = useRef<{
    '580': { injectJavaScript: (script: string) => void } | null;
    '880': { injectJavaScript: (script: string) => void } | null;
  }>({
    '580': null,
    '880': null,
  });
  const pendingHighlightRef = useRef<{ model: CasioModel; keys: string[]; label?: string } | null>(
    null,
  );

  // Đọc máy quen dùng đã lưu trong AsyncStorage
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(STORAGE_MODEL_KEY)
      .then((saved) => {
        if (active && (saved === '580' || saved === '880')) setModel(saved);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const ensureMounted = useCallback((target: CasioModel) => {
    setMountedModels((prev) => (prev[target] ? prev : { ...prev, [target]: true }));
  }, []);

  const switchModel = useCallback(
    (next: CasioModel) => {
      setModel(next);
      ensureMounted(next);
      void AsyncStorage.setItem(STORAGE_MODEL_KEY, next).catch(() => undefined);
    },
    [ensureMounted],
  );

  /** Gửi lệnh postMessage({ bitex: "highlight", id, keys }) vào WebView đang hoạt động. */
  const highlightKeys = useCallback(
    (keys: string[], targetModel: CasioModel = model, label?: string) => {
      const clean = sanitizeCasioKeys(keys);
      const wv = webViewRefs.current[targetModel];
      if (!wv) return;
      const payload = JSON.stringify({
        bitex: 'highlight',
        id: Date.now(),
        keys: clean,
      });
      wv.injectJavaScript(
        `window.postMessage(${JSON.stringify(payload)}, '*'); true;`,
      );
      setActiveGuideLabel(clean.length > 0 ? label || `Đang dẫn ${clean.length} phím` : '');
    },
    [model],
  );

  // Lắng nghe lệnh toàn cục từ các nút "Máy tính" & "Dẫn phím trên máy"
  useEffect(() => {
    if (!enabled) return;
    return subscribeCasioControl((cmd) => {
      if (cmd.action === 'close') {
        setSnap('closed');
        return;
      }
      if (cmd.action === 'open') {
        const target = cmd.model ?? model;
        if (cmd.model) switchModel(cmd.model);
        else ensureMounted(target);
        setSnap('standard');
        return;
      }
      if (cmd.action === 'toggle') {
        const target = cmd.model ?? model;
        if (cmd.model) switchModel(cmd.model);
        else ensureMounted(target);
        setSnap((cur) => (cur === 'closed' || cur === 'mini' ? 'standard' : 'closed'));
        return;
      }
      if (cmd.action === 'highlight') {
        const target = cmd.model ?? model;
        if (cmd.model) switchModel(cmd.model);
        else ensureMounted(target);
        setSnap('standard');
        if (loadedModels[target]) {
          highlightKeys(cmd.keys, target, cmd.label);
        } else {
          pendingHighlightRef.current = { model: target, keys: cmd.keys, label: cmd.label };
        }
      }
    });
  }, [enabled, model, loadedModels, ensureMounted, switchModel, highlightKeys]);

  const handleWebViewMessage = useCallback((ev: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(ev.nativeEvent.data) as { type?: string };
      if (data?.type === 'CASIO_KEY') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
      }
    } catch {
      // Bỏ qua message không phải JSON
    }
  }, []);

  if (!enabled) return null;

  const hasMountedAny = mountedModels['580'] || mountedModels['880'];
  if (!hasMountedAny) return null;

  const bottomInset = Platform.OS === 'android' ? Math.max(insets.bottom, 6) : insets.bottom;
  const standardHeight = Math.round(windowHeight * 0.62);
  const expandedHeight = Math.round(windowHeight * 0.76);
  const miniHeight = 44 + bottomInset;

  const isClosed = snap === 'closed';
  const isMini = snap === 'mini';
  const sheetHeight =
    isClosed
      ? 0
      : isMini
        ? miniHeight
        : snap === 'expanded'
          ? expandedHeight
          : standardHeight;

  return (
    <View style={styles.overlayRoot} pointerEvents="box-none">
      <View
        style={[
          styles.sheet,
          {
            height: isClosed ? 1 : sheetHeight,
            paddingBottom: isClosed ? 0 : bottomInset,
            opacity: isClosed ? 0 : 1,
          },
          isClosed && styles.sheetClosedHidden,
        ]}
        pointerEvents={isClosed ? 'none' : 'auto'}
      >
        {/* Thanh điều khiển mép trên */}
        {isMini ? (
          <View style={styles.miniBar}>
            <Pressable
              style={styles.miniExpandArea}
              onPress={() => {
                void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                setSnap('standard');
              }}
            >
              <Ionicons name="calculator" size={18} color={ACCENT} />
              <Text style={styles.miniBarText}>
                Casio {CASIO_URLS[model].label} · Chạm để mở rộng
              </Text>
              <Ionicons name="chevron-up" size={18} color={ACCENT} />
            </Pressable>
            <Pressable
              hitSlop={8}
              style={styles.iconBtn}
              onPress={() => setSnap('closed')}
              accessibilityLabel="Đóng máy tính Casio"
            >
              <Ionicons name="close" size={18} color="#4A5750" />
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.topHandleBar}>
              <View style={styles.modelTabs}>
                {(['580', '880'] as const).map((m) => {
                  const active = model === m;
                  return (
                    <Pressable
                      key={m}
                      style={[styles.modelTab, active && styles.modelTabActive]}
                      onPress={() => {
                        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                          () => undefined,
                        );
                        switchModel(m);
                      }}
                    >
                      <Text style={[styles.modelTabText, active && styles.modelTabTextActive]}>
                        {CASIO_URLS[m].label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.snapActions}>
                <Pressable
                  style={[styles.snapChip, snap === 'expanded' && styles.snapChipActive]}
                  onPress={() => setSnap(snap === 'expanded' ? 'standard' : 'expanded')}
                  accessibilityLabel={snap === 'expanded' ? 'Thu về 62%' : 'Mở rộng 76%'}
                >
                  <Text
                    style={[
                      styles.snapChipText,
                      snap === 'expanded' && styles.snapChipTextActive,
                    ]}
                  >
                    {snap === 'expanded' ? '62%' : '76%'}
                  </Text>
                </Pressable>
                <Pressable
                  hitSlop={6}
                  style={styles.iconBtn}
                  onPress={() => setSnap('mini')}
                  accessibilityLabel="Thu gọn thành thanh mini 44px"
                >
                  <Ionicons name="remove" size={18} color="#3A4740" />
                </Pressable>
                <Pressable
                  hitSlop={6}
                  style={styles.iconBtn}
                  onPress={() => setSnap('closed')}
                  accessibilityLabel="Đóng máy tính (giữ nguyên phép tính)"
                >
                  <Ionicons name="close" size={18} color="#3A4740" />
                </Pressable>
              </View>
            </View>

            {activeGuideLabel ? (
              <View style={styles.guideBanner}>
                <Text style={styles.guideBannerText} numberOfLines={1}>
                  ✨ {activeGuideLabel} — bấm phím đang phát sáng
                </Text>
                <Pressable onPress={() => highlightKeys([], model)}>
                  <Text style={styles.guideClearText}>Tắt</Text>
                </Pressable>
              </View>
            ) : null}
          </>
        )}

        {/* Vùng WebView: LUÔN giữ mounted cho các đời máy đã mở để không mất Ans / A–F / Table */}
        <View
          style={[
            styles.webviewHost,
            (isMini || isClosed) && styles.webviewHostHidden,
          ]}
          pointerEvents={isMini || isClosed ? 'none' : 'auto'}
        >
          {(['580', '880'] as const).map((m) => {
            if (!mountedModels[m]) return null;
            const active = model === m;
            const uri = useFallback[m] ? CASIO_URLS[m].fallback : CASIO_URLS[m].primary;
            return (
              <View
                key={m}
                style={[styles.webviewLayer, active ? styles.layerActive : styles.layerInactive]}
                pointerEvents={active ? 'auto' : 'none'}
              >
                {!loadedModels[m] ? (
                  <View style={styles.loadingMask}>
                    <ActivityIndicator size="small" color={ACCENT} />
                    <Text style={styles.loadingText}>Đang mở Casio {CASIO_URLS[m].label}…</Text>
                  </View>
                ) : null}
                <WebView
                  ref={(el) => {
                    webViewRefs.current[m] = el;
                  }}
                  source={{ uri }}
                  style={styles.webview}
                  cacheEnabled={true}
                  domStorageEnabled={true}
                  javaScriptEnabled={true}
                  bounces={false}
                  overScrollMode="never"
                  scalesPageToFit={true}
                  showsVerticalScrollIndicator={false}
                  showsHorizontalScrollIndicator={false}
                  setBuiltInZoomControls={false}
                  injectedJavaScript={buildCasioInjectedJs(m)}
                  onMessage={handleWebViewMessage}
                  onLoadEnd={() => {
                    setLoadedModels((prev) => (prev[m] ? prev : { ...prev, [m]: true }));
                    const pending = pendingHighlightRef.current;
                    if (pending && pending.model === m) {
                      pendingHighlightRef.current = null;
                      setTimeout(() => {
                        highlightKeys(pending.keys, m, pending.label);
                      }, 350);
                    }
                  }}
                  onError={() => {
                    if (!useFallback[m]) {
                      setUseFallback((prev) => ({ ...prev, [m]: true }));
                    }
                  }}
                  onHttpError={(e) => {
                    if (!useFallback[m] && e.nativeEvent.statusCode >= 400) {
                      setUseFallback((prev) => ({ ...prev, [m]: true }));
                    }
                  }}
                />
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 999,
    justifyContent: 'flex-end',
  },
  sheet: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1.5,
    borderColor: '#C5DDD1',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
    elevation: 18,
    overflow: 'hidden',
  },
  sheetClosedHidden: {
    position: 'absolute',
    left: -9999,
    bottom: -9999,
    borderTopWidth: 0,
    elevation: 0,
  },
  topHandleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: '#F4F7F5',
    borderBottomWidth: 1,
    borderBottomColor: '#E1EAE5',
    gap: 8,
  },
  modelTabs: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D6E2DC',
    padding: 2,
    gap: 2,
  },
  modelTab: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  modelTabActive: {
    backgroundColor: ACCENT,
  },
  modelTabText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#4F5D56',
  },
  modelTabTextActive: {
    color: '#FFFFFF',
  },
  snapActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  snapChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1DDD6',
    backgroundColor: '#FFFFFF',
  },
  snapChipActive: {
    borderColor: ACCENT,
    backgroundColor: '#E6F4EC',
  },
  snapChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4A5750',
  },
  snapChipTextActive: {
    color: ACCENT,
  },
  iconBtn: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D5E0DA',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBar: {
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    backgroundColor: '#F1F8F4',
    gap: 8,
  },
  miniExpandArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
  },
  miniBarText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '800',
    color: ACCENT,
  },
  guideBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#FFFBEB',
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
    gap: 8,
  },
  guideBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#92400E',
  },
  guideClearText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#B45309',
  },
  webviewHost: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#E9ECE9',
  },
  webviewHostHidden: {
    height: 0,
    flex: 0,
    opacity: 0,
    overflow: 'hidden',
  },
  webviewLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  layerActive: {
    opacity: 1,
    zIndex: 2,
  },
  layerInactive: {
    opacity: 0,
    zIndex: 1,
    left: -9999,
    right: 9999,
  },
  webview: {
    flex: 1,
    backgroundColor: '#E9ECE9',
  },
  loadingMask: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 5,
    backgroundColor: '#F4F7F5',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#526058',
  },
  triggerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#E6F4EC',
    borderWidth: 1,
    borderColor: '#A9D3BC',
  },
  triggerBtnCompact: {
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  triggerBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: ACCENT,
  },
  triggerBtnTextCompact: {
    fontSize: 12,
  },
  guideBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#F59E0B',
    alignSelf: 'flex-start',
  },
  guideBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#B45309',
  },
  pressed: {
    opacity: 0.72,
  },
});

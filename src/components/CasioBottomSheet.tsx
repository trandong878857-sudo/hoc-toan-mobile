import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  PanResponder,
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
const STORAGE_VIEW_MODE_KEY = 'ht:casio-mobile-view';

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
type ViewMode = 'scroll' | 'fit';

/**
 * Script nhẹ tiêm vào WebView Casio:
 * 1) Khóa double-tap zoom nhưng bật touch-action: pan-y để cuộn dọc mượt từ LCD tới hàng phím đáy (0, Ans, =/EXE).
 * 2) Chặn bôi đen chữ (-webkit-user-select: none).
 * 3) Chỉ gửi CASIO_KEY để rung Haptics khi chạm đúng nút phím Casio (không rung khi vuốt cuộn vỏ máy hoặc đang trượt ngón tay).
 * 4) Hỗ trợ chế độ Fit ("Thu vừa khít khung") <-> Scroll ("Phóng to dễ bấm — cuộn dọc") và dẫn phím bridge.js { bitex: "highlight" }.
 */
function buildCasioInjectedJs(model: CasioModel, initialViewMode: ViewMode): string {
  return `
(function() {
  if (window.__htCasioRnInjectedV2) return;
  window.__htCasioRnInjectedV2 = true;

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
      'html, body { height: auto !important; min-height: 100% !important; overflow-x: hidden !important; overflow-y: auto !important; overscroll-behavior: contain !important; -webkit-overflow-scrolling: touch !important; -webkit-tap-highlight-color: transparent !important; }' +
      'main.app-shell, .app-shell, #device-stage, .device-stage { height: auto !important; min-height: 100% !important; overflow: visible !important; }' +
      'body { padding-bottom: 20px !important; }' +
      '*, *::before, *::after { -webkit-user-select: none !important; user-select: none !important; -webkit-touch-callout: none !important; touch-action: pan-y !important; }' +
      'html.ht-rn-fit, html.ht-rn-fit body { height: 100% !important; overflow: hidden !important; padding-bottom: 0 !important; }' +
      '.bitex-guide { outline: 3px solid #f59e0b !important; box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.55) !important; animation: htGuidePulse 0.9s infinite alternate !important; }' +
      '@keyframes htGuidePulse { from { filter: brightness(1.05); } to { filter: brightness(1.3); } }';
    document.head.appendChild(style);
  } catch (e) {}

  // Chỉ rung khi chạm đúng nút phím bấm (KHÔNG rung khi vuốt cuộn vỏ máy hoặc đang trượt ngón tay)
  var KEY_SEL = '#keypad .key, .key[data-key], .key[data-action], .key[data-digit], button[data-key], button[data-action], button[data-digit]';
  var tapState = null;
  var lastVibrateAt = 0;

  document.addEventListener('pointerdown', function(ev) {
    try {
      var keyEl = ev.target && ev.target.closest ? ev.target.closest(KEY_SEL) : null;
      if (!keyEl) {
        tapState = null;
        return;
      }
      tapState = {
        id: ev.pointerId,
        x: ev.clientX,
        y: ev.clientY,
        moved: false
      };
    } catch (e) {}
  }, true);

  document.addEventListener('pointermove', function(ev) {
    if (!tapState || ev.pointerId !== tapState.id) return;
    var dx = ev.clientX - tapState.x;
    var dy = ev.clientY - tapState.y;
    if (dx * dx + dy * dy > 64) {
      tapState.moved = true;
    }
  }, true);

  document.addEventListener('pointerup', function(ev) {
    try {
      if (!tapState || ev.pointerId !== tapState.id) return;
      var shouldVibrate = !tapState.moved;
      tapState = null;
      if (!shouldVibrate) return;
      var now = Date.now();
      if (now - lastVibrateAt < 30) return;
      lastVibrateAt = now;
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CASIO_KEY' }));
      }
    } catch (e) {}
  }, true);

  document.addEventListener('pointercancel', function() { tapState = null; }, true);
  window.addEventListener('scroll', function() { if (tapState) tapState.moved = true; }, { passive: true });

  // Chế độ Thu vừa khít khung (Fit) <-> Phóng to dễ bấm (Scroll)
  var currentViewMode = '${initialViewMode}';
  function getStageEl() {
    return document.querySelector('#device-stage') || document.querySelector('.calculator') || document.querySelector('.device') || document.body;
  }
  function applyRnViewMode(mode) {
    currentViewMode = mode === 'fit' ? 'fit' : 'scroll';
    var el = getStageEl();
    if (!el) return;
    el.style.transform = '';
    el.style.transformOrigin = 'top center';
    document.documentElement.classList.remove('ht-rn-fit');
    if (currentViewMode === 'fit') {
      document.documentElement.classList.add('ht-rn-fit');
      var rect = el.getBoundingClientRect();
      var vw = Math.max(180, window.innerWidth - 6);
      var vh = Math.max(200, window.innerHeight - 6);
      if (rect.width > 0 && rect.height > 0) {
        var scale = Math.min(vw / rect.width, vh / rect.height, 1);
        if (scale < 0.995) {
          el.style.transform = 'scale(' + scale.toFixed(4) + ')';
          el.style.transformOrigin = 'top center';
        }
      }
      window.scrollTo(0, 0);
    }
  }
  window.addEventListener('resize', function() {
    if (currentViewMode === 'fit') applyRnViewMode('fit');
  });
  setTimeout(function() { applyRnViewMode(currentViewMode); }, 180);

  // Bộ dẫn phím nội bộ chuẩn giao thức bridge.js (tương thích cả 580 và 880)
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
    var target = guide.list[guide.i];
    target.classList.add('bitex-guide');
    if (currentViewMode !== 'fit' && target.scrollIntoView) {
      try { target.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {}
    }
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
    } else if (msg.bitex === 'ht-view') {
      applyRnViewMode(msg.mode === 'fit' ? 'fit' : 'scroll');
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
 * Ngăn kéo Máy tính Casio ảo đôi (fx-580VN X & fx-880BTG) chạy trực tiếp trong App iOS & Android:
 * - PanResponder kéo chiều cao ngăn kéo (80% / 62% / mini 44px) CHỈ gắn vào Thanh nắm đỉnh (>= 44px).
 * - Vùng WebView bật scrollEnabled + nestedScrollEnabled + showsVerticalScrollIndicator để vuốt cuộn dọc mượt trên cả Android & iOS.
 * - Phần đề phía trên không có backdrop khóa nên học sinh vẫn vuốt cuộn đọc đề bình thường.
 * - Giữ WebView không unmount suốt phiên để bảo toàn Ans, biến nhớ A–F và bảng Table.
 */
export function CasioBottomSheet() {
  const enabled = useCasioEnabled();
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [snap, setSnap] = useState<SheetSnap>('closed');
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [model, setModel] = useState<CasioModel>('580');
  const [viewMode, setViewMode] = useState<ViewMode>('scroll');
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

  const bottomInset = Platform.OS === 'android' ? Math.max(insets.bottom, 6) : insets.bottom;
  const standardHeight = Math.round(windowHeight * 0.62);
  const expandedHeight = Math.round(windowHeight * 0.8);
  const miniHeight = 44 + bottomInset;

  const snapToHeight = useCallback(
    (s: SheetSnap): number => {
      if (s === 'closed') return 0;
      if (s === 'mini') return miniHeight;
      if (s === 'expanded') return expandedHeight;
      return standardHeight;
    },
    [expandedHeight, miniHeight, standardHeight],
  );

  const currentHeightRef = useRef(standardHeight);
  currentHeightRef.current = dragHeight ?? snapToHeight(snap);

  // Đọc máy quen dùng và chế độ Fit/Cuộn đã lưu trong AsyncStorage
  useEffect(() => {
    let active = true;
    void Promise.all([
      AsyncStorage.getItem(STORAGE_MODEL_KEY),
      AsyncStorage.getItem(STORAGE_VIEW_MODE_KEY),
    ])
      .then(([savedModel, savedView]) => {
        if (!active) return;
        if (savedModel === '580' || savedModel === '880') setModel(savedModel);
        if (savedView === 'fit' || savedView === 'scroll') setViewMode(savedView);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  const ensureMounted = useCallback((target: CasioModel) => {
    setMountedModels((prev) => (prev[target] ? prev : { ...prev, [target]: true }));
  }, []);

  const postViewMode = useCallback((targetModel: CasioModel, nextMode: ViewMode) => {
    const wv = webViewRefs.current[targetModel];
    if (!wv) return;
    const payload = JSON.stringify({ bitex: 'ht-view', mode: nextMode });
    wv.injectJavaScript(`window.postMessage(${JSON.stringify(payload)}, '*'); true;`);
  }, []);

  const switchModel = useCallback(
    (next: CasioModel) => {
      setModel(next);
      ensureMounted(next);
      void AsyncStorage.setItem(STORAGE_MODEL_KEY, next).catch(() => undefined);
      setTimeout(() => postViewMode(next, viewMode), 160);
    },
    [ensureMounted, postViewMode, viewMode],
  );

  const toggleViewMode = useCallback(() => {
    const next: ViewMode = viewMode === 'fit' ? 'scroll' : 'fit';
    setViewMode(next);
    void AsyncStorage.setItem(STORAGE_VIEW_MODE_KEY, next).catch(() => undefined);
    postViewMode('580', next);
    postViewMode('880', next);
  }, [postViewMode, viewMode]);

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
      wv.injectJavaScript(`window.postMessage(${JSON.stringify(payload)}, '*'); true;`);
      setActiveGuideLabel(clean.length > 0 ? label || `Đang dẫn ${clean.length} phím` : '');
    },
    [model],
  );

  // PanResponder CHỈ gắn vào Thanh nắm đỉnh ngăn kéo (>= 44px) — KHÔNG đụng vào vùng vuốt cuộn dọc WebView
  const dragStartHeightRef = useRef(standardHeight);
  const headerPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_evt, gesture) => Math.abs(gesture.dy) > 6,
        onPanResponderGrant: () => {
          dragStartHeightRef.current = currentHeightRef.current;
        },
        onPanResponderMove: (_evt, gesture) => {
          const next = Math.max(
            miniHeight,
            Math.min(expandedHeight, Math.round(dragStartHeightRef.current - gesture.dy)),
          );
          setDragHeight(next);
        },
        onPanResponderRelease: (_evt, gesture) => {
          const finalH = Math.max(
            miniHeight,
            Math.min(expandedHeight, Math.round(dragStartHeightRef.current - gesture.dy)),
          );
          setDragHeight(null);

          // Ưu tiên hướng vuốt nhanh (velocity), sau đó mới theo khoảng cách gần nhất
          if (gesture.vy < -0.55) {
            setSnap(finalH > standardHeight * 0.85 ? 'expanded' : 'standard');
            return;
          }
          if (gesture.vy > 0.55) {
            setSnap(finalH < standardHeight * 0.9 ? 'mini' : 'standard');
            return;
          }
          const dExp = Math.abs(finalH - expandedHeight);
          const dStd = Math.abs(finalH - standardHeight);
          const dMin = Math.abs(finalH - miniHeight);
          if (dExp <= dStd && dExp <= dMin) setSnap('expanded');
          else if (dMin <= dStd && dMin < dExp) setSnap('mini');
          else setSnap('standard');
        },
        onPanResponderTerminate: () => {
          setDragHeight(null);
        },
      }),
    [expandedHeight, miniHeight, standardHeight],
  );

  // Cập nhật Fit khi chiều cao ngăn kéo thay đổi
  useEffect(() => {
    if (snap !== 'closed' && snap !== 'mini' && viewMode === 'fit') {
      const t = setTimeout(() => postViewMode(model, 'fit'), 120);
      return () => clearTimeout(t);
    }
  }, [snap, viewMode, model, postViewMode]);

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

  const isClosed = snap === 'closed' && dragHeight === null;
  const isMini = snap === 'mini' && dragHeight === null;
  const effectiveHeight = isClosed ? 1 : (dragHeight ?? snapToHeight(snap));

  return (
    <View style={styles.overlayRoot} pointerEvents="box-none">
      <View
        style={[
          styles.sheet,
          {
            height: effectiveHeight,
            paddingBottom: isClosed ? 0 : bottomInset,
            opacity: isClosed ? 0 : 1,
          },
          isClosed && styles.sheetClosedHidden,
        ]}
        pointerEvents={isClosed ? 'none' : 'auto'}
      >
        {/* THANH NẮM ĐỈNH NGĂN KÉO (>= 44px): PanResponder kéo chiều cao CHỈ gắn ở đây */}
        <View {...headerPanResponder.panHandlers} style={styles.dragHeaderWrap}>
          <View style={styles.dragPillRow}>
            <View style={styles.dragPill} />
          </View>

          {isMini ? (
            <View style={styles.miniBar}>
              <Pressable
                style={styles.miniExpandArea}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                  setSnap('standard');
                }}
              >
                <Ionicons name="calculator" size={17} color={ACCENT} />
                <Text style={styles.miniBarText}>
                  Casio {CASIO_URLS[model].label} · Kéo lên hoặc chạm mở rộng
                </Text>
                <Ionicons name="chevron-up" size={18} color={ACCENT} />
              </Pressable>
              <Pressable
                hitSlop={8}
                style={styles.iconBtn}
                onPress={() => setSnap('closed')}
                accessibilityLabel="Đóng máy tính Casio"
              >
                <Ionicons name="close" size={17} color="#4A5750" />
              </Pressable>
            </View>
          ) : (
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
                  style={[styles.snapChip, viewMode === 'fit' && styles.snapChipActive]}
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(
                      () => undefined,
                    );
                    toggleViewMode();
                  }}
                  accessibilityLabel={
                    viewMode === 'fit'
                      ? 'Chuyển sang phóng to dễ bấm (cuộn dọc)'
                      : 'Thu vừa khít khung (Fit)'
                  }
                >
                  <Text
                    style={[
                      styles.snapChipText,
                      viewMode === 'fit' && styles.snapChipTextActive,
                    ]}
                  >
                    {viewMode === 'fit' ? 'Cuộn' : 'Fit'}
                  </Text>
                </Pressable>
                <Pressable
                  style={[styles.snapChip, snap === 'expanded' && styles.snapChipActive]}
                  onPress={() => setSnap(snap === 'expanded' ? 'standard' : 'expanded')}
                  accessibilityLabel={snap === 'expanded' ? 'Thu về mức chuẩn 62%' : 'Mở rộng 80%'}
                >
                  <Text
                    style={[
                      styles.snapChipText,
                      snap === 'expanded' && styles.snapChipTextActive,
                    ]}
                  >
                    {snap === 'expanded' ? '62%' : '80%'}
                  </Text>
                </Pressable>
                <Pressable
                  hitSlop={6}
                  style={styles.iconBtn}
                  onPress={() => setSnap('mini')}
                  accessibilityLabel="Thu gọn thành thanh mini 44px"
                >
                  <Ionicons name="remove" size={17} color="#3A4740" />
                </Pressable>
                <Pressable
                  hitSlop={6}
                  style={styles.iconBtn}
                  onPress={() => setSnap('closed')}
                  accessibilityLabel="Đóng máy tính (giữ nguyên phép tính)"
                >
                  <Ionicons name="close" size={17} color="#3A4740" />
                </Pressable>
              </View>
            </View>
          )}
        </View>

        {!isMini && activeGuideLabel ? (
          <View style={styles.guideBanner}>
            <Text style={styles.guideBannerText} numberOfLines={1}>
              ✨ {activeGuideLabel} — bấm phím đang phát sáng
            </Text>
            <Pressable onPress={() => highlightKeys([], model)}>
              <Text style={styles.guideClearText}>Tắt</Text>
            </Pressable>
          </View>
        ) : null}

        {/* VÙNG WEBVIEW: scrollEnabled + nestedScrollEnabled + showsVerticalScrollIndicator cho Android & iOS */}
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
                  scrollEnabled={true}
                  nestedScrollEnabled={true}
                  showsVerticalScrollIndicator={true}
                  showsHorizontalScrollIndicator={false}
                  bounces={false}
                  overScrollMode="never"
                  scalesPageToFit={true}
                  setBuiltInZoomControls={false}
                  injectedJavaScript={buildCasioInjectedJs(m, viewMode)}
                  onMessage={handleWebViewMessage}
                  onLoadEnd={() => {
                    setLoadedModels((prev) => (prev[m] ? prev : { ...prev, [m]: true }));
                    postViewMode(m, viewMode);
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
  dragHeaderWrap: {
    minHeight: 44,
    backgroundColor: '#F4F7F5',
    borderBottomWidth: 1,
    borderBottomColor: '#E1EAE5',
  },
  dragPillRow: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 6,
    paddingBottom: 2,
  },
  dragPill: {
    width: 42,
    height: 4.5,
    borderRadius: 999,
    backgroundColor: '#B8C9C0',
  },
  topHandleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingTop: 3,
    paddingBottom: 7,
    gap: 6,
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
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  modelTabActive: {
    backgroundColor: ACCENT,
  },
  modelTabText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F5D56',
  },
  modelTabTextActive: {
    color: '#FFFFFF',
  },
  snapActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  snapChip: {
    paddingHorizontal: 8,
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
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4A5750',
  },
  snapChipTextActive: {
    color: ACCENT,
  },
  iconBtn: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D5E0DA',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBar: {
    height: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 4,
    gap: 8,
  },
  miniExpandArea: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  miniBarText: {
    flex: 1,
    fontSize: 12.5,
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

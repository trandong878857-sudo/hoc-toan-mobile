import Ionicons from '@expo/vector-icons/Ionicons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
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
  getActiveCasioAnswerTarget,
  highlightCasioKeys,
  normalizeCasioExportedResult,
  sanitizeCasioKeys,
  setCasioSheetInset,
  subscribeCasioControl,
  toggleCasioSheet,
  useCasioEnabled,
  type CasioModel,
} from '../lib/casioControl';
import { ACCENT } from './ui';

const STORAGE_MODEL_KEY = 'ht:casio-model';
const STORAGE_VIEW_MODE_KEY = 'ht:casio-mobile-view-v3';

const CASIO_URLS: Record<CasioModel, { primary: string; fallback: string; label: string }> = {
  '580': {
    primary: 'https://hocgihocdi.online/casio-proxy/580/?v=k4v4',
    fallback: 'https://bitex-calculator-beta.netlify.app/',
    label: 'fx-580VN X',
  },
  '880': {
    primary: 'https://hocgihocdi.online/casio-proxy/880/?v=k4v4',
    fallback: 'https://fx880btgplus.netlify.app/',
    label: 'fx-880BTG',
  },
};

type SheetSnap = 'closed' | 'mini' | 'standard' | 'expanded';
type ViewMode = 'fit' | 'scroll';

/**
 * Script tiêm vào WebView Casio (hoạt động mượt cả qua Reverse-Proxy lẫn khi rơi về link Netlify gốc):
 * 1) Ẩn sạch thanh công cụ ngoài luồng (.app-toolbar, #install-shortcut, #app-menu-button, #utility-dialog).
 * 2) Nhận { hocgihocdi: "setViewMode", mode: "fit" | "scroll", zoom } giữ nguyên width thiết kế gốc (375px / 506px) và scale(s) từ top center.
 * 3) Rung Haptics thụ động tại pointerdown (KHÔNG stopImmediatePropagation chặn sự kiện gốc của 580/880), chỉ lọc click đúp cùng 1 phím < 45ms.
 * 4) Nhận { hocgihocdi: "scrollRatio", ratio } / "scrollTop" / "scrollBottom" từ Dải cuộn nhanh 28px native bên phải & báo vị trí cuộn về native.
 * 5) Hỗ trợ { bitex: "export", id } (nghe phản hồi bridge.js + fallback đọc trực tiếp LCD/engine) và { bitex: "highlight", id, keys }.
 */
function buildCasioInjectedJs(model: CasioModel, initialViewMode: ViewMode): string {
  const initialZoom = initialViewMode === 'scroll' ? 1.05 : 1;
  return `
(function() {
  if (window.__htCasioRnInjectedV3) return;
  window.__htCasioRnInjectedV3 = true;

  function postRN(obj) {
    try {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(obj));
      }
    } catch (e) {}
  }

  try {
    var vp = document.querySelector('meta[name="viewport"]');
    if (!vp) {
      vp = document.createElement('meta');
      vp.name = 'viewport';
      document.head.appendChild(vp);
    }
    vp.setAttribute('content', 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover');
  } catch (e) {}

  // Luôn ẩn sạch thanh công cụ ngoài luồng (đặc biệt khi rơi về Netlify fallback);
  // chỉ tiêm CSS fallback bổ sung cho Mini-LCD & layout khi proxy chưa tiêm #ht-casio-patch-style.
  var hasProxyStyle = Boolean(document.getElementById('ht-casio-patch-style'));
  try {
    var rnStyle = document.createElement('style');
    rnStyle.id = 'ht-rn-casio-style';
    var baseCss =
      '.app-toolbar, #install-shortcut, #app-menu-button, #utility-dialog { display: none !important; }' +
      '*, *::before, *::after { -webkit-user-select: none !important; user-select: none !important; -webkit-touch-callout: none !important; -webkit-tap-highlight-color: transparent !important; }' +
      '.calculator, .device, #device, #device-stage, .device-stage { transform-origin: top center !important; }' +
      '.calculator .key::after, .device .key::after { content: none !important; pointer-events: none !important; }' +
      'html.ht-mode-scroll .calculator, html.ht-mode-scroll .device { --device-width: min(calc(326px * var(--hg-zoom, 1.05)), calc(100vw - 4px)) !important; width: var(--device-width) !important; max-width: calc(100vw - 4px) !important; height: auto !important; max-height: none !important; transform: none !important; transform-origin: top center !important; flex-shrink: 0 !important; margin: 0 auto !important; }' +
      '.bitex-guide { outline: 3px solid #f59e0b !important; box-shadow: 0 0 0 4px rgba(245, 158, 11, 0.55) !important; animation: htGuidePulse 0.9s infinite alternate !important; }' +
      '@keyframes htGuidePulse { from { filter: brightness(1.05); } to { filter: brightness(1.3); } }';
    var fallbackOnlyCss = hasProxyStyle
      ? ''
      : 'html.ht-mode-scroll, html.ht-mode-scroll body { height: auto !important; min-height: 100% !important; overflow-x: hidden !important; overflow-y: auto !important; -webkit-overflow-scrolling: touch !important; }' +
        'html.ht-mode-scroll .app-shell, html.ht-mode-scroll main.app-shell, html.ht-mode-scroll #device-stage, html.ht-mode-scroll .device-stage { height: auto !important; min-height: auto !important; overflow: visible !important; display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: flex-start !important; padding: 6px 2px 24px !important; }' +
        'html.ht-mode-fit, html.ht-mode-fit body { width: 100% !important; max-width: 100% !important; height: 100% !important; max-height: 100% !important; overflow: hidden !important; margin: 0 !important; padding: 0 !important; }' +
        'html.ht-mode-fit body { display: flex !important; align-items: flex-start !important; justify-content: center !important; }' +
        'html.ht-mode-fit .app-shell, html.ht-mode-fit main.app-shell, html.ht-mode-fit #device-stage, html.ht-mode-fit .device-stage { width: 100% !important; height: 100% !important; overflow: hidden !important; display: flex !important; flex-direction: column !important; align-items: center !important; justify-content: flex-start !important; }' +
        'html.ht-mode-fit .calculator { width: 375px !important; min-width: 375px !important; max-width: none !important; height: auto !important; max-height: none !important; flex-shrink: 0 !important; transform-origin: top center !important; margin: 0 !important; }' +
        'html.ht-mode-fit .device { width: 506px !important; min-width: 506px !important; max-width: none !important; height: auto !important; max-height: none !important; flex-shrink: 0 !important; transform-origin: top center !important; margin: 0 !important; }' +
        '#ht-mini-lcd { position: sticky; top: 0; left: 0; right: 0; z-index: 40; display: none; align-items: center; justify-content: space-between; gap: 6px; padding: 5px 8px; background: #18251f; border-bottom: 1.5px solid #2e4a3d; box-shadow: 0 2px 8px rgba(0,0,0,0.22); color: #e7f6ee; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; width: 100%; box-sizing: border-box; }' +
        '#ht-mini-lcd.ht-mini-visible { display: flex !important; }' +
        '#ht-mini-lcd-content { flex: 1; min-width: 0; max-height: 44px; overflow: hidden; font-size: 12.5px; font-weight: 700; line-height: 1.25; white-space: nowrap; text-overflow: ellipsis; color: #d6f5e3; }' +
        '#ht-mini-lcd-top { flex: 0 0 auto; border: 1px solid rgba(255,255,255,0.25); background: #0b6b4f; color: #ffffff; border-radius: 999px; padding: 3px 8px; font-size: 11px; font-weight: 800; }';
    rnStyle.textContent = baseCss + fallbackOnlyCss;
    document.head.appendChild(rnStyle);
  } catch (e) {}

  // --- Máy trạng thái cảm ứng thống nhất V4 (Chặn tuyệt đối nhảy 2 số 9 -> 99 trên Galaxy Tab 4 / Android WebView & iOS, giữ đủ 99 khi bấm 2 lần thật) ---
  (function installHtCasioTouchFixV2() {
    if (window.__htCasioTouchFixV2) return;
    window.__htCasioTouchFixV2 = true;

    var DEBOUNCE_MS = 35;
    var DUP_CLICK_MS = 45;
    var GAP_RADIUS_PX = 5;
    var GHOST_CLICK_WINDOW_MS = 950;
    var KEY_SELECTOR = '.key:not(.key-locked), button[data-key]:not(.key-locked), button[data-digit]:not(.key-locked), button[data-action]:not(.key-locked)';

    var activePointers = new Set();
    var press = null; // { id, key, startX, startY, scrolled, firedOnDown }
    var lastTouchAt = -1e9;
    var lastSyntheticDispatchAt = -1e9;
    var lastSyntheticKey = null;
    var lastDesktopClickAt = -1e9;
    var lastDesktopClickKey = null;
    var lastHapticAt = -1e9;
    var dispatchingProxyClick = false;

    function notifyRnHaptic(keyEl) {
      var now = performance.now();
      if (now - lastHapticAt < DEBOUNCE_MS) return;
      lastHapticAt = now;
      try {
        if (window.ReactNativeWebView && typeof window.ReactNativeWebView.postMessage === 'function') {
          var label = (keyEl && (keyEl.getAttribute('data-key') || keyEl.getAttribute('data-digit') || keyEl.getAttribute('data-action') || keyEl.id || keyEl.textContent || '')).trim().slice(0, 24);
          window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'CASIO_KEY', key: label }));
        }
      } catch (err) {}
    }

    function getKeypadEl() {
      return document.getElementById('keypad') || document.querySelector('.keypad');
    }

    function isDialogOpen() {
      return Boolean(document.querySelector('dialog[open]'));
    }

    function isScrollMode() {
      return document.documentElement && document.documentElement.classList && document.documentElement.classList.contains('ht-mode-scroll');
    }

    function findNearestGapKey(clientX, clientY) {
      var keypad = getKeypadEl();
      if (!keypad || isDialogOpen()) return null;
      var keys = keypad.querySelectorAll('.key:not(.key-locked)');
      var bestKey = null;
      var bestDist = GAP_RADIUS_PX + 0.001;
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var r = k.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
          return k;
        }
        // Đón thêm nhãn phụ phía trên phím hàm mỏng (sin^-1 / ln / tan^-1) tối đa 38% chiều cao hoặc 5px khe mà không lấn phím hàng trên
        var padTop = Math.min(8, Math.max(GAP_RADIUS_PX, r.height * 0.36));
        var dx = Math.max(r.left - clientX, 0, clientX - r.right);
        var dy = clientY < r.top ? (r.top - clientY <= padTop ? (r.top - clientY) * 0.55 : r.top - clientY) : Math.max(0, clientY - r.bottom);
        var dist = Math.hypot(dx, dy);
        if (dist <= GAP_RADIUS_PX && dist < bestDist) {
          bestDist = dist;
          bestKey = k;
        }
      }
      return bestKey;
    }

    function resolveKeypadKey(clientX, clientY, target) {
      if (isDialogOpen()) return null;
      var direct = target && target.closest ? target.closest(KEY_SELECTOR) : null;
      if (direct) return direct;
      var keypad = getKeypadEl();
      if (keypad && target && keypad.contains && keypad.contains(target)) {
        return findNearestGapKey(clientX, clientY);
      }
      return findNearestGapKey(clientX, clientY);
    }

    function staysWithinSlop(p, clientX, clientY) {
      var r = p.key.getBoundingClientRect();
      var slop = Math.max(14, Math.min(22, r.height * 0.55));
      return (
        clientX >= r.left - slop &&
        clientX <= r.right + slop &&
        clientY >= r.top - slop - 4 &&
        clientY <= r.bottom + slop
      );
    }

    function clearPress() {
      if (press && press.key && press.key.classList) {
        press.key.classList.remove('touch-pressed');
      }
      press = null;
    }

    function resetAll() {
      clearPress();
      activePointers.clear();
    }

    window.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      var now = performance.now();
      lastTouchAt = now;
      activePointers.add(e.pointerId);
      if (activePointers.size > 1) {
        clearPress();
        return;
      }
      var key = resolveKeypadKey(e.clientX, e.clientY, e.target);
      if (!key) return;

      var scrollMode = isScrollMode();
      if (!scrollMode) {
        e.preventDefault();
      }
      // Chặn sự kiện pointerdown lan xuống gây kích hoạt kép với click tổng hợp bên dưới
      e.stopImmediatePropagation();

      var firedOnDown = false;
      if (!scrollMode) {
        if (now - lastSyntheticDispatchAt < DEBOUNCE_MS) {
          return;
        }
        lastSyntheticDispatchAt = now;
        lastSyntheticKey = key;
        firedOnDown = true;
        notifyRnHaptic(key);
        dispatchingProxyClick = true;
        try {
          key.click();
        } finally {
          dispatchingProxyClick = false;
        }
      }

      press = {
        id: e.pointerId,
        key: key,
        startX: e.clientX,
        startY: e.clientY,
        scrolled: false,
        firedOnDown: firedOnDown
      };
      if (key.classList) key.classList.add('touch-pressed');
    }, { capture: true, passive: false });

    window.addEventListener('pointermove', function (e) {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      if (!press || press.id !== e.pointerId) return;
      lastTouchAt = performance.now();

      if (isScrollMode() && Math.abs(e.clientY - press.startY) > 11) {
        press.scrolled = true;
        clearPress();
        return;
      }
      if (!staysWithinSlop(press, e.clientX, e.clientY)) {
        clearPress();
      }
      e.stopImmediatePropagation();
    }, { capture: true, passive: false });

    window.addEventListener('pointerup', function (e) {
      activePointers.delete(e.pointerId);
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      var now = performance.now();
      lastTouchAt = now;

      if (!press || press.id !== e.pointerId) return;
      var p = press;
      var accept = !p.firedOnDown && !p.scrolled && !isDialogOpen() && staysWithinSlop(p, e.clientX, e.clientY);
      clearPress();

      e.preventDefault();
      e.stopImmediatePropagation();

      if (accept && (now - lastSyntheticDispatchAt) >= DEBOUNCE_MS) {
        lastSyntheticDispatchAt = now;
        lastSyntheticKey = p.key;
        notifyRnHaptic(p.key);
        dispatchingProxyClick = true;
        try {
          p.key.click();
        } finally {
          dispatchingProxyClick = false;
        }
      }
    }, { capture: true, passive: false });

    window.addEventListener('pointercancel', function (e) {
      activePointers.delete(e.pointerId);
      if (press && press.id === e.pointerId) clearPress();
    }, { capture: true });

    window.addEventListener('touchstart', function (e) {
      lastTouchAt = performance.now();
      if (!isScrollMode() && e.touches && e.touches.length === 1) {
        var t = e.touches[0];
        if (resolveKeypadKey(t.clientX, t.clientY, e.target)) {
          e.preventDefault();
        }
      }
    }, { capture: true, passive: false });

    window.addEventListener('touchend', function (e) {
      lastTouchAt = performance.now();
      if (!isScrollMode() && e.changedTouches && e.changedTouches.length === 1) {
        var t = e.changedTouches[0];
        if (resolveKeypadKey(t.clientX, t.clientY, e.target)) {
          e.preventDefault();
        }
      }
    }, { capture: true, passive: false });

    // Chặn tuyệt đối click gốc trễ 80-350ms của Galaxy Tab 4 / Android WebView (e.isTrusted === true sau chạm cảm ứng)
    window.addEventListener('click', function (e) {
      if (dispatchingProxyClick) return;
      var now = performance.now();
      var key = (e.target && e.target.closest ? e.target.closest(KEY_SELECTOR) : null) || resolveKeypadKey(e.clientX, e.clientY, e.target);
      if (!key) return;

      if (e.isTrusted) {
        var fromTouch = e.pointerType === 'touch' || e.pointerType === 'pen' || (now - lastTouchAt < GHOST_CLICK_WINDOW_MS);
        if (fromTouch) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        if (key === lastDesktopClickKey && (now - lastDesktopClickAt) < DUP_CLICK_MS) {
          e.preventDefault();
          e.stopImmediatePropagation();
          return;
        }
        lastDesktopClickAt = now;
        lastDesktopClickKey = key;
      } else if (key === lastSyntheticKey && (now - lastSyntheticDispatchAt) < DEBOUNCE_MS) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);

    window.addEventListener('blur', resetAll);
    window.addEventListener('pagehide', resetAll);
  })();

  // Fallback setViewMode + Sticky Mini-LCD khi tải từ Netlify gốc (nếu proxy chưa tiêm #ht-casio-patch-script)
  var hasProxyPatch = Boolean(document.getElementById('ht-casio-patch-script'));
  var rnMode = '${initialViewMode}';
  var rnZoom = ${initialZoom};
  var MIN_READY_WIDTH = 240;
  var dispatchingRnResize = false;

  function getReadyWidth() {
    var docW = (document.documentElement && document.documentElement.clientWidth) || 0;
    var winW = window.innerWidth || 0;
    if (docW > 0 && winW > 0) return Math.min(docW, winW);
    return docW || winW || 0;
  }

  function getStageEl() {
    return document.querySelector('.calculator[role="region"]') || document.querySelector('.calculator') || document.querySelector('.device') || document.querySelector('#device-stage') || document.body;
  }

  function applyFallbackViewMode(mode, zoom) {
    rnMode = mode === 'scroll' ? 'scroll' : 'fit';
    rnZoom = Number(zoom) > 0 ? Number(zoom) : (rnMode === 'scroll' ? 1.05 : 1);
    var root = document.documentElement;
    root.style.setProperty('--hg-zoom', String(rnZoom));
    var readyW = getReadyWidth();
    if (readyW < MIN_READY_WIDTH) {
      return;
    }
    var el = getStageEl();
    if (rnMode === 'fit') {
      root.classList.remove('ht-mode-scroll');
      root.classList.add('ht-mode-fit');
      if (el) {
        var is880 = el.classList.contains('device') || el.id === 'device';
        var natW = el.offsetWidth || (is880 ? 506 : 375);
        var natH = el.offsetHeight || (is880 ? 1059 : 760);
        var vw = Math.max(220, readyW - 8);
        var vh = Math.max(220, window.innerHeight - 8);
        if (natW > 0 && natH > 0) {
          var s = Math.min(vw / natW, vh / natH, 1);
          el.style.transform = s < 0.999 && s > 0.2 ? 'scale(' + s.toFixed(4) + ')' : '';
          el.style.transformOrigin = 'top center';
        }
      }
      window.scrollTo(0, 0);
      if (!dispatchingRnResize) {
        dispatchingRnResize = true;
        try { window.dispatchEvent(new Event('resize')); } catch (e) {}
        setTimeout(function() { dispatchingRnResize = false; }, 16);
      }
    } else {
      root.classList.remove('ht-mode-fit');
      root.classList.add('ht-mode-scroll');
      if (el) {
        el.style.transform = 'none';
        el.style.transformOrigin = 'top center';
      }
    }
    reportScrollState();
    updateFallbackMiniLcd();
  }

  if (typeof ResizeObserver === 'function' && document.documentElement) {
    try {
      var roPrevReady = false;
      var ro = new ResizeObserver(function() {
        if (dispatchingRnResize) return;
        var w = getReadyWidth();
        if (w < MIN_READY_WIDTH) {
          roPrevReady = false;
          return;
        }
        if (!roPrevReady || (!hasProxyPatch && rnMode === 'fit')) {
          roPrevReady = true;
          requestAnimationFrame(function() {
            applyFallbackViewMode(rnMode, rnZoom);
          });
        }
      });
      ro.observe(document.documentElement);
    } catch (e) {}
  }

  var miniEl = null;
  var miniContent = null;
  function ensureFallbackMiniLcd() {
    if (hasProxyPatch) return;
    if (miniEl) return;
    miniEl = document.getElementById('ht-mini-lcd');
    if (!miniEl && document.body) {
      miniEl = document.createElement('div');
      miniEl.id = 'ht-mini-lcd';
      miniContent = document.createElement('div');
      miniContent.id = 'ht-mini-lcd-content';
      var topBtn = document.createElement('button');
      topBtn.id = 'ht-mini-lcd-top';
      topBtn.type = 'button';
      topBtn.textContent = '↑ Đỉnh LCD';
      topBtn.addEventListener('click', function() {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
      miniEl.appendChild(miniContent);
      miniEl.appendChild(topBtn);
      document.body.insertBefore(miniEl, document.body.firstChild);
    } else if (miniEl) {
      miniContent = document.getElementById('ht-mini-lcd-content');
    }
  }

  function readDirectLcdText() {
    try {
      if (window.engine && typeof window.engine.exportData === 'function') {
        var d580 = window.engine.exportData();
        if (d580 && d580.text) return String(d580.text);
        if (d580 && typeof d580.value === 'number') return String(d580.value);
      }
      if (window.calculator && typeof window.calculator.exportData === 'function') {
        var d880 = window.calculator.exportData();
        if (d880 && d880.text) return String(d880.text);
        if (d880 && typeof d880.value === 'number') return String(d880.value);
      }
    } catch (e) {}
    try {
      var resEl =
        document.querySelector('#screen .result, #lcd .result, .display-result, .screen-result, .lcd-result') ||
        document.querySelector('#screen, #lcd');
      if (resEl) {
        var lines = (resEl.innerText || resEl.textContent || '')
          .split(/\\r?\\n/)
          .map(function(x) { return x.trim(); })
          .filter(Boolean);
        if (lines.length > 0) return lines[lines.length - 1];
      }
    } catch (e) {}
    return '';
  }

  function updateFallbackMiniLcd() {
    if (hasProxyPatch) return;
    ensureFallbackMiniLcd();
    if (!miniEl) return;
    var show = rnMode === 'scroll' && window.scrollY > 75;
    miniEl.classList.toggle('ht-mini-visible', show);
    if (show && miniContent) {
      miniContent.textContent = readDirectLcdText() || 'Màn hình LCD';
    }
  }

  function getMaxScroll() {
    var doc = document.documentElement;
    var body = document.body;
    var sh = Math.max(doc ? doc.scrollHeight : 0, body ? body.scrollHeight : 0);
    return Math.max(0, sh - window.innerHeight);
  }

  var scrollTimer = null;
  function reportScrollState() {
    var max = getMaxScroll();
    var y = Math.max(0, window.scrollY || window.pageYOffset || 0);
    postRN({ type: 'CASIO_SCROLL', y: y, max: max });
  }

  window.addEventListener('scroll', function() {
    updateFallbackMiniLcd();
    if (scrollTimer) return;
    scrollTimer = setTimeout(function() {
      scrollTimer = null;
      reportScrollState();
    }, 60);
  }, { passive: true });

  window.addEventListener('resize', function() {
    if (!hasProxyPatch && rnMode === 'fit') {
      applyFallbackViewMode('fit', 1);
    }
    reportScrollState();
  });

  if (!hasProxyPatch) {
    try {
      var lcdTarget = document.querySelector('#screen, #lcd');
      if (lcdTarget && typeof MutationObserver !== 'undefined') {
        new MutationObserver(function() { updateFallbackMiniLcd(); }).observe(lcdTarget, {
          childList: true,
          subtree: true,
          characterData: true
        });
      }
    } catch (e) {}
  }

  // Bộ dẫn phím nội bộ chuẩn giao thức bridge.js (fallback nếu bridge.js không phản hồi)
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
    if (rnMode === 'scroll' && target.scrollIntoView) {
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

  // Theo dõi yêu cầu export để gửi về React Native (ưu tiên bridge.js, fallback đọc trực tiếp engine/LCD)
  var pendingExportTimer = null;
  var pendingExportId = null;

  window.addEventListener('message', function(ev) {
    var msg = ev.data;
    if (typeof msg === 'string') {
      try { msg = JSON.parse(msg); } catch (e) { return; }
    }
    if (!msg || typeof msg !== 'object') return;

    // 1) Bắt phản hồi chính thức từ bridge.js
    if (msg.bitex === 'export-result') {
      if (pendingExportTimer) {
        clearTimeout(pendingExportTimer);
        pendingExportTimer = null;
      }
      pendingExportId = null;
      postRN({
        type: 'CASIO_EXPORT_RESULT',
        id: msg.id,
        data: msg.data,
        text: readDirectLcdText()
      });
      return;
    }

    // 2) Khi RN gửi lệnh { bitex: 'export', id } -> đặt fallback timer phòng khi ở Netlify không cho phép origin
    if (msg.bitex === 'export') {
      pendingExportId = msg.id;
      if (pendingExportTimer) clearTimeout(pendingExportTimer);
      pendingExportTimer = setTimeout(function() {
        pendingExportTimer = null;
        var directData = null;
        try {
          if (window.engine && typeof window.engine.exportData === 'function') {
            directData = window.engine.exportData();
          } else if (window.calculator && typeof window.calculator.exportData === 'function') {
            directData = window.calculator.exportData();
          }
        } catch (e) {}
        postRN({
          type: 'CASIO_EXPORT_RESULT',
          id: pendingExportId,
          data: directData,
          text: readDirectLcdText()
        });
        pendingExportId = null;
      }, 220);
      return;
    }

    // 3) Lệnh highlight phím
    if (msg.bitex === 'highlight') {
      var count = runHighlight(msg.keys);
      postRN({ type: 'CASIO_HIGHLIGHT_ACK', count: count });
      return;
    }

    // 4) Lệnh setViewMode / scroll từ thanh công cụ & dải cuộn nhanh native
    if (msg.hocgihocdi === 'setViewMode') {
      rnMode = msg.mode === 'scroll' ? 'scroll' : 'fit';
      if (!hasProxyPatch) {
        applyFallbackViewMode(msg.mode, msg.zoom);
      } else {
        setTimeout(reportScrollState, 120);
      }
      return;
    }
    if (msg.hocgihocdi === 'scrollRatio') {
      var maxS = getMaxScroll();
      var r = Math.max(0, Math.min(1, Number(msg.ratio) || 0));
      window.scrollTo(0, Math.round(r * maxS));
      return;
    }
    if (msg.hocgihocdi === 'scrollTop') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (msg.hocgihocdi === 'scrollBottom') {
      window.scrollTo({ top: getMaxScroll(), behavior: 'smooth' });
      return;
    }
  });

  // Áp dụng chế độ ban đầu
  setTimeout(function() {
    window.postMessage({ hocgihocdi: 'setViewMode', mode: '${initialViewMode}', zoom: ${initialZoom} }, '*');
    reportScrollState();
  }, 160);
})();
true;
`;
}

/** Nút mở Máy tính Casio gắn trên header Đề thi, Luyện tập, Khảo nhanh, Hỏi liền, Lời giải. */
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
      accessibilityLabel="Mở máy tính cầm tay"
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
 * - Mặc định chế độ "Vừa khít (Fit)" để toàn bộ mặt máy nằm gọn trong khung, bấm ngay không cần cuộn.
 * - Chế độ "Phóng to" gửi { hocgihocdi: "setViewMode", mode: "scroll", zoom: 1.05 } kèm Gương Mini-LCD ghim đỉnh
 *   và Dải thanh trượt cuộn nhanh 28px native bên phải (ngoài vùng phím) để cuộn mượt không bao giờ bấm nhầm phím.
 * - Chống sụp 0px của ResizeObserver (máy 880): KHÔNG dùng display: "none", KHÔNG unmount, KHÔNG thu height WebView về 0;
 *   dùng translateY đẩy xuống ngoài khung nhìn + pointerEvents="none" khi đóng/thu gọn.
 * - Nút "Chép KQ": gọi { bitex: "export", id }, chuẩn hóa dấu trừ "−" -> "-", chép Clipboard & hỗ trợ điền nhanh ô Trả lời ngắn.
 */
export function CasioBottomSheet() {
  const enabled = useCasioEnabled();
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [snap, setSnap] = useState<SheetSnap>('closed');
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [model, setModel] = useState<CasioModel>('580');
  // Mặc định chế độ "Vừa khít (Fit)" theo yêu cầu để tránh bấm nhầm phím khi vuốt
  const [viewMode, setViewMode] = useState<ViewMode>('fit');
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
  const [scrollRatio, setScrollRatio] = useState<number>(0);
  const [toastState, setToastState] = useState<{
    message: string;
    fillValue?: string;
  } | null>(null);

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
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exportTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trackHeightRef = useRef<number>(180);

  const bottomInset = Platform.OS === 'android' ? Math.max(insets.bottom, 6) : insets.bottom;
  const standardHeight = Math.round(windowHeight * 0.6);
  const expandedHeight = Math.round(windowHeight * 0.76);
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

  const visibleHeight = dragHeight ?? snapToHeight(snap);
  const currentHeightRef = useRef(standardHeight);
  useEffect(() => {
    currentHeightRef.current = visibleHeight;
  }, [visibleHeight]);

  // Đồng bộ chiều cao thực đang hiển thị ra ngoài để các ScrollView đề bài tự cộng paddingBottom
  // (ở trạng thái thu gọn dạng viên thuốc nổi góc dưới trái thì không cần đẩy đáy trang)
  useEffect(() => {
    const activeDrawerHeight =
      enabled && (dragHeight !== null || (snap !== 'closed' && snap !== 'mini'))
        ? visibleHeight
        : 0;
    setCasioSheetInset(activeDrawerHeight);
  }, [enabled, dragHeight, snap, visibleHeight]);

  useEffect(() => {
    return () => {
      setCasioSheetInset(0);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (exportTimeoutRef.current) clearTimeout(exportTimeoutRef.current);
    };
  }, []);

  // Đọc máy quen dùng và chế độ hiển thị đã lưu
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

  const showToast = useCallback((message: string, fillValue?: string) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToastState({ message, fillValue });
    toastTimerRef.current = setTimeout(() => {
      setToastState(null);
    }, fillValue ? 4600 : 2400);
  }, []);

  const ensureMounted = useCallback((target: CasioModel) => {
    setMountedModels((prev) => (prev[target] ? prev : { ...prev, [target]: true }));
  }, []);

  const postToWebView = useCallback((targetModel: CasioModel, messageObj: Record<string, unknown>) => {
    const wv = webViewRefs.current[targetModel];
    if (!wv) return;
    wv.injectJavaScript(`window.postMessage(${JSON.stringify(messageObj)}, '*'); true;`);
  }, []);

  const postViewMode = useCallback((targetModel: CasioModel, nextMode: ViewMode) => {
    const wv = webViewRefs.current[targetModel];
    if (!wv) return;
    const payload = JSON.stringify({
      hocgihocdi: 'setViewMode',
      mode: nextMode,
      zoom: nextMode === 'scroll' ? 1.05 : 1,
      forceResize: true,
    });
    wv.injectJavaScript(
      `(function(){var run=function(){try{window.dispatchEvent(new Event('resize'));}catch(e){}try{window.postMessage(${payload},'*');}catch(e){}};if(typeof requestAnimationFrame==='function'){requestAnimationFrame(run);}else{run();}})(); true;`,
    );
  }, []);

  const switchModel = useCallback(
    (next: CasioModel) => {
      setModel(next);
      setScrollRatio(0);
      ensureMounted(next);
      void AsyncStorage.setItem(STORAGE_MODEL_KEY, next).catch(() => undefined);
      postViewMode(next, viewMode);
      setTimeout(() => postViewMode(next, viewMode), 160);
      setTimeout(() => postViewMode(next, viewMode), 420);
    },
    [ensureMounted, postViewMode, viewMode],
  );

  const changeViewMode = useCallback(
    (next: ViewMode) => {
      setViewMode(next);
      if (next === 'fit') setScrollRatio(0);
      void AsyncStorage.setItem(STORAGE_VIEW_MODE_KEY, next).catch(() => undefined);
      postViewMode('580', next);
      postViewMode('880', next);
    },
    [postViewMode],
  );

  /** Gửi lệnh postMessage({ bitex: "highlight", id, keys }) vào WebView đang hoạt động. */
  const highlightKeys = useCallback(
    (keys: string[], targetModel: CasioModel = model, label?: string) => {
      const clean = sanitizeCasioKeys(keys);
      postToWebView(targetModel, {
        bitex: 'highlight',
        id: Date.now(),
        keys: clean,
      });
      setActiveGuideLabel(clean.length > 0 ? label || `Đang dẫn ${clean.length} phím` : '');
    },
    [model, postToWebView],
  );

  /** Gửi { bitex: "export", id } để chép kết quả hiện tại (và điền nhanh vào ô Trả lời ngắn nếu có). */
  const handleCopyResult = useCallback(() => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    const id = Date.now();
    postToWebView(model, { bitex: 'export', id });
    if (exportTimeoutRef.current) clearTimeout(exportTimeoutRef.current);
    exportTimeoutRef.current = setTimeout(() => {
      showToast('Chưa có kết quả trên màn hình Casio');
    }, 900);
  }, [model, postToWebView, showToast]);

  // PanResponder CHỈ gắn vào Thanh nắm đỉnh ngăn kéo (>= 44px) — KHÔNG đụng vào vùng WebView
  const dragStartHeightRef = useRef(standardHeight);
  const headerPanResponder = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- PanResponder callbacks only run on touch events, never during render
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

  // Dải thanh trượt cuộn nhanh Native 28px sát mép phải (chế độ Phóng to) — tách biệt hoàn toàn khỏi phím Casio
  const modelRef = useRef<CasioModel>(model);
  const scrubStartRatioRef = useRef<number>(0);
  const scrollRatioRef = useRef<number>(0);
  useEffect(() => {
    modelRef.current = model;
    scrollRatioRef.current = scrollRatio;
  }, [model, scrollRatio]);

  const quickScrollPanResponder = useMemo(
    () =>
      // eslint-disable-next-line react-hooks/refs -- PanResponder callbacks only run on touch events, never during render
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (evt) => {
          const trackH = Math.max(40, trackHeightRef.current);
          const localY = evt.nativeEvent.locationY;
          const r = Math.max(0, Math.min(1, localY / trackH));
          scrubStartRatioRef.current = r;
          setScrollRatio(r);
          postToWebView(modelRef.current, { hocgihocdi: 'scrollRatio', ratio: r });
        },
        onPanResponderMove: (_evt, gesture) => {
          const trackH = Math.max(40, trackHeightRef.current);
          const nextR = Math.max(0, Math.min(1, scrubStartRatioRef.current + gesture.dy / trackH));
          setScrollRatio(nextR);
          postToWebView(modelRef.current, { hocgihocdi: 'scrollRatio', ratio: nextR });
        },
      }),
    [postToWebView],
  );

  // Cập nhật kích thước & viewMode mỗi khi ngăn kéo mở hoặc đổi đời máy/chiều cao
  useEffect(() => {
    if (snap !== 'closed' && snap !== 'mini') {
      postViewMode(model, viewMode);
      const t = setTimeout(() => postViewMode(model, viewMode), 160);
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

  const handleWebViewMessage = useCallback(
    (ev: WebViewMessageEvent) => {
      try {
        const data = JSON.parse(ev.nativeEvent.data) as {
          type?: string;
          y?: number;
          max?: number;
          data?: unknown;
          text?: string;
        };
        if (data?.type === 'CASIO_KEY') {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
          return;
        }
        if (data?.type === 'CASIO_SCROLL') {
          const max = typeof data.max === 'number' ? data.max : 0;
          const y = typeof data.y === 'number' ? data.y : 0;
          const nextRatio = max > 2 ? Math.max(0, Math.min(1, y / max)) : 0;
          setScrollRatio(nextRatio);
          return;
        }
        if (data?.type === 'CASIO_EXPORT_RESULT') {
          if (exportTimeoutRef.current) {
            clearTimeout(exportTimeoutRef.current);
            exportTimeoutRef.current = null;
          }
          const result = normalizeCasioExportedResult(data.data, data.text);
          if (!result) {
            showToast('Chưa có kết quả trên màn hình Casio');
            return;
          }
          void Clipboard.setStringAsync(result).catch(() => undefined);
          const activeTarget = getActiveCasioAnswerTarget();
          if (activeTarget && activeTarget.focused) {
            activeTarget.target.fill(result);
            showToast(`Đã điền & chép: ${result}`);
          } else if (activeTarget) {
            showToast(`Đã chép: ${result}`, result);
          } else {
            showToast(`Đã chép kết quả: ${result}`);
          }
        }
      } catch {
        // Bỏ qua message không phải JSON
      }
    },
    [showToast],
  );

  if (!enabled) return null;

  const hasMountedAny = mountedModels['580'] || mountedModels['880'];
  if (!hasMountedAny) return null;

  const isClosed = snap === 'closed' && dragHeight === null;
  const isMini = snap === 'mini' && dragHeight === null;
  const isSheetHidden = isClosed || isMini;
  // QUAN TRỌNG: Giữ chiều cao thật >= standardHeight để ResizeObserver của fx-880BTG KHÔNG bao giờ bóp mặt máy về 0px!
  const sheetBodyHeight =
    dragHeight !== null
      ? Math.max(miniHeight, dragHeight)
      : snap === 'expanded'
        ? expandedHeight
        : standardHeight;
  const offscreenTranslateY = Math.max(windowHeight, expandedHeight) + bottomInset + 120;

  return (
    <View style={styles.overlayRoot} pointerEvents="box-none">
      {/* Viên thuốc nổi góc dưới TRÁI (cao trên thanh Tab đáy & tránh nút nổi bên phải) */}
      {isMini ? (
        <View
          {...headerPanResponder.panHandlers}
          style={[
            styles.floatingMiniSheet,
            {
              bottom: bottomInset + 68,
              maxWidth: Math.min(238, windowWidth - 84),
            },
          ]}
        >
          <Pressable
            style={styles.miniExpandArea}
            onPress={() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
              setSnap('standard');
            }}
          >
            <Ionicons name="calculator" size={16} color={ACCENT} />
            <Text style={styles.miniBarText} numberOfLines={1}>
              Máy tính {model === '580' ? '580' : '880'} · Mở
            </Text>
            <Ionicons name="chevron-up" size={16} color={ACCENT} />
          </Pressable>
          <Pressable
            hitSlop={8}
            style={styles.miniCloseBtn}
            onPress={() => setSnap('closed')}
            accessibilityLabel="Đóng máy tính Casio"
          >
            <Ionicons name="close" size={14} color="#4A5750" />
          </Pressable>
        </View>
      ) : null}

      {/* Ngăn kéo chứa WebView: luôn giữ kích thước thật, đẩy ra ngoài bằng translateY khi ẩn/thu gọn */}
      <View
        style={[
          styles.sheet,
          {
            height: sheetBodyHeight,
            paddingBottom: bottomInset,
            transform: [{ translateY: isSheetHidden ? offscreenTranslateY : 0 }],
            opacity: isSheetHidden ? 0 : 1,
          },
        ]}
        pointerEvents={isSheetHidden ? 'none' : 'auto'}
      >
        {/* THANH NẮM ĐỈNH NGĂN KÉO (>= 44px): PanResponder kéo chiều cao CHỈ gắn ở đây */}
        <View {...headerPanResponder.panHandlers} style={styles.dragHeaderWrap}>
          <View style={styles.dragPillRow}>
            <View style={styles.dragPill} />
          </View>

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
                      {m === '580' ? '580VN X' : '880BTG'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.snapActions}>
              <Pressable
                style={styles.copyChip}
                onPress={handleCopyResult}
                accessibilityLabel="Chép kết quả từ màn hình Casio"
              >
                <Ionicons name="copy-outline" size={13} color={ACCENT} />
                <Text style={styles.copyChipText}>Chép KQ</Text>
              </Pressable>
              <Pressable
                style={[styles.snapChip, snap === 'expanded' && styles.snapChipActive]}
                onPress={() => setSnap(snap === 'expanded' ? 'standard' : 'expanded')}
                accessibilityLabel={snap === 'expanded' ? 'Thu về mức chuẩn 60%' : 'Mở rộng 76%'}
              >
                <Text
                  style={[
                    styles.snapChipText,
                    snap === 'expanded' && styles.snapChipTextActive,
                  ]}
                >
                  {snap === 'expanded' ? '60%' : '76%'}
                </Text>
              </Pressable>
              <Pressable
                hitSlop={6}
                style={styles.iconBtn}
                onPress={() => setSnap('mini')}
                accessibilityLabel="Thu gọn thành thanh mini 44px"
              >
                <Ionicons name="remove" size={16} color="#3A4740" />
              </Pressable>
              <Pressable
                hitSlop={6}
                style={styles.iconBtn}
                onPress={() => setSnap('closed')}
                accessibilityLabel="Đóng máy tính (giữ nguyên phép tính)"
              >
                <Ionicons name="close" size={16} color="#3A4740" />
              </Pressable>
            </View>
          </View>

          {/* Thanh chuyển chế độ hiển thị rõ ràng: Vừa khít (Fit) <-> Phóng to dễ bấm */}
          <View style={styles.modeRow}>
            <View style={styles.modeSegment}>
              <Pressable
                style={[styles.modeBtn, viewMode === 'fit' && styles.modeBtnActive]}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                  changeViewMode('fit');
                }}
              >
                <Text style={[styles.modeBtnText, viewMode === 'fit' && styles.modeBtnTextActive]}>
                  Vừa khít (Fit)
                </Text>
              </Pressable>
              <Pressable
                style={[styles.modeBtn, viewMode === 'scroll' && styles.modeBtnActive]}
                onPress={() => {
                  void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
                  changeViewMode('scroll');
                }}
              >
                <Text
                  style={[styles.modeBtnText, viewMode === 'scroll' && styles.modeBtnTextActive]}
                >
                  Phóng to dễ bấm
                </Text>
              </Pressable>
            </View>
            <Text style={styles.modeHint} numberOfLines={1}>
              {viewMode === 'fit' ? 'Thấy đủ phím' : 'Kéo thanh phải để cuộn'}
            </Text>
          </View>
          {model === '880' ? (
            <View style={styles.hint880Bar}>
              <Text style={styles.hint880Text} numberOfLines={1}>
                💡 fx-880BTG ở màn HOME: bấm EXE để vào Ptính thường
              </Text>
            </View>
          ) : null}
        </View>

        {toastState ? (
          <View style={styles.toastBanner}>
            <Text style={styles.toastText} numberOfLines={1}>
              ✓ {toastState.message}
            </Text>
            {toastState.fillValue ? (
              <Pressable
                style={styles.fillChip}
                onPress={() => {
                  const target = getActiveCasioAnswerTarget();
                  if (target && toastState.fillValue) {
                    target.target.fill(toastState.fillValue);
                    showToast(`Đã điền đáp án: ${toastState.fillValue}`);
                  }
                }}
              >
                <Text style={styles.fillChipText}>Điền ô ĐS</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}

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

        {/* VÙNG WEBVIEW + DẢI THANH TRƯỢT CUỘN NHANH NATIVE 28px BÊN PHẢI */}
        <View style={styles.bodyRow}>
          <View style={styles.webviewHost}>
            {(['580', '880'] as const).map((m) => {
              if (!mountedModels[m]) return null;
              const active = model === m;
              const uri = useFallback[m] ? CASIO_URLS[m].fallback : CASIO_URLS[m].primary;
              return (
                <View
                  key={m}
                  style={[
                    styles.webviewLayer,
                    active
                      ? styles.layerActive
                      : {
                          opacity: 0,
                          zIndex: 1,
                          transform: [{ translateX: windowWidth + 120 }],
                        },
                  ]}
                  pointerEvents={active ? 'auto' : 'none'}
                >
                  {!loadedModels[m] ? (
                    <View style={styles.loadingMask}>
                      <ActivityIndicator size="small" color={ACCENT} />
                      <Text style={styles.loadingText}>
                        Đang mở {CASIO_URLS[m].label}…
                      </Text>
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
                    scrollEnabled={viewMode !== 'fit'}
                    nestedScrollEnabled={viewMode !== 'fit'}
                    showsVerticalScrollIndicator={viewMode !== 'fit'}
                    showsHorizontalScrollIndicator={false}
                    bounces={false}
                    overScrollMode="never"
                    scalesPageToFit={false}
                    setBuiltInZoomControls={false}
                    setDisplayZoomControls={false}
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

          {/* Dải thanh trượt cuộn nhanh 28px nằm ngoài vùng phím (chỉ hiện ở chế độ Phóng to dễ bấm) */}
          {viewMode === 'scroll' ? (
            <View style={styles.quickScrollRail}>
              <Pressable
                style={({ pressed }) => [styles.railJumpBtn, pressed && styles.railJumpBtnPressed]}
                onPress={() => {
                  setScrollRatio(0);
                  postToWebView(model, { hocgihocdi: 'scrollTop' });
                }}
                accessibilityRole="button"
                accessibilityLabel="Cuộn lên màn hình LCD"
              >
                <Text style={styles.railJumpText}>▲</Text>
              </Pressable>

              <View
                {...quickScrollPanResponder.panHandlers}
                style={styles.railTrackArea}
                onLayout={(e) => {
                  trackHeightRef.current = Math.max(40, e.nativeEvent.layout.height);
                }}
              >
                <View style={styles.railTrackLine} />
                <View
                  style={[
                    styles.railThumb,
                    {
                      top: `${Math.round(scrollRatio * 74)}%`,
                    },
                  ]}
                />
              </View>

              <Pressable
                style={({ pressed }) => [styles.railJumpBtn, pressed && styles.railJumpBtnPressed]}
                onPress={() => {
                  setScrollRatio(1);
                  postToWebView(model, { hocgihocdi: 'scrollBottom' });
                }}
                accessibilityRole="button"
                accessibilityLabel="Cuộn xuống hàng phím số và dấu bằng"
              >
                <Text style={styles.railJumpText}>▼</Text>
              </Pressable>
            </View>
          ) : null}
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
  floatingMiniSheet: {
    position: 'absolute',
    left: 12,
    height: 42,
    zIndex: 1001,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 12,
    paddingRight: 6,
    backgroundColor: '#F4F7F5',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#0B6B4F',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.18,
    shadowRadius: 8,
    elevation: 12,
    gap: 6,
  },
  miniCloseBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#E6EFEA',
    alignItems: 'center',
    justifyContent: 'center',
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
  dragHeaderWrap: {
    minHeight: 44,
    backgroundColor: '#F4F7F5',
    borderBottomWidth: 1,
    borderBottomColor: '#E1EAE5',
  },
  dragPillRow: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 5,
    paddingBottom: 2,
  },
  dragPill: {
    width: 42,
    height: 4,
    borderRadius: 999,
    backgroundColor: '#B8C9C0',
  },
  topHandleBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingTop: 2,
    paddingBottom: 4,
    gap: 5,
  },
  modelTabs: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D6E2DC',
    padding: 2,
    gap: 2,
  },
  modelTab: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 7,
  },
  modelTabActive: {
    backgroundColor: ACCENT,
  },
  modelTabText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4F5D56',
  },
  modelTabTextActive: {
    color: '#FFFFFF',
  },
  snapActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  copyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A9D3BC',
    backgroundColor: '#E6F4EC',
  },
  copyChipText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: ACCENT,
  },
  snapChip: {
    paddingHorizontal: 7,
    paddingVertical: 4,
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
    fontSize: 11,
    fontWeight: '700',
    color: '#4A5750',
  },
  snapChipTextActive: {
    color: ACCENT,
  },
  iconBtn: {
    width: 26,
    height: 26,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#D5E0DA',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingBottom: 6,
    gap: 6,
  },
  modeSegment: {
    flexDirection: 'row',
    backgroundColor: '#E8EFEA',
    borderRadius: 8,
    padding: 2,
    gap: 2,
  },
  modeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
  },
  modeBtnActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 1,
  },
  modeBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#516159',
  },
  modeBtnTextActive: {
    color: ACCENT,
    fontWeight: '800',
  },
  modeHint: {
    flex: 1,
    textAlign: 'right',
    fontSize: 10.5,
    fontWeight: '600',
    color: '#63736B',
  },
  hint880Bar: {
    paddingHorizontal: 10,
    paddingBottom: 5,
    paddingTop: 1,
  },
  hint880Text: {
    fontSize: 11,
    fontWeight: '700',
    color: '#0F6248',
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#ECFDF5',
    borderBottomWidth: 1,
    borderBottomColor: '#A7F3D0',
    gap: 8,
  },
  toastText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#065F46',
  },
  fillChip: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: ACCENT,
  },
  fillChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  miniExpandArea: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 1,
  },
  miniBarText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: ACCENT,
    flexShrink: 1,
  },
  guideBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: '#FFFBEB',
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
    gap: 8,
  },
  guideBannerText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#92400E',
  },
  guideClearText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: '#B45309',
  },
  bodyRow: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: '#E9ECE9',
  },
  webviewHost: {
    flex: 1,
    position: 'relative',
    backgroundColor: '#E9ECE9',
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
  webview: {
    flex: 1,
    backgroundColor: '#E9ECE9',
  },
  quickScrollRail: {
    width: 28,
    backgroundColor: '#E3EBE6',
    borderLeftWidth: 1,
    borderLeftColor: '#C9D8CF',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  railJumpBtn: {
    width: 24,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#C6D6CD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  railJumpBtnPressed: {
    backgroundColor: '#DCECE3',
  },
  railJumpText: {
    fontSize: 10,
    fontWeight: '900',
    color: ACCENT,
  },
  railTrackArea: {
    flex: 1,
    width: 28,
    marginVertical: 6,
    alignItems: 'center',
    position: 'relative',
  },
  railTrackLine: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    width: 4,
    borderRadius: 999,
    backgroundColor: '#C4D4CB',
  },
  railThumb: {
    position: 'absolute',
    width: 14,
    height: '26%',
    minHeight: 28,
    borderRadius: 999,
    backgroundColor: ACCENT,
    borderWidth: 1.5,
    borderColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.2,
    shadowRadius: 2,
    elevation: 2,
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

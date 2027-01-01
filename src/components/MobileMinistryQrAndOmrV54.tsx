// ============================================================================
// Phân hệ Mobile V5.4.1 — Đồng bộ 100% Phiếu Trả Lời 2 Mặt Gốc Bộ GD&ĐT,
// Bộ Quét OMR Nắn Phẳng 4 Góc Định Vị + Khử Bóng Đổ Trên Điện Thoại,
// Chế Độ Quét/Nộp Chấm Điểm & Mở Đáp Án Ngay (SUBMIT_TO_REVEAL), Khóa 3 Tầng
// Và Balo Đề Đã Quét 2 Tầng (100% Store-Safe: MOBILE_HIDE_COMMERCE = true).
// ============================================================================

import AsyncStorage from '@react-native-async-storage/async-storage';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { WebView as RNWebView, type WebViewMessageEvent } from 'react-native-webview';
import { MOBILE_HIDE_COMMERCE } from '../lib/api';
import { sanitizeOutboundUrlNoQueryTokens } from '../lib/securityContractV99';
import { ACCENT, Card, PrimaryButton } from './ui';

const WebView = RNWebView as unknown as React.ComponentType<Record<string, unknown>>;

const PROD_ORIGIN_V54 = 'https://hocgihocdi.online';
const STORAGE_DEV_ID_V54 = 'hghd_mobile_device_session_v54';
const STORAGE_BP_ACC_V54 = 'hghd_mobile_backpack_acc_v54';

export type MobileQrLockModeV54 = 'LOCKED' | 'SCHEDULED' | 'OPEN' | 'SUBMIT_TO_REVEAL';

export function extractQrSheetCodeV54(rawInput: string): string {
  const trimmed = String(rawInput ?? '').trim();
  if (!trimmed) return '';
  const m = /\/s\/([A-Za-z0-9_-]{4,24})/i.exec(trimmed);
  if (m && m[1]) return m[1].toUpperCase();
  return trimmed.replace(/[^A-Za-z0-9_-]/g, '').toUpperCase().slice(0, 24);
}

export async function getOrCreateMobileDeviceSessionV54(): Promise<string> {
  try {
    const cur = await AsyncStorage.getItem(STORAGE_DEV_ID_V54);
    if (cur && cur.length >= 6) return cur;
    const next = `MOB_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`.toUpperCase();
    await AsyncStorage.setItem(STORAGE_DEV_ID_V54, next);
    return next;
  } catch {
    return 'MOB_GUEST_V54';
  }
}

async function fetchV54Json<T = any>(path: string, init?: RequestInit): Promise<T> {
  const safeUrl = sanitizeOutboundUrlNoQueryTokens(`${PROD_ORIGIN_V54}${path}`);
  const res = await fetch(safeUrl, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      Origin: PROD_ORIGIN_V54,
      ...(init?.headers ?? {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || (data && data.ok === false)) {
    throw new Error(data?.error || `Không tải được dữ liệu phiếu QR (HTTP ${res.status}).`);
  }
  return data as T;
}

// HTML Worker chạy ngầm trong WebView 1x1: tự động tìm 4 ô vuông đen định vị ở 4 góc tờ giấy trắng,
// giải ma trận phối cảnh Homography 8 bậc tự do (nắn phẳng ảnh chụp nghiêng) và đo tương phản vòng ngoài - tâm ô tròn
// khử sạch bóng đổ điện thoại trên đúng 602 ô tròn của phôi gốc Bộ GD&ĐT (2328 x 3381)!
const OMR_HOMOGRAPHY_WORKER_HTML = `<!DOCTYPE html><html><body><canvas id="cv"></canvas><script>
(function(){
  var ORIG_W = 2328, ORIG_H = 3381;
  var DIGIT_ROWS_Y = [330.5, 398.5, 466.5, 534.6, 603.4, 671.5, 739.5, 807.5, 875.5, 943.5];
  var SBD_COLS_X = [1593.5, 1641.5, 1689.5, 1737.5, 1784.5, 1830.5, 1878.5, 1925.5];
  var MADE_COLS_X = [2043.5, 2091.5, 2138.5, 2184.5];
  var P1_COLS_X = [
    [267.5, 370.5, 472.0, 572.5], [777.5, 879.5, 981.5, 1082.5],
    [1286.5, 1388.5, 1490.5, 1591.5], [1797.5, 1899.5, 2001.5, 2100.5]
  ];
  var P1_ROWS_Y = [1280.3, 1332.5, 1384.5, 1436.6, 1489.5, 1544.5, 1596.6, 1648.8, 1700.8, 1753.5];
  var P2_PAIRS_X = [
    [267.5, 369.5], [473.5, 573.5], [779.5, 881.5], [983.5, 1084.5],
    [1287.5, 1389.5], [1494.5, 1596.5], [1799.5, 1901.5], [2003.5, 2105.5]
  ];
  var P2_ROWS_Y = [2042.2, 2095.1, 2146.5, 2198.9];
  var P3_COLS_X = [
    [251.5, 321.5, 392.3, 462.5], [577.1, 646.5, 717.4, 787.5],
    [902.5, 972.5, 1043.4, 1113.5], [1228.5, 1300.5, 1371.4, 1441.5],
    [1556.5, 1626.5, 1697.4, 1767.5], [1882.5, 1951.5, 2022.4, 2092.8]
  ];
  var P3_ROWS_Y = [2510.5, 2562.5, 2621.4, 2673.5, 2728.5, 2783.5, 2836.5, 2888.5, 2943.5, 2996.5, 3051.5, 3106.5];
  var P3_SYMS = ["-", ",", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];

  function solve8x8(A, b) {
    var n = 8;
    for (var i = 0; i < n; i++) {
      var maxR = i;
      for (var k = i + 1; k < n; k++) if (Math.abs(A[k][i]) > Math.abs(A[maxR][i])) maxR = k;
      var tmp = A[i]; A[i] = A[maxR]; A[maxR] = tmp;
      var tb = b[i]; b[i] = b[maxR]; b[maxR] = tb;
      var piv = A[i][i] || 1e-9;
      for (var j = i; j < n; j++) A[i][j] /= piv;
      b[i] /= piv;
      for (var r = 0; r < n; r++) {
        if (r === i) continue;
        var f = A[r][i];
        for (var c = i; c < n; c++) A[r][c] -= f * A[i][c];
        b[r] -= f * b[i];
      }
    }
    return b;
  }

  function computeTemplateToPhotoHomography(dstPts) {
    var srcPts = [[76.0, 92.0], [2244.0, 92.0], [2244.0, 3296.0], [76.0, 3296.0]];
    var A = [], b = [];
    for (var i = 0; i < 4; i++) {
      var u = srcPts[i][0], v = srcPts[i][1], x = dstPts[i][0], y = dstPts[i][1];
      A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
      A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
    }
    return solve8x8(A, b);
  }

  function mapPt(H, u, v) {
    var w = H[6] * u + H[7] * v + 1.0;
    return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w];
  }

  // Ngưỡng Otsu tách tờ giấy trắng ra khỏi nền bàn học tối màu
  function otsuThreshold(gray) {
    var hist = new Int32Array(256);
    for (var i = 0; i < gray.length; i++) hist[Math.min(255, Math.max(0, gray[i] | 0))]++;
    var total = gray.length, sum = 0;
    for (var t = 0; t < 256; t++) sum += t * hist[t];
    var sumB = 0, wB = 0, varMax = 0, thresh = 128;
    for (var t2 = 0; t2 < 256; t2++) {
      wB += hist[t2];
      if (wB === 0) continue;
      var wF = total - wB;
      if (wF === 0) break;
      sumB += t2 * hist[t2];
      var mB = sumB / wB, mF = (sum - sumB) / wF;
      var v = wB * wF * (mB - mF) * (mB - mF);
      if (v > varMax) { varMax = v; thresh = t2; }
    }
    return thresh;
  }

  window.runOmrBase64 = function(reqId, b64) {
    var img = new Image();
    img.onload = function() {
      try {
        var scale = Math.min(1.0, 1100.0 / Math.max(img.width, img.height));
        var W = Math.round(img.width * scale), H = Math.round(img.height * scale);
        var cv = document.getElementById("cv");
        cv.width = W; cv.height = H;
        var ctx = cv.getContext("2d");
        ctx.drawImage(img, 0, 0, W, H);
        var rgba = ctx.getImageData(0, 0, W, H).data;
        var gray = new Float32Array(W * H);
        for (var i = 0, p = 0; i < gray.length; i++, p += 4) {
          gray[i] = 0.299 * rgba[p] + 0.587 * rgba[p+1] + 0.114 * rgba[p+2];
        }

        // Ảnh tích phân (Integral Image) để tính trung bình cục bộ O(1) khử bóng đổ
        var integ = new Float64Array((W + 1) * (H + 1));
        for (var y = 0; y < H; y++) {
          var rowSum = 0;
          for (var x = 0; x < W; x++) {
            rowSum += gray[y * W + x];
            integ[(y + 1) * (W + 1) + (x + 1)] = integ[y * (W + 1) + (x + 1)] + rowSum;
          }
        }
        function boxMean(x0, y0, x1, y1) {
          var ax0 = Math.max(0, x0), ay0 = Math.max(0, y0), ax1 = Math.min(W, x1), ay1 = Math.min(H, y1);
          var cnt = Math.max(1, (ax1 - ax0) * (ay1 - ay0));
          var s = integ[ay1 * (W + 1) + ax1] - integ[ay0 * (W + 1) + ax1] - integ[ay1 * (W + 1) + ax0] + integ[ay0 * (W + 1) + ax0];
          return s / cnt;
        }

        // Tìm các thành phần liên thông đen vuông (fiducial squares) nằm trong nền giấy sáng xung quanh
        var otsu = otsuThreshold(gray);
        var winR = Math.max(12, Math.round(Math.min(W, H) * 0.025));
        var darkMask = new Uint8Array(W * H);
        for (var yy = 4; yy < H - 4; yy++) {
          for (var xx = 4; xx < W - 4; xx++) {
            var loc = boxMean(xx - winR, yy - winR, xx + winR, yy + winR);
            // Phải có nền xung quanh sáng hơn ngưỡng giấy và điểm hiện tại tối đậm
            if (loc > otsu * 0.85 && gray[yy * W + xx] < loc - 36) {
              darkMask[yy * W + xx] = 1;
            }
          }
        }

        var visited = new Uint8Array(W * H);
        var qx = new Int32Array(W * H), qy = new Int32Array(W * H);
        var minArea = Math.max(18, Math.round(W * H * 0.00018));
        var maxArea = Math.round(W * H * 0.0055);
        var cands = [];

        for (var sy = 4; sy < H - 4; sy++) {
          for (var sx = 4; sx < W - 4; sx++) {
            var idx0 = sy * W + sx;
            if (!darkMask[idx0] || visited[idx0]) continue;
            var head = 0, tail = 0;
            qx[tail] = sx; qy[tail] = sy; tail++;
            visited[idx0] = 1;
            var minX = sx, maxX = sx, minY = sy, maxY = sy, sumX = 0, sumY = 0;
            while (head < tail) {
              var cx = qx[head], cy = qy[head]; head++;
              sumX += cx; sumY += cy;
              if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
              if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
              var nbs = [[cx-1,cy],[cx+1,cy],[cx,cy-1],[cx,cy+1]];
              for (var ni = 0; ni < 4; ni++) {
                var nx = nbs[ni][0], ny = nbs[ni][1];
                if (nx >= 1 && nx < W - 1 && ny >= 1 && ny < H - 1) {
                  var nIdx = ny * W + nx;
                  if (darkMask[nIdx] && !visited[nIdx]) {
                    visited[nIdx] = 1;
                    qx[tail] = nx; qy[tail] = ny; tail++;
                  }
                }
              }
            }
            var area = tail;
            if (area < minArea || area > maxArea) continue;
            var bw = maxX - minX + 1, bh = maxY - minY + 1;
            var asp = bw / Math.max(1, bh);
            var fill = area / Math.max(1, bw * bh);
            if (asp >= 0.65 && asp <= 1.45 && fill >= 0.60) {
              cands.push([sumX / area, sumY / area]);
            }
          }
        }

        var fidLocked = cands.length >= 4;
        var fids = [];
        if (fidLocked) {
          var targets = [[0, 0], [W, 0], [W, H], [0, H]];
          for (var ti = 0; ti < 4; ti++) {
            var bestP = cands[0], bestD = 1e18;
            for (var ci = 0; ci < cands.length; ci++) {
              var dx = cands[ci][0] - targets[ti][0], dy = cands[ci][1] - targets[ti][1];
              var d2 = dx * dx + dy * dy;
              if (d2 < bestD) { bestD = d2; bestP = cands[ci]; }
            }
            fids.push(bestP);
          }
        }

        var Hmat = fidLocked
          ? computeTemplateToPhotoHomography(fids)
          : [W / ORIG_W, 0, 0, 0, H / ORIG_H, 0, 0, 0];

        // Nội suy song tuyến tính (bilinear) trên ảnh xám giúp tâm ô tròn nhỏ vẫn mượt tuyệt đối
        function sampleLum(u, v) {
          var pt = mapPt(Hmat, u, v);
          var fx = Math.min(W - 1.001, Math.max(0, pt[0]));
          var fy = Math.min(H - 1.001, Math.max(0, pt[1]));
          var x0 = fx | 0, y0 = fy | 0, wx = fx - x0, wy = fy - y0;
          var g00 = gray[y0 * W + x0], g10 = gray[y0 * W + x0 + 1];
          var g01 = gray[(y0 + 1) * W + x0], g11 = gray[(y0 + 1) * W + x0 + 1];
          return (g00 * (1 - wx) + g10 * wx) * (1 - wy) + (g01 * (1 - wx) + g11 * wx) * wy;
        }

        function bubbleContrast(ux, uy) {
          var inSum = 0, inCnt = 0;
          for (var dy = -11; dy <= 11; dy += 3) {
            for (var dx = -11; dx <= 11; dx += 3) {
              if (dx * dx + dy * dy <= 130) { inSum += sampleLum(ux + dx, uy + dy); inCnt++; }
            }
          }
          var outVals = [];
          for (var a = 0; a < 12; a++) {
            var ang = (a * Math.PI) / 6.0;
            outVals.push(sampleLum(ux + 28 * Math.cos(ang), uy + 28 * Math.sin(ang)));
          }
          outVals.sort(function(x, y){ return x - y; });
          return outVals[6] - (inSum / inCnt);
        }

        var sbd = "";
        for (var c = 0; c < SBD_COLS_X.length; c++) {
          var bestD = -1, bestV = 32;
          for (var d = 0; d < 10; d++) {
            var v = bubbleContrast(SBD_COLS_X[c], DIGIT_ROWS_Y[d]);
            if (v > bestV) { bestV = v; bestD = d; }
          }
          if (bestD >= 0) sbd += String(bestD);
        }

        var made = "";
        for (var c2 = 0; c2 < MADE_COLS_X.length; c2++) {
          var bestD2 = -1, bestV2 = 32;
          for (var d2 = 0; d2 < 10; d2++) {
            var v2 = bubbleContrast(MADE_COLS_X[c2], DIGIT_ROWS_Y[d2]);
            if (v2 > bestV2) { bestV2 = v2; bestD2 = d2; }
          }
          if (bestD2 >= 0) made += String(bestD2);
        }

        var opts = ["A", "B", "C", "D"], part1 = {}, detCnt = 0;
        for (var q = 1; q <= 40; q++) {
          var blk = Math.floor((q - 1) / 10), r = (q - 1) % 10;
          var bestO = "", bestVO = 32;
          for (var oi = 0; oi < 4; oi++) {
            var vo = bubbleContrast(P1_COLS_X[blk][oi], P1_ROWS_Y[r]);
            if (vo > bestVO) { bestVO = vo; bestO = opts[oi]; }
          }
          if (bestO) { part1[String(q)] = bestO; detCnt++; }
        }

        var part2 = {};
        for (var q2 = 1; q2 <= 8; q2++) {
          var pair = P2_PAIRS_X[q2 - 1], s = "", hit = false;
          for (var r2 = 0; r2 < 4; r2++) {
            var vd = bubbleContrast(pair[0], P2_ROWS_Y[r2]);
            var vs = bubbleContrast(pair[1], P2_ROWS_Y[r2]);
            if (Math.max(vd, vs) > 32) { s += vd >= vs ? "Đ" : "S"; hit = true; } else { s += "_"; }
          }
          if (hit) { part2[String(q2)] = s; detCnt++; }
        }

        var part3 = {};
        for (var q3 = 1; q3 <= 6; q3++) {
          var xs = P3_COLS_X[q3 - 1], tok = "";
          for (var ci3 = 0; ci3 < 4; ci3++) {
            var bSym = "", bV3 = 32;
            for (var ri3 = 0; ri3 < P3_ROWS_Y.length; ri3++) {
              if (ri3 === 0 && ci3 > 0) continue;
              if (ri3 === 1 && (ci3 === 0 || ci3 === 3)) continue;
              var v3 = bubbleContrast(xs[ci3], P3_ROWS_Y[ri3]);
              if (v3 > bV3) { bV3 = v3; bSym = P3_SYMS[ri3]; }
            }
            tok += bSym;
          }
          if (tok) { part3[String(q3)] = tok; detCnt++; }
        }

        window.ReactNativeWebView.postMessage(JSON.stringify({
          reqId: reqId, ok: true, fiducialsLocked: fidLocked,
          sbd8: sbd.length === 8 ? sbd : "", examVersion4: made.length === 4 ? made : "",
          part1: part1, part2: part2, part3: part3, detectedCount: detCnt
        }));
      } catch (err) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ reqId: reqId, ok: false, error: String(err) }));
      }
    };
    img.onerror = function() {
      window.ReactNativeWebView.postMessage(JSON.stringify({ reqId: reqId, ok: false, error: "Ảnh phiếu không hợp lệ." }));
    };
    img.src = "data:image/jpeg;base64," + b64;
  };
  window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({ ready: true }));
})();
</script></body></html>`;

export function MobileClassroomQrSheetViewV54({
  initialCode,
  defaultStudentName,
  defaultStudentEmail,
}: {
  initialCode?: string;
  defaultStudentName?: string;
  defaultStudentEmail?: string;
}) {
  const [codeInput, setCodeInput] = useState(() => extractQrSheetCodeV54(initialCode || ''));
  const [activeCode, setActiveCode] = useState(() => extractQrSheetCodeV54(initialCode || ''));
  const [sheet, setSheet] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [studentName, setStudentName] = useState(defaultStudentName || '');
  const [className, setClassName] = useState('');
  const [sbd8, setSbd8] = useState('');
  const [examVersion4, setExamVersion4] = useState('0101');
  const [part1Ans, setPart1Ans] = useState<Record<string, string>>({});
  const [part2Ans, setPart2Ans] = useState<Record<string, string>>({});
  const [part3Ans, setPart3Ans] = useState<Record<string, string>>({});
  const [omrStatus, setOmrStatus] = useState<string>('');
  const [essayAttached, setEssayAttached] = useState(false);
  const [scanningOmr, setScanningOmr] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showSubmitCard, setShowSubmitCard] = useState(true);
  const [receipt, setReceipt] = useState<any | null>(null);

  const [backpack, setBackpack] = useState<any | null>(null);
  const [showBackpack, setShowBackpack] = useState(false);
  const [accountLinkInput, setAccountLinkInput] = useState(defaultStudentEmail || '');

  const [showTeacherBox, setShowTeacherBox] = useState(false);
  const [teacherToken, setTeacherToken] = useState('');
  const [teacherReport, setTeacherReport] = useState<any | null>(null);
  const [openedAtMs] = useState(() => Date.now());

  const webViewRef = useRef<any>(null);
  const pendingOmrResolver = useRef<((res: any) => void) | null>(null);

  const loadBackpack = useCallback(async () => {
    try {
      const devId = await getOrCreateMobileDeviceSessionV54();
      const savedAcc = (await AsyncStorage.getItem(STORAGE_BP_ACC_V54)) || defaultStudentEmail || '';
      const bp = await fetchV54Json(
        `/api/v54/student-backpack?deviceSessionId=${encodeURIComponent(devId)}&studentAccountKey=${encodeURIComponent(savedAcc)}`,
      );
      setBackpack(bp);
    } catch {
      // ignore offline backpack load error
    }
  }, [defaultStudentEmail]);

  const loadSheetByCode = useCallback(
    async (rawCode: string) => {
      const clean = extractQrSheetCodeV54(rawCode);
      if (!clean || clean === 'ENTER') {
        setSheet(null);
        return;
      }
      setLoading(true);
      setErr(null);
      try {
        const devId = await getOrCreateMobileDeviceSessionV54();
        const d = await fetchV54Json(
          `/api/v54/exam-qr/${encodeURIComponent(clean)}?deviceSessionId=${encodeURIComponent(devId)}`,
        );
        setActiveCode(clean);
        setSheet(d);
        if (d.versionCode) setExamVersion4(String(d.versionCode).padStart(4, '0'));
        if (d.mySubmission) {
          setReceipt(d.mySubmission);
          setShowSubmitCard(false);
        } else {
          setReceipt(null);
          setShowSubmitCard(true);
        }
        void loadBackpack();
      } catch (e: any) {
        setErr(e?.message || 'Không tìm thấy mã QR đề thi này.');
      } finally {
        setLoading(false);
      }
    },
    [loadBackpack],
  );

  useEffect(() => {
    void loadBackpack();
    if (activeCode && activeCode !== 'ENTER') {
      void loadSheetByCode(activeCode);
    }
  }, [activeCode, loadBackpack, loadSheetByCode]);

  const handleOmrWebViewMessage = (ev: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(ev.nativeEvent.data);
      if (msg && msg.reqId && pendingOmrResolver.current) {
        const resolve = pendingOmrResolver.current;
        pendingOmrResolver.current = null;
        resolve(msg);
      }
    } catch {
      // ignore
    }
  };

  const handlePickAndScanOmr = async (source: 'camera' | 'library') => {
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Cần quyền máy ảnh', 'Em hãy cấp quyền Camera để chụp phiếu trả lời chuẩn Bộ GD&ĐT.');
          return;
        }
      }
      const picked =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 })
          : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9 });

      if (picked.canceled || !picked.assets?.[0]) return;
      setScanningOmr(true);
      const asset = picked.assets[0];
      const longest = Math.max(asset.width ?? 0, asset.height ?? 0);
      const actions =
        longest > 1600
          ? [asset.width >= asset.height ? { resize: { width: 1600 } } : { resize: { height: 1600 } }]
          : [];
      const manip = await manipulateAsync(asset.uri, actions, {
        compress: 0.86,
        format: SaveFormat.JPEG,
        base64: true,
      });
      if (!manip.base64) throw new Error('Không đọc được ảnh vừa chụp.');

      const reqId = `OMR_${Date.now()}`;
      const omrPromise = new Promise<any>((resolve) => {
        pendingOmrResolver.current = resolve;
        setTimeout(() => {
          if (pendingOmrResolver.current === resolve) {
            pendingOmrResolver.current = null;
            resolve({ ok: false, error: 'Quá thời gian xử lý ảnh phiếu.' });
          }
        }, 6000);
      });
      webViewRef.current?.injectJavaScript(
        `window.runOmrBase64(${JSON.stringify(reqId)}, ${JSON.stringify(manip.base64)}); true;`,
      );
      const scanned = await omrPromise;
      if (!scanned?.ok) throw new Error(scanned?.error || 'Chưa đọc được ô tô trên ảnh.');

      if (scanned.sbd8) setSbd8(scanned.sbd8);
      if (scanned.examVersion4) setExamVersion4(scanned.examVersion4);

      const expected = sheet?.items || [];
      const nextP1: Record<string, string> = { ...(scanned.part1 || {}) };
      const nextP2: Record<string, string> = { ...(scanned.part2 || {}) };
      const nextP3: Record<string, string> = { ...(scanned.part3 || {}) };
      let s1 = 0;
      let s2 = 0;
      let s3 = 0;
      expected.forEach((it: any) => {
        const pt = it.part || 'I';
        if (pt === 'I') {
          s1 += 1;
          if (scanned.part1?.[String(s1)]) nextP1[String(it.index)] = scanned.part1[String(s1)];
        } else if (pt === 'II') {
          s2 += 1;
          if (scanned.part2?.[String(s2)]) nextP2[String(it.index)] = scanned.part2[String(s2)];
        } else if (pt === 'III') {
          s3 += 1;
          if (scanned.part3?.[String(s3)]) nextP3[String(it.index)] = scanned.part3[String(s3)];
        }
      });

      setPart1Ans((prev) => ({ ...prev, ...nextP1 }));
      setPart2Ans((prev) => ({ ...prev, ...nextP2 }));
      setPart3Ans((prev) => ({ ...prev, ...nextP3 }));
      setOmrStatus(
        `${scanned.fiducialsLocked ? '✓ Đã nắn phẳng 4 góc định vị' : '✓ Đã quét ảnh phiếu'} · Tự nhận diện ${scanned.detectedCount} vùng ô tô`,
      );
    } catch (e: any) {
      Alert.alert('Chưa đọc rõ tờ phiếu', e?.message || 'Em giữ thẳng điện thoại nơi đủ sáng rồi chụp lại nhé.');
    } finally {
      setScanningOmr(false);
    }
  };

  const handleAttachEssayPhoto = async () => {
    const picked = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.85 });
    if (!picked.canceled && picked.assets?.[0]) {
      setEssayAttached(true);
    }
  };

  const togglePart2Sub = (qKey: string, subIdx: number, val: 'Đ' | 'S') => {
    setPart2Ans((prev) => {
      const cur = (prev[qKey] || '____').padEnd(4, '_').split('');
      cur[subIdx] = cur[subIdx] === val ? '_' : val;
      return { ...prev, [qKey]: cur.join('') };
    });
  };

  const handleSubmit = async () => {
    if (!activeCode) return;
    if (!studentName.trim()) {
      Alert.alert('Thiếu họ tên', 'Em vui lòng nhập Họ và tên thí sinh trước khi nộp bài nhé.');
      return;
    }
    setSubmitting(true);
    try {
      const devId = await getOrCreateMobileDeviceSessionV54();
      const elapsedSec = Math.max(5, Math.round((Date.now() - openedAtMs) / 1000));
      const cleanP2: Record<string, string> = {};
      Object.entries(part2Ans).forEach(([k, v]) => {
        cleanP2[k] = String(v).replace(/_/g, '');
      });
      const res = await fetchV54Json(`/api/v54/exam-qr/${encodeURIComponent(activeCode)}/submit`, {
        method: 'POST',
        body: JSON.stringify({
          studentName: studentName.trim(),
          className: className.trim(),
          sbd8: sbd8.trim(),
          examVersion4: examVersion4.trim(),
          deviceSessionId: devId,
          studentAccountKey: accountLinkInput.trim() || undefined,
          answers: {
            part1: part1Ans,
            part2: cleanP2,
            part3: part3Ans,
            essayImageAttached: essayAttached,
          },
          elapsedSec,
        }),
      });
      setReceipt(res);
      setShowSubmitCard(false);
      await loadSheetByCode(activeCode);
      if (res.scoreVisible) {
        Alert.alert('Đã chấm điểm xong!', `Điểm bài làm của em: ${res.totalScore} / 10 điểm. Đáp án chuẩn từng câu đã mở ngay bên dưới.`);
      } else {
        Alert.alert('Đã thu bài nộp', 'Đề đã tự động ghim vào Balo Đề 30 ngày trên điện thoại của em.');
      }
    } catch (e: any) {
      Alert.alert('Chưa gửi được bài', e?.message || 'Em kiểm tra kết nối mạng rồi thử lại nhé.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSavePermanentBackpack = async () => {
    const acc = accountLinkInput.trim();
    if (!acc || !activeCode) {
      Alert.alert('Nhập Email hoặc SĐT', 'Em nhập Email hoặc Số điện thoại để lưu vĩnh viễn đề này vào Balo Đề nhé.');
      return;
    }
    try {
      const devId = await getOrCreateMobileDeviceSessionV54();
      await fetchV54Json('/api/v54/student-backpack/save', {
        method: 'POST',
        body: JSON.stringify({
          code: activeCode,
          deviceSessionId: devId,
          studentAccountKey: acc,
          studentName: studentName || receipt?.studentName || '',
          className: className || receipt?.className || '',
        }),
      });
      await AsyncStorage.setItem(STORAGE_BP_ACC_V54, acc);
      await loadBackpack();
      Alert.alert('Đã lưu vĩnh viễn', 'Đề đã gắn vĩnh viễn vào Balo Đề Trên Lớp để em mở ôn lại mọi lúc!');
    } catch (e: any) {
      Alert.alert('Lỗi lưu Balo Đề', e?.message || 'Không lưu được vào Balo Đề.');
    }
  };

  const handleTeacherModeSwitch = async (mode: MobileQrLockModeV54) => {
    if (!teacherToken.trim() || !activeCode) {
      Alert.alert('Nhập Mã quản trị GV', 'Thầy cô nhập mã TMT_... được cấp lúc tạo đề để đổi chế độ khóa QR.');
      return;
    }
    try {
      await fetchV54Json(`/api/v54/exam-qr/${encodeURIComponent(activeCode)}/lock-control`, {
        method: 'POST',
        body: JSON.stringify({ teacherManageToken: teacherToken.trim(), lockMode: mode }),
      });
      await loadSheetByCode(activeCode);
      const rep = await fetchV54Json(
        `/api/v54/exam-qr/${encodeURIComponent(activeCode)}/teacher-report?teacherManageToken=${encodeURIComponent(teacherToken.trim())}`,
      );
      setTeacherReport(rep);
    } catch (e: any) {
      Alert.alert('Không đổi được chế độ', e?.message || 'Mã quản trị không khớp.');
    }
  };

  const isInstantGradeMode = sheet?.lockMode === 'SUBMIT_TO_REVEAL' || sheet?.lockMode === 'OPEN';

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {/* Worker WebView 1x1 ẩn chạy thuật toán nắn phẳng 4 góc định vị & đọc 602 ô tròn Bộ GD&ĐT */}
      <View style={styles.hiddenWorker}>
        <WebView
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html: OMR_HOMOGRAPHY_WORKER_HTML }}
          javaScriptEnabled
          onMessage={handleOmrWebViewMessage}
        />
      </View>

      {/* Ô nhập / dán nhanh Mã QR hoặc Link hocgihocdi.online/s/... */}
      <Card>
        <Text style={styles.secTitle}>🔎 Mở Phiếu QR Đề Thi Chuẩn Bộ GD&ĐT</Text>
        <View style={styles.lookupRow}>
          <TextInput
            value={codeInput}
            onChangeText={setCodeInput}
            placeholder="Nhập mã QR (VD: QRAUPJ) hoặc dán link /s/..."
            autoCapitalize="characters"
            style={styles.inputFlex}
          />
          <Pressable
            onPress={() => void loadSheetByCode(codeInput)}
            style={styles.goBtn}
          >
            <Text style={styles.goBtnText}>Mở phiếu</Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setShowBackpack((v) => !v);
              void loadBackpack();
            }}
            style={styles.bpBtn}
          >
            <Text style={styles.bpBtnText}>🎒 Balo ({backpack?.sheets?.length ?? 0})</Text>
          </Pressable>
        </View>
      </Card>

      {showBackpack && backpack ? (
        <Card>
          <Text style={styles.secTitle}>🎒 Balo Đề Đã Quét Trên Điện Thoại (Ghim 30 ngày & Vĩnh viễn)</Text>
          {(backpack.sheets || []).length === 0 ? (
            <Text style={styles.subText}>Chưa có phiếu QR nào trong Balo. Em mở mã QR của thầy cô là đề tự động ghim vào đây!</Text>
          ) : (
            <View style={{ gap: 8, marginTop: 6 }}>
              {(backpack.sheets || []).map((bp: any) => (
                <Pressable
                  key={bp.code}
                  onPress={() => {
                    setCodeInput(bp.code);
                    void loadSheetByCode(bp.code);
                    setShowBackpack(false);
                  }}
                  style={styles.bpRow}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.bpTitle}>{bp.examTitle} (Mã {bp.examVersion4})</Text>
                    <Text style={styles.subText}>
                      {bp.teacherName} · {bp.isPermanent ? 'Đã lưu vĩnh viễn' : 'Ghim tự động 30 ngày'}
                    </Text>
                  </View>
                  <Text style={styles.bpScoreBadge}>
                    {bp.totalScore !== null ? `${bp.totalScore}đ` : 'Mở →'}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </Card>
      ) : null}

      {loading ? (
        <View style={{ padding: 28, alignItems: 'center' }}>
          <ActivityIndicator color={ACCENT} size="large" />
          <Text style={[styles.subText, { marginTop: 8 }]}>Đang đồng bộ phiếu QR chuẩn Bộ GD&ĐT...</Text>
        </View>
      ) : err ? (
        <Card>
          <Text style={{ color: '#b91c1c', fontWeight: '700' }}>{err}</Text>
        </Card>
      ) : sheet ? (
        <>
          {/* Header Đề Thi & Nút In Phôi Gốc Bộ GD&ĐT 2 Mặt */}
          <View style={styles.heroBanner}>
            <Text style={styles.heroTag}>
              PHIẾU 2 MẶT GỐC BỘ GD&ĐT · {sheet.schoolName} · MÃ ĐỀ {sheet.versionCode}
            </Text>
            <Text style={styles.heroTitle}>{sheet.examTitle}</Text>
            <Text style={styles.heroSub}>
              Giáo viên: {sheet.teacherName} · Chế độ:{' '}
              {sheet.lockMode === 'SUBMIT_TO_REVEAL'
                ? '⚡ Quét/Nộp xong chấm điểm & xem đáp án ngay'
                : sheet.unlocked
                  ? '🔓 Đã mở đáp án & tự chấm điểm'
                  : sheet.lockMode === 'LOCKED'
                    ? '🔒 Khóa kín giờ kiểm tra'
                    : '⏱️ Hẹn giờ mở tự động'}
            </Text>
            <View style={styles.heroActions}>
              <Pressable
                onPress={() => void Linking.openURL(`${PROD_ORIGIN_V54}/api/v54/ministry-sheet/${encodeURIComponent(sheet.code)}`)}
                style={styles.printBtn}
              >
                <Text style={styles.printBtnText}>🖨️ Xem / In Phiếu Gốc Bộ GD&ĐT 2 Mặt</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setShowTeacherBox((v) => !v);
                  fetchV54Json(`/api/v54/exam-qr/${encodeURIComponent(sheet.code)}/teacher-report?proPreview=1`)
                    .then((r) => setTeacherReport(r))
                    .catch(() => {});
                }}
                style={styles.teacherToggleBtn}
              >
                <Text style={styles.teacherToggleText}>📊 Hậu kiểm GV</Text>
              </Pressable>
            </View>
          </View>

          {/* Khung Điều Khiển & Hậu Kiểm 4 Nấc Của Giáo Viên */}
          {showTeacherBox ? (
            <Card>
              <Text style={styles.secTitle}>📊 Điều Khiển Khóa QR & Phễu Hậu Kiểm Giáo Viên</Text>
              <TextInput
                value={teacherToken}
                onChangeText={setTeacherToken}
                placeholder="Nhập Mã quản trị GV (TMT_...)"
                autoCapitalize="characters"
                style={[styles.inputFull, { marginTop: 6 }]}
              />
              <View style={styles.modeBtnRow}>
                <Pressable onPress={() => void handleTeacherModeSwitch('LOCKED')} style={[styles.modeChip, { backgroundColor: '#b45309' }]}>
                  <Text style={styles.modeChipText}>🔒 Khóa giờ thi</Text>
                </Pressable>
                <Pressable onPress={() => void handleTeacherModeSwitch('SUBMIT_TO_REVEAL')} style={[styles.modeChip, { backgroundColor: '#0284c7' }]}>
                  <Text style={styles.modeChipText}>⚡ Nộp xong mở đáp án</Text>
                </Pressable>
                <Pressable onPress={() => void handleTeacherModeSwitch('OPEN')} style={[styles.modeChip, { backgroundColor: '#15803d' }]}>
                  <Text style={styles.modeChipText}>🔓 Mở ngay</Text>
                </Pressable>
              </View>
              {teacherReport ? (
                <View style={{ gap: 8, marginTop: 8 }}>
                  <Text style={styles.subText}>
                    Đã quét: {teacherReport.funnel4Stages?.stage1UniqueScanned} · Đã nộp: {teacherReport.funnel4Stages?.stage2Submitted} · Xem Video: {teacherReport.funnel4Stages?.stage3WatchedSolutionVideo} · ĐTB: {teacherReport.averageScore}
                  </Text>
                  <Pressable
                    onPress={() => void Linking.openURL(`${PROD_ORIGIN_V54}/api/v54/exam-qr/${encodeURIComponent(sheet.code)}/export.xlsx`)}
                    style={styles.xlsxBtn}
                  >
                    <Text style={styles.xlsxBtnText}>📥 Tải Sổ Điểm Lớp (.xlsx Chuẩn Excel)</Text>
                  </Pressable>
                </View>
              ) : null}
            </Card>
          ) : null}

          {/* Thẻ Kết Quả Điểm Số Sau Khi Nộp */}
          {receipt ? (
            receipt.scoreVisible ? (
              <View style={styles.scoreCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.scoreSmall}>
                    KẾT QUẢ BÀI LÀM · {String(receipt.studentName || '').toUpperCase()} (SBD {receipt.sbd8 || '—'})
                  </Text>
                  <Text style={styles.scoreBig}>{receipt.totalScore} / 10 điểm</Text>
                  <Text style={styles.scoreBreakdown}>
                    Phần I: {receipt.part1Score}đ · Phần II lũy tiến: {receipt.part2Score}đ · Phần III: {receipt.part3Score}đ
                  </Text>
                </View>
                <Pressable onPress={() => setShowSubmitCard((v) => !v)} style={styles.rescanBtn}>
                  <Text style={styles.rescanBtnText}>{showSubmitCard ? 'Ẩn phiếu' : '📷 Quét lại'}</Text>
                </Pressable>
              </View>
            ) : (
              <Card>
                <Text style={{ fontWeight: '800', color: '#166534', fontSize: 14.5 }}>
                  ✓ Đã thu bài nộp của {receipt.studentName} (Biên nhận #{receipt.receiptCode})
                </Text>
                <Text style={[styles.subText, { marginTop: 4 }]}>
                  Giáo viên đang bật chế độ khóa kín trong giờ làm bài. Điểm số và Video giải chi tiết sẽ mở ngay tại đây khi thầy cô mở khóa!
                </Text>
              </Card>
            )
          ) : null}

          {/* Khung Chụp Quét Phiếu Giấy Bộ GD&ĐT (Nắn Phẳng 4 Góc) + Tích Nộp Trực Tiếp */}
          {showSubmitCard || !sheet.unlocked ? (
            <Card>
              <Text style={styles.secTitle}>
                {isInstantGradeMode
                  ? '⚡ Chụp Quét Phiếu Giấy Bộ GD&ĐT Hoặc Tích Chọn — Nộp Xong Chấm & Xem Đáp Án Ngay'
                  : '📷 Chụp Quét Phiếu Giấy Bộ GD&ĐT Hoặc Tích Chọn Để Nộp Bài'}
              </Text>
              <View style={styles.cameraBox}>
                <View style={styles.cameraRow}>
                  <Pressable
                    disabled={scanningOmr}
                    onPress={() => void handlePickAndScanOmr('camera')}
                    style={styles.camPrimaryBtn}
                  >
                    <Text style={styles.camPrimaryText}>
                      {scanningOmr ? '⏳ Đang nắn 4 góc...' : '📷 Chụp Mặt 1 Trắc Nghiệm'}
                    </Text>
                  </Pressable>
                  <Pressable
                    disabled={scanningOmr}
                    onPress={() => void handlePickAndScanOmr('library')}
                    style={styles.camSecondaryBtn}
                  >
                    <Text style={styles.camSecondaryText}>🖼️ Chọn ảnh</Text>
                  </Pressable>
                  <Pressable onPress={() => void handleAttachEssayPhoto()} style={styles.camSecondaryBtn}>
                    <Text style={styles.camSecondaryText}>{essayAttached ? '✓ Mặt 2 TL' : '📎 Mặt 2 TL'}</Text>
                  </Pressable>
                </View>
                {omrStatus ? <Text style={styles.omrOkText}>{omrStatus}</Text> : null}
              </View>

              <View style={{ gap: 8, marginTop: 10 }}>
                <TextInput
                  value={studentName}
                  onChangeText={setStudentName}
                  placeholder="4. Họ và tên thí sinh (*)"
                  style={styles.inputFull}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={className}
                    onChangeText={setClassName}
                    placeholder="Lớp (12A1)"
                    style={[styles.inputFlex, { flex: 0.9 }]}
                  />
                  <TextInput
                    value={sbd8}
                    onChangeText={setSbd8}
                    placeholder="7. SBD (8 số)"
                    keyboardType="number-pad"
                    maxLength={8}
                    style={[styles.inputFlex, { flex: 1.2 }]}
                  />
                  <TextInput
                    value={examVersion4}
                    onChangeText={setExamVersion4}
                    placeholder="8. Mã đề"
                    keyboardType="number-pad"
                    maxLength={4}
                    style={[styles.inputFlex, { flex: 0.9 }]}
                  />
                </View>
              </View>

              <View style={{ gap: 10, marginTop: 12 }}>
                {(sheet.items || []).map((it: any) => {
                  const pt = it.part || 'I';
                  const qKey = String(it.index);
                  const curP2 = (part2Ans[qKey] || '____').padEnd(4, '_');
                  return (
                    <View key={it.index} style={styles.qCard}>
                      <Text style={styles.qTitle}>
                        Phần {pt} · Câu {it.index} ({it.lesson})
                      </Text>
                      <Text style={styles.qPrompt}>{it.promptPreview}</Text>
                      {pt === 'I' ? (
                        <View style={styles.bubbleRow}>
                          {(['A', 'B', 'C', 'D'] as const).map((opt) => {
                            const on = part1Ans[qKey] === opt;
                            return (
                              <Pressable
                                key={opt}
                                onPress={() => setPart1Ans((p) => ({ ...p, [qKey]: opt }))}
                                style={[styles.bubble, on && styles.bubbleActive]}
                              >
                                <Text style={[styles.bubbleText, on && styles.bubbleTextActive]}>{opt}</Text>
                              </Pressable>
                            );
                          })}
                        </View>
                      ) : pt === 'II' ? (
                        <View style={styles.p2Grid}>
                          {(['a', 'b', 'c', 'd'] as const).map((lbl, sIdx) => {
                            const ch = curP2[sIdx];
                            return (
                              <View key={lbl} style={styles.p2SubChip}>
                                <Text style={{ fontWeight: '800', fontSize: 12 }}>{lbl})</Text>
                                {(['Đ', 'S'] as const).map((ds) => {
                                  const on = ch === ds;
                                  return (
                                    <Pressable
                                      key={ds}
                                      onPress={() => togglePart2Sub(qKey, sIdx, ds)}
                                      style={[styles.miniBub, on && styles.bubbleActive]}
                                    >
                                      <Text style={[styles.miniBubText, on && styles.bubbleTextActive]}>{ds}</Text>
                                    </Pressable>
                                  );
                                })}
                              </View>
                            );
                          })}
                        </View>
                      ) : pt === 'III' ? (
                        <TextInput
                          value={part3Ans[qKey] || ''}
                          onChangeText={(v) => setPart3Ans((p) => ({ ...p, [qKey]: v }))}
                          placeholder="Đáp số chuẩn Bộ (VD: -1,5)"
                          maxLength={4}
                          style={[styles.inputFull, { marginTop: 6, width: 180, fontWeight: '800' }]}
                        />
                      ) : (
                        <Text style={styles.subText}>Trình bày ở Mặt 2 Tự luận</Text>
                      )}
                    </View>
                  );
                })}
              </View>

              <View style={{ marginTop: 14 }}>
                <PrimaryButton
                  title={
                    submitting
                      ? 'Đang chấm bài...'
                      : isInstantGradeMode
                        ? '📤 Nộp Bài — Chấm Điểm & Mở Đáp Án Ngay'
                        : '📤 Nộp Phiếu Trả Lời Cho Giáo Viên'
                  }
                  disabled={submitting}
                  onPress={() => void handleSubmit()}
                />
              </View>
            </Card>
          ) : null}

          {/* Bảng Đáp Án Chuẩn & Video Giải Chi Tiết (100% Store-Safe: Không hiển thị giá tiền hay thanh toán) */}
          {sheet.unlocked ? (
            <Card>
              <Text style={styles.secTitle}>✅ Đáp Án Chuẩn & Lời Giải Video 1080p Từng Câu</Text>
              <View style={{ gap: 10, marginTop: 8 }}>
                {(sheet.items || []).map((it: any) => {
                  const qKey = String(it.index);
                  const stuAns = receipt?.studentAnswers;
                  const picked =
                    it.part === 'II'
                      ? stuAns?.part2?.[qKey]
                      : it.part === 'III'
                        ? stuAns?.part3?.[qKey]
                        : stuAns?.part1?.[qKey];
                  const isWrong = Array.isArray(receipt?.wrongRootIndices) && receipt.wrongRootIndices.includes(it.index);
                  return (
                    <View
                      key={it.index}
                      style={[
                        styles.ansRow,
                        picked ? (isWrong ? styles.ansRowWrong : styles.ansRowOk) : null,
                      ]}
                    >
                      <Text style={styles.qTitle}>
                        Phần {it.part || 'I'} · Câu {it.index} · Đáp án chuẩn: {it.answerText}
                        {picked ? ` · Em nộp: ${picked} (${isWrong ? 'Sai' : 'Đúng'})` : ''}
                      </Text>
                      <Text style={styles.qPrompt}>{it.promptPreview}</Text>
                      {it.seoPath ? (
                        <Pressable
                          onPress={async () => {
                            const devId = await getOrCreateMobileDeviceSessionV54();
                            fetchV54Json(`/api/v54/exam-qr/${encodeURIComponent(sheet.code)}/telemetry`, {
                              method: 'POST',
                              body: JSON.stringify({ deviceSessionId: devId, action: 'watched_video', questionIndex: it.index }),
                            }).catch(() => {});
                            const slug = String(it.seoPath).replace(/^\/cau-hoi\//, '');
                            router.push(`/s/cau-hoi/${slug}` as any);
                          }}
                          style={styles.watchBtn}
                        >
                          <Text style={styles.watchBtnText}>🎬 Xem Video 1080p Chữa Bài & Luyện Câu Đổi Số →</Text>
                        </Pressable>
                      ) : MOBILE_HIDE_COMMERCE ? (
                        <Text style={[styles.subText, { marginTop: 4 }]}>
                          Đã lưu vào danh sách câu cần ôn tập trong Balo Đề của em.
                        </Text>
                      ) : null}
                    </View>
                  );
                })}
              </View>
            </Card>
          ) : null}

          {/* Lưu Vĩnh Viễn Vào Balo Đề */}
          <Card>
            <Text style={styles.secTitle}>🎒 Ghim Vĩnh Viễn Vào Balo Đề Để Ôn Lại Sau Khi Tắt Máy</Text>
            <Text style={styles.subText}>
              Đề đã tự ghim 30 ngày trên điện thoại này. Nhập Email hoặc SĐT tài khoản học sinh để đồng bộ vĩnh viễn và tạo Đề Vá Lỗ Hổng từ các câu làm sai.
            </Text>
            <View style={[styles.lookupRow, { marginTop: 8 }]}>
              <TextInput
                value={accountLinkInput}
                onChangeText={setAccountLinkInput}
                placeholder="Email hoặc Số điện thoại của em"
                style={styles.inputFlex}
              />
              <Pressable onPress={() => void handleSavePermanentBackpack()} style={styles.goBtn}>
                <Text style={styles.goBtnText}>Lưu vĩnh viễn</Text>
              </Pressable>
            </View>
          </Card>
        </>
      ) : null}
    </ScrollView>
  );
}

// Thẻ Lối Tắt Đặt Ngay Trên Trang Chủ Học Sinh ((app)/(tabs)/index.tsx)
export function MobileStudentQrAndBackpackCardV54({
  studentName,
  studentEmail,
}: {
  studentName?: string;
  studentEmail?: string;
}) {
  const [quickCode, setQuickCode] = useState('');
  return (
    <Card>
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Text style={styles.secTitle}>📷 Quét Phiếu QR Bộ GD&ĐT & Balo Đề Trên Lớp</Text>
          <View style={styles.liveTag}>
            <Text style={styles.liveTagText}>2 MẶT CHUẨN BỘ</Text>
          </View>
        </View>
        <Text style={styles.subText}>
          Chụp tờ phiếu trả lời Bộ GD&ĐT đã tô chì để tự nắn phẳng 4 góc, chấm điểm tức thì, xem Video 1080p và lưu vào Balo Đề ôn lại mọi lúc.
        </Text>
        <View style={[styles.lookupRow, { marginTop: 4 }]}>
          <TextInput
            value={quickCode}
            onChangeText={setQuickCode}
            placeholder="Nhập mã QR trên tờ phiếu (VD: QRAUPJ)"
            autoCapitalize="characters"
            style={styles.inputFlex}
          />
          <Pressable
            onPress={() => {
              const c = extractQrSheetCodeV54(quickCode) || 'ENTER';
              router.push({
                pathname: `/s/${c}` as any,
                params: { name: studentName || '', email: studentEmail || '' },
              });
            }}
            style={styles.goBtn}
          >
            <Text style={styles.goBtnText}>{quickCode.trim() ? 'Quét & Nộp' : 'Mở Balo Đề'}</Text>
          </Pressable>
        </View>
      </View>
    </Card>
  );
}

// Thẻ Tạo Nhanh Phiếu QR 2 Mặt Gốc Bộ GD&ĐT Dành Cho Giáo Viên Trên Mobile ((teacher)/shuffle.tsx)
export function MobileTeacherQrMinistryStudioCardV54({
  teacherName,
}: {
  teacherName?: string;
}) {
  const [title, setTitle] = useState('Đề kiểm tra Toán THPT — Phiếu 2 mặt Bộ GD&ĐT');
  const [versionCode, setVersionCode] = useState('0102');
  const [mode, setMode] = useState<MobileQrLockModeV54>('SUBMIT_TO_REVEAL');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<any | null>(null);

  const handleCreate = async () => {
    setBusy(true);
    try {
      const res = await fetchV54Json('/api/v54/exam-qr/create', {
        method: 'POST',
        body: JSON.stringify({
          examTitle: title.trim() || 'Đề kiểm tra chuẩn Bộ GD&ĐT',
          versionCode: versionCode.trim() || '0101',
          teacherName: teacherName || 'Giáo viên Toán',
          lockMode: mode,
        }),
      });
      setCreated(res);
    } catch (e: any) {
      Alert.alert('Chưa tạo được mã QR', e?.message || 'Thầy cô kiểm tra kết nối mạng nhé.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <Text style={styles.secTitle}>📋 Tạo Phiếu 2 Mặt Gốc Bộ GD&ĐT Gắn Mã QR (V5.4.1)</Text>
      <Text style={styles.subText}>
        Mặt trước giữ nguyên phôi gốc Bộ GD&ĐT (đổi ô chữ ký giám thị thành Mã QR) · Mặt sau Tự luận. Hỗ trợ cả Khóa kín giờ thi và Nộp xong chấm & mở đáp án ngay.
      </Text>
      <View style={{ gap: 8, marginTop: 8 }}>
        <TextInput value={title} onChangeText={setTitle} placeholder="Tên đề kiểm tra / bài tập" style={styles.inputFull} />
        <View style={styles.modeBtnRow}>
          <Pressable
            onPress={() => setMode('SUBMIT_TO_REVEAL')}
            style={[styles.modeChip, { backgroundColor: mode === 'SUBMIT_TO_REVEAL' ? '#0284c7' : '#64748b' }]}
          >
            <Text style={styles.modeChipText}>⚡ Nộp xong chấm & mở đáp án</Text>
          </Pressable>
          <Pressable
            onPress={() => setMode('LOCKED')}
            style={[styles.modeChip, { backgroundColor: mode === 'LOCKED' ? '#b45309' : '#64748b' }]}
          >
            <Text style={styles.modeChipText}>🔒 Khóa kín giờ thi</Text>
          </Pressable>
        </View>
        <PrimaryButton
          title={busy ? 'Đang sinh phiếu Bộ GD&ĐT...' : '✨ Tạo Mã QR & Phôi Phiếu 2 Mặt Bộ GD&ĐT'}
          disabled={busy}
          onPress={() => void handleCreate()}
        />
        {created ? (
          <View style={styles.createdBox}>
            <Text style={{ fontWeight: '800', color: '#0f172a', fontSize: 13.5 }}>
              ✓ Mã phiếu QR: {created.code} · Mã quản trị GV: {created.teacherManageToken}
            </Text>
            <View style={[styles.heroActions, { marginTop: 6 }]}>
              <Pressable
                onPress={() => void Linking.openURL(`${PROD_ORIGIN_V54}/api/v54/ministry-sheet/${encodeURIComponent(created.code)}`)}
                style={styles.printBtn}
              >
                <Text style={styles.printBtnText}>🖨️ Mở PDF In 2 Mặt Chuẩn Bộ</Text>
              </Pressable>
              <Pressable
                onPress={() => router.push(`/s/${created.code}` as any)}
                style={styles.goBtn}
              >
                <Text style={styles.goBtnText}>Xem trang HS & Hậu kiểm</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { padding: 14, gap: 12, paddingBottom: 36 },
  hiddenWorker: { width: 1, height: 1, opacity: 0, position: 'absolute', left: -9999 },
  secTitle: { fontSize: 15, fontWeight: '800', color: '#0f172a' },
  subText: { fontSize: 12.5, color: '#475569', lineHeight: 18 },
  lookupRow: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 6 },
  inputFlex: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    backgroundColor: '#fff',
    fontSize: 13.5,
  },
  inputFull: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 9,
    backgroundColor: '#fff',
    fontSize: 13.5,
  },
  goBtn: {
    backgroundColor: ACCENT,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  goBtnText: { color: '#fff', fontWeight: '800', fontSize: 12.5 },
  bpBtn: {
    backgroundColor: '#0284c7',
    borderRadius: 10,
    paddingHorizontal: 11,
    paddingVertical: 10,
  },
  bpBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  bpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#86efac',
  },
  bpTitle: { fontSize: 13.5, fontWeight: '800', color: '#065f46' },
  bpScoreBadge: { fontSize: 12.5, fontWeight: '900', color: '#047857' },
  heroBanner: {
    backgroundColor: '#0f172a',
    borderRadius: 16,
    padding: 16,
    gap: 6,
  },
  heroTag: { fontSize: 11.5, fontWeight: '800', color: '#6ee7b7' },
  heroTitle: { fontSize: 18, fontWeight: '900', color: '#fff' },
  heroSub: { fontSize: 12.5, color: '#cbd5e1', lineHeight: 18 },
  heroActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  printBtn: { backgroundColor: '#be123c', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 8 },
  printBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  teacherToggleBtn: {
    borderWidth: 1,
    borderColor: '#64748b',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  teacherToggleText: { color: '#e2e8f0', fontWeight: '700', fontSize: 12 },
  modeBtnRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  modeChip: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 7 },
  modeChipText: { color: '#fff', fontWeight: '800', fontSize: 11.5 },
  xlsxBtn: { backgroundColor: '#15803d', borderRadius: 9, paddingVertical: 9, alignItems: 'center' },
  xlsxBtnText: { color: '#fff', fontWeight: '800', fontSize: 12.5 },
  scoreCard: {
    backgroundColor: '#1e3a8a',
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  scoreSmall: { color: '#bfdbfe', fontSize: 11.5, fontWeight: '800' },
  scoreBig: { color: '#fff', fontSize: 26, fontWeight: '900', marginTop: 2 },
  scoreBreakdown: { color: '#dbeafe', fontSize: 12.5, marginTop: 2 },
  rescanBtn: {
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  rescanBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  cameraBox: {
    marginTop: 8,
    padding: 11,
    borderRadius: 12,
    backgroundColor: '#f0f9ff',
    borderWidth: 1,
    borderColor: '#7dd3fc',
    gap: 6,
  },
  cameraRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  camPrimaryBtn: { backgroundColor: '#0284c7', borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  camPrimaryText: { color: '#fff', fontWeight: '800', fontSize: 12.5 },
  camSecondaryBtn: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#64748b',
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  camSecondaryText: { color: '#1e293b', fontWeight: '800', fontSize: 12 },
  omrOkText: { fontSize: 12, fontWeight: '800', color: '#0369a1' },
  qCard: {
    borderWidth: 1,
    borderColor: '#cbd5e1',
    backgroundColor: '#f8fafc',
    borderRadius: 11,
    padding: 11,
    gap: 4,
  },
  qTitle: { fontSize: 12.5, fontWeight: '800', color: '#0f172a' },
  qPrompt: { fontSize: 13, color: '#334155', lineHeight: 18 },
  bubbleRow: { flexDirection: 'row', gap: 10, marginTop: 6 },
  bubble: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#334155',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bubbleActive: { backgroundColor: '#0f172a', borderColor: '#0f172a' },
  bubbleText: { fontWeight: '800', color: '#0f172a', fontSize: 13 },
  bubbleTextActive: { color: '#fff' },
  p2Grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 },
  p2SubChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#cbd5e1',
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  miniBub: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#64748b',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniBubText: { fontSize: 11, fontWeight: '800', color: '#1e293b' },
  ansRow: {
    borderWidth: 1,
    borderColor: '#e2e8f0',
    borderRadius: 11,
    padding: 11,
    gap: 4,
    backgroundColor: '#fff',
  },
  ansRowOk: { backgroundColor: '#f0fdf4', borderColor: '#86efac' },
  ansRowWrong: { backgroundColor: '#fff1f2', borderColor: '#fca5a5' },
  watchBtn: {
    marginTop: 6,
    backgroundColor: '#059669',
    borderRadius: 9,
    paddingVertical: 8,
    paddingHorizontal: 11,
    alignSelf: 'flex-start',
  },
  watchBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  liveTag: { backgroundColor: '#dcfce7', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  liveTagText: { fontSize: 10.5, fontWeight: '900', color: '#166534' },
  createdBox: {
    backgroundColor: '#f0fdf4',
    borderWidth: 1,
    borderColor: '#86efac',
    borderRadius: 11,
    padding: 11,
    marginTop: 4,
  },
});

// Phân hệ V5.2.0 trên Mobile (100% Store-Safe cho Apple App Store & Google Play):
// 1. Chuỗi ngày giữ phong độ (Daily Streak lưu bền vững AsyncStorage)
// 2. Nhắc học 20:00 tối đúng chủ đề đang yếu
// 3. Phiếu Công Thức 1 Trang A4 lưu sẵn trên máy (mở tức thì cả khi mất mạng 4G)
// 4. Câu gỡ bẫy 90 giây Đổi số 1–1 nâng chuỗi Streak mỗi ngày

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MathContent } from './MathContent';
import { ACCENT, Card } from './ui';

const STREAK_STORAGE_KEY = 'ht_v52_mobile_streak_state_v1';
const REMINDER_20H_KEY = 'ht_v52_mobile_reminder_20h_v1';
const OFFLINE_A4_CACHE_KEY = 'ht_v52_mobile_offline_a4_sheet_v1';

interface StreakStateV52 {
  count: number;
  lastCompletedDate: string;
}

interface OfflineA4FormulaItem {
  title: string;
  formulaTex: string;
  note: string;
}

const BUILTIN_OFFLINE_A4_BY_GRADE: Record<'10' | '11' | '12', OfflineA4FormulaItem[]> = {
  '12': [
    {
      title: '1. Đơn điệu & Cực trị hàm số',
      formulaTex: "$f'(x) \\ge 0,\\ \\forall x \\in (a;b) \\Rightarrow f(x)$ đồng biến trên $(a;b)$ (dấu $=$ tại hữu hạn điểm).",
      note: 'Bẫy hay gặp: Luôn loại điểm làm mẫu số bằng 0 khỏi bảng xét dấu.',
    },
    {
      title: '2. Tiệm cận đứng, ngang & xiên hàm phân thức',
      formulaTex: '$y = \\frac{ax^2 + bx + c}{mx + n} = px + q + \\frac{r}{mx + n}\\ (r \\neq 0) \\Rightarrow$ TCX: $y = px + q$.',
      note: 'Chia đa thức hoặc bấm Casio CALC $x = 1000$ để tìm nhanh hệ số $p, q$.',
    },
    {
      title: '3. Nguyên hàm & Tích phân hàm chẵn đối xứng',
      formulaTex: '$\\int_{-a}^{a} \\frac{f(x)}{b^x + 1}\\,\\mathrm{d}x = \\int_{0}^{a} f(x)\\,\\mathrm{d}x$ (khi $f(-x) = f(x)$).',
      note: 'Áp dụng cực nhanh cho câu vận dụng tích phân chống Casio.',
    },
    {
      title: '4. Tọa độ Oxyz & Xác suất có điều kiện Bayes',
      formulaTex: '$P(A \\mid B) = \\frac{P(A \\cap B)}{P(B)};\\quad d(M, (P)) = \\frac{|Ax_0 + By_0 + Cz_0 + D|}{\\sqrt{A^2 + B^2 + C^2}}$.',
      note: 'Thống kê ghép nhóm chuẩn SGK Kết nối tri thức chỉ dùng bảng 2 dòng (Nhóm + Tần số).',
    },
  ],
  '11': [
    {
      title: '1. Công thức Mũ & Lôgarit cốt lõi',
      formulaTex: '$\\log_a(MN) = \\log_a M + \\log_a N\\ (M, N > 0);\\quad \\log_{a^k} b = \\frac{1}{k}\\log_a b$.',
      note: 'Bẫy mất điểm: Với cơ số $0 < a < 1$, giải bất phương trình bắt buộc đổi chiều!',
    },
    {
      title: '2. Cấp số cộng & Cấp số nhân',
      formulaTex: '$u_n = u_1 + (n - 1)d;\\quad S_n = \\frac{n(u_1 + u_n)}{2};\\quad v_n = v_1 \\cdot q^{n-1}$.',
      note: 'Kiểm tra kỹ số số hạng $n$ trước khi thế vào công thức tổng.',
    },
    {
      title: '3. Đạo hàm hàm hợp & Tiếp tuyến',
      formulaTex: "$[u(x)^n]' = n \\cdot u(x)^{n-1} \\cdot u'(x);\\quad y - y_0 = f'(x_0)(x - x_0)$.",
      note: 'Bấm $d/dx$ trên Casio để kiểm chứng lại hệ số góc tiếp tuyến trong 5 giây.',
    },
  ],
  '10': [
    {
      title: '1. Đỉnh & Trục đối xứng Parabol bậc hai',
      formulaTex: '$y = ax^2 + bx + c\\ (a \\neq 0)$ có đỉnh $I\\left(-\\frac{b}{2a};\\ -\\frac{\\Delta}{4a}\\right)$.',
      note: 'Khi $a > 0$ hàm đạt GTNN tại $x = -b/(2a)$; khi $a < 0$ hàm đạt GTLN.',
    },
    {
      title: '2. Định lý Côsin & Định lý Sin trong tam giác',
      formulaTex: '$a^2 = b^2 + c^2 - 2bc\\cos A;\\quad \\frac{a}{\\sin A} = \\frac{b}{\\sin B} = \\frac{c}{\\sin C} = 2R$.',
      note: 'Đổi máy tính sang chế độ Độ (DEG) trước khi bấm góc tam giác.',
    },
    {
      title: '3. Phương trình đường thẳng & Đường tròn Oxy',
      formulaTex: '$(x - a)^2 + (y - b)^2 = R^2$ có tâm $I(a; b)$, bán kính $R = \\sqrt{a^2 + b^2 - c}$.',
      note: 'Điều kiện để $x^2 + y^2 - 2ax - 2by + c = 0$ là đường tròn: $a^2 + b^2 - c > 0$.',
    },
  ],
};

interface QuickDrillV52 {
  topic: string;
  promptTex: string;
  options: Array<{ label: string; isCorrect: boolean }>;
  explainTex: string;
}

function buildDailyTwinDrillV52(gradeCode: '10' | '11' | '12', daySeed: number): QuickDrillV52 {
  const k = (daySeed % 4) + 2; // 2..5
  if (gradeCode === '10') {
    const a = k;
    const b = k + 1;
    return {
      topic: 'Phương trình đường tròn Oxy',
      promptTex: `Trong mặt phẳng $Oxy$, tọa độ tâm $I$ của đường tròn $(C): (x - ${a})^2 + (y + ${b})^2 = 25$ là:`,
      options: [
        { label: `A. $I(${a}; -${b})$`, isCorrect: true },
        { label: `B. $I(-${a}; ${b})$`, isCorrect: false },
        { label: `C. $I(${a}; ${b})$`, isCorrect: false },
        { label: `D. $I(${a}; 5)$`, isCorrect: false },
      ],
      explainTex: `Đưa về dạng chuẩn $(x - a)^2 + (y - b)^2 = R^2$ ta được tâm $I(${a}; -${b})$.`,
    };
  }
  if (gradeCode === '11') {
    const rhs = k;
    const val = Math.pow(2, rhs) + 3;
    return {
      topic: 'Phương trình Lôgarit cơ bản',
      promptTex: `Nghiệm của phương trình $\\log_2(x - 3) = ${rhs}$ là:`,
      options: [
        { label: `A. $x = ${val}$`, isCorrect: true },
        { label: `B. $x = ${val - 3}$`, isCorrect: false },
        { label: `C. $x = ${2 * rhs + 3}$`, isCorrect: false },
        { label: `D. $x = ${val - 6}$`, isCorrect: false },
      ],
      explainTex: `Điều kiện $x > 3$. Khi đó $x - 3 = 2^{${rhs}} = ${Math.pow(2, rhs)} \\Leftrightarrow x = ${val}$.`,
    };
  }
  return {
    topic: 'Tiệm cận ngang hàm phân thức',
    promptTex: `Tiệm cận ngang của đồ thị hàm số $y = \\frac{${2 * k}x - 3}{x + ${k}}$ là đường thẳng:`,
    options: [
      { label: `A. $y = ${2 * k}$`, isCorrect: true },
      { label: `B. $x = -${k}$`, isCorrect: false },
      { label: `C. $y = -\\frac{3}{${k}}$`, isCorrect: false },
      { label: `D. $y = ${k}$`, isCorrect: false },
    ],
    explainTex: `Ta có $\\lim_{x \\to \\pm\\infty} y = ${2 * k}$ nên đường thẳng $y = ${2 * k}$ là tiệm cận ngang (còn $x = -${k}$ là tiệm cận đứng).`,
  };
}

function getLocalTodayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function getLocalYesterdayIso(): string {
  const d = new Date(Date.now() - 86_400_000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function MobileStreakOfflineA4V52({
  studentName,
  studentGrade,
  weakTopicHint,
  onlineFormulaCards,
}: {
  studentName?: string | null;
  studentGrade?: string | null;
  weakTopicHint?: string | null;
  onlineFormulaCards?: Array<{ title?: string; formulaTex?: string; note?: string }>;
}) {
  const gradeCode: '10' | '11' | '12' =
    studentGrade === '10' || studentGrade === '11' || studentGrade === '12' ? studentGrade : '12';

  const [streak, setStreak] = useState<StreakStateV52>({ count: 1, lastCompletedDate: '' });
  const [reminder20hEnabled, setReminder20hEnabled] = useState(true);
  const [offlineSheetOpen, setOfflineSheetOpen] = useState(false);
  const [cachedSheets, setCachedSheets] = useState<OfflineA4FormulaItem[]>(
    BUILTIN_OFFLINE_A4_BY_GRADE[gradeCode],
  );
  const [pickedDrillIdx, setPickedDrillIdx] = useState<number | null>(null);

  const todayIso = getLocalTodayIso();
  const daySeed = useMemo(() => {
    const parts = todayIso.split('-').map((n) => Number(n) || 0);
    return (parts[1] ?? 1) * 31 + (parts[2] ?? 1);
  }, [todayIso]);

  const drill = useMemo(() => buildDailyTwinDrillV52(gradeCode, daySeed), [gradeCode, daySeed]);
  const completedToday = streak.lastCompletedDate === todayIso;

  useEffect(() => {
    void AsyncStorage.getItem(STREAK_STORAGE_KEY)
      .then((raw) => {
        if (!raw) return;
        const parsed = JSON.parse(raw) as StreakStateV52;
        if (parsed && typeof parsed.count === 'number') {
          setStreak(parsed);
        }
      })
      .catch(() => undefined);

    void AsyncStorage.getItem(REMINDER_20H_KEY)
      .then((val) => {
        if (val === '0') setReminder20hEnabled(false);
      })
      .catch(() => undefined);

    void AsyncStorage.getItem(`${OFFLINE_A4_CACHE_KEY}_${gradeCode}`)
      .then((raw) => {
        if (!raw) {
          setCachedSheets(BUILTIN_OFFLINE_A4_BY_GRADE[gradeCode]);
          return;
        }
        const parsed = JSON.parse(raw) as OfflineA4FormulaItem[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCachedSheets(parsed);
        }
      })
      .catch(() => setCachedSheets(BUILTIN_OFFLINE_A4_BY_GRADE[gradeCode]));
  }, [gradeCode]);

  // Tự động đồng bộ & lưu Offline phiếu công thức A4 vào máy mỗi khi có mạng
  useEffect(() => {
    if (!Array.isArray(onlineFormulaCards) || onlineFormulaCards.length === 0) return;
    const mapped: OfflineA4FormulaItem[] = onlineFormulaCards
      .slice(0, 6)
      .map((c, i) => ({
        title: String(c.title || `Công thức trọng tâm #${i + 1}`),
        formulaTex: String(c.formulaTex || ''),
        note: String(c.note || 'Ôn nhanh 30 giây trước khi làm đề.'),
      }))
      .filter((c) => c.formulaTex.length > 0);
    if (mapped.length >= 2) {
      setCachedSheets(mapped);
      void AsyncStorage.setItem(`${OFFLINE_A4_CACHE_KEY}_${gradeCode}`, JSON.stringify(mapped)).catch(
        () => undefined,
      );
    }
  }, [onlineFormulaCards, gradeCode]);

  const handleToggleReminder20h = () => {
    const next = !reminder20hEnabled;
    setReminder20hEnabled(next);
    void Haptics.selectionAsync().catch(() => undefined);
    void AsyncStorage.setItem(REMINDER_20H_KEY, next ? '1' : '0').catch(() => undefined);
  };

  const handlePickDrillOption = (idx: number) => {
    setPickedDrillIdx(idx);
    const opt = drill.options[idx];
    if (!opt) return;
    if (opt.isCorrect) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      if (!completedToday) {
        const yesterdayIso = getLocalYesterdayIso();
        const nextCount =
          streak.lastCompletedDate === yesterdayIso
            ? streak.count + 1
            : streak.lastCompletedDate === todayIso
              ? streak.count
              : Math.max(1, streak.count + 1);
        const nextState: StreakStateV52 = { count: nextCount, lastCompletedDate: todayIso };
        setStreak(nextState);
        void AsyncStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(nextState)).catch(() => undefined);
      }
    } else {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
    }
  };

  const displayWeakTopic = (weakTopicHint || '').trim() || drill.topic;
  const firstName = (studentName || 'em').trim().split(/\s+/).slice(-1)[0] || 'em';

  return (
    <Card>
      {/* Hàng 1: Chuỗi Streak giữ phong độ + Nút Phiếu Công Thức 1 Trang A4 Offline */}
      <View style={styles.topRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kicker}>🔥 CHUỖI NGÀY GIỮ PHONG ĐỘ</Text>
          <Text style={styles.streakNum}>
            {streak.count} ngày liên tiếp {completedToday ? '· Đã giữ chuỗi hôm nay' : ''}
          </Text>
        </View>
        <Pressable
          style={styles.offlineA4Btn}
          onPress={() => {
            void Haptics.selectionAsync().catch(() => undefined);
            setOfflineSheetOpen(true);
          }}
        >
          <Text style={styles.offlineA4BtnText}>📄 Phiếu A4 Offline</Text>
        </Pressable>
      </View>

      {/* Hàng 2: Nhắc học 20:00 tối đúng chỗ yếu */}
      <View style={styles.remindBox}>
        <View style={styles.remindHeader}>
          <Text style={styles.remindLabel}>⏰ Nhắc học 20:00 tối đúng chỗ yếu</Text>
          <Pressable
            onPress={handleToggleReminder20h}
            style={[
              styles.remindToggle,
              reminder20hEnabled ? styles.remindToggleOn : styles.remindToggleOff,
            ]}
          >
            <Text
              style={[
                styles.remindToggleText,
                reminder20hEnabled ? styles.remindToggleTextOn : styles.remindToggleTextOff,
              ]}
            >
              {reminder20hEnabled ? 'Đang bật 20:00' : 'Đang tắt'}
            </Text>
          </Pressable>
        </View>
        <Text style={styles.remindBody}>
          {firstName} ơi, trọng tâm 90 giây tối nay là <Text style={{ fontWeight: '800' }}>{displayWeakTopic}</Text> để nâng chuỗi lên{' '}
          <Text style={{ fontWeight: '800' }}>{completedToday ? streak.count : streak.count + 1} ngày</Text>.
        </Text>
      </View>

      {/* Hàng 3: Câu gỡ bẫy 90 giây Đổi số 1–1 ngay trên Tab Hôm nay */}
      <View style={styles.drillBox}>
        <View style={styles.drillHeader}>
          <Text style={styles.drillTitle}>⚡ Câu gỡ bẫy 90 giây (Đổi số 1–1)</Text>
          <Text style={styles.drillStatus}>
            {completedToday ? '✓ Đã cộng Streak' : 'Giải đúng +1 ngày'}
          </Text>
        </View>
        <MathContent tex={drill.promptTex} autoHeight />
        <View style={styles.optGrid}>
          {drill.options.map((opt, idx) => {
            const picked = pickedDrillIdx === idx;
            const showRight = pickedDrillIdx !== null && opt.isCorrect;
            const showWrong = picked && !opt.isCorrect;
            return (
              <Pressable
                key={idx}
                onPress={() => handlePickDrillOption(idx)}
                style={[
                  styles.optBtn,
                  showRight && styles.optBtnRight,
                  showWrong && styles.optBtnWrong,
                ]}
              >
                <MathContent tex={opt.label} autoHeight />
              </Pressable>
            );
          })}
        </View>
        {pickedDrillIdx !== null ? (
          <View style={styles.explainWrap}>
            <MathContent tex={drill.explainTex} autoHeight />
          </View>
        ) : null}
      </View>

      {/* Modal Phiếu Công Thức 1 Trang A4 mở tức thì cả khi mất mạng 4G */}
      <Modal
        visible={offlineSheetOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setOfflineSheetOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHead}>
              <View style={{ flex: 1 }}>
                <Text style={styles.modalBadge}>ĐÃ LƯU TRONG MÁY · MỞ ĐƯỢC KHI MẤT MẠNG 4G</Text>
                <Text style={styles.modalTitle}>Phiếu Công Thức 1 Trang A4 — Toán {gradeCode} KNTT</Text>
              </View>
              <Pressable style={styles.closeBtn} onPress={() => setOfflineSheetOpen(false)}>
                <Text style={styles.closeBtnText}>Đóng</Text>
              </Pressable>
            </View>
            <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 10, paddingBottom: 12 }}>
              {cachedSheets.map((item, idx) => (
                <View key={idx} style={styles.a4Card}>
                  <Text style={styles.a4CardTitle}>{item.title}</Text>
                  <MathContent tex={item.formulaTex} autoHeight />
                  <Text style={styles.a4CardNote}>💡 {item.note}</Text>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Card>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 10,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    color: '#d97706',
    letterSpacing: 0.3,
  },
  streakNum: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0f172a',
    marginTop: 2,
  },
  offlineA4Btn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 11,
    backgroundColor: '#ecfdf5',
    borderWidth: 1,
    borderColor: '#6ee7b7',
  },
  offlineA4BtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#065f46',
  },
  remindBox: {
    backgroundColor: '#0f172a',
    borderRadius: 13,
    padding: 11,
    marginBottom: 10,
    gap: 5,
  },
  remindHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  remindLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: '#fde047',
  },
  remindToggle: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  remindToggleOn: {
    backgroundColor: '#059669',
  },
  remindToggleOff: {
    backgroundColor: '#334155',
  },
  remindToggleText: {
    fontSize: 11,
    fontWeight: '800',
  },
  remindToggleTextOn: {
    color: '#ffffff',
  },
  remindToggleTextOff: {
    color: '#cbd5e1',
  },
  remindBody: {
    fontSize: 12.5,
    color: '#e2e8f0',
    lineHeight: 18,
  },
  drillBox: {
    backgroundColor: '#f0fdf4',
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#bbf7d0',
    padding: 11,
    gap: 8,
  },
  drillHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  drillTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#064e3b',
  },
  drillStatus: {
    fontSize: 11.5,
    fontWeight: '800',
    color: ACCENT,
  },
  optGrid: {
    gap: 7,
  },
  optBtn: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#cbd5e1',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  optBtnRight: {
    backgroundColor: '#dcfce7',
    borderColor: '#16a34a',
  },
  optBtnWrong: {
    backgroundColor: '#fee2e2',
    borderColor: '#dc2626',
  },
  explainWrap: {
    backgroundColor: '#ffffff',
    borderRadius: 9,
    padding: 9,
    borderWidth: 1,
    borderColor: '#86efac',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    padding: 16,
    gap: 12,
  },
  modalHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  modalBadge: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#059669',
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0f172a',
    marginTop: 2,
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#f1f5f9',
  },
  closeBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#334155',
  },
  a4Card: {
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    padding: 11,
    gap: 6,
  },
  a4CardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0f172a',
  },
  a4CardNote: {
    fontSize: 12,
    color: '#047857',
    lineHeight: 17,
  },
});

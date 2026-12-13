import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { adaptiveGetMastery } from '../lib/api';
import { useAuth } from '../lib/auth';
import { QUERY_PRESETS, queryKeys } from '../lib/queryKeys';
import { ACCENT, CARD_BORDER, Card, errorMessage } from './ui';

function fmtScore(value: number): string {
  return value.toFixed(1).replace('.', ',');
}

function fmtPercent(value: number): string {
  return `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
}

// Panel dự báo điểm thích ứng ở Tổng quan học sinh:
// hiển thị dải điểm dự báo (BKT + quên lãng), chuyên đề ưu tiên
// và kế hoạch ôn theo tuần ứng với điểm mục tiêu.
export function AdaptiveForecast() {
  const { token, student } = useAuth();
  const [targetInput, setTargetInput] = useState('8');
  const [targetScore, setTargetScore] = useState<number>(8);

  const query = useQuery({
    queryKey: queryKeys.adaptiveMastery(student?.id, targetScore),
    queryFn: ({ signal }) =>
      adaptiveGetMastery({ sessionToken: token as string, targetScore }, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  if (!token) return null;

  const applyTarget = () => {
    const parsed = Number(targetInput.replace(',', '.').trim());
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 10) {
      setTargetScore(Math.round(parsed * 10) / 10);
    }
  };

  const prediction = query.data?.prediction ?? null;
  const masteryCount = query.data?.mastery.length ?? 0;

  return (
    <Card>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Dự báo điểm thích ứng</Text>
          <Text style={styles.sub}>Tính theo mức vững hiện tại và độ quên theo thời gian</Text>
        </View>
      </View>

      <View style={styles.targetRow}>
        <Text style={styles.targetLabel}>Mục tiêu (0–10):</Text>
        <TextInput
          value={targetInput}
          onChangeText={setTargetInput}
          keyboardType="decimal-pad"
          style={styles.targetInput}
          onSubmitEditing={applyTarget}
          maxLength={4}
          accessibilityLabel="Điểm mục tiêu"
        />
        <Pressable style={styles.applyBtn} onPress={applyTarget}>
          <Text style={styles.applyBtnText}>Cập nhật</Text>
        </Pressable>
      </View>

      {query.isPending ? (
        <ActivityIndicator color={ACCENT} style={styles.spinner} />
      ) : query.isError ? (
        <Text style={styles.error}>{errorMessage(query.error)}</Text>
      ) : !prediction || masteryCount === 0 ? (
        <Text style={styles.empty}>
          Chưa đủ dữ liệu luyện tập để dự báo. Em làm vài câu luyện hoặc đề thi để hệ thống theo dõi
          mức vững nhé.
        </Text>
      ) : (
        <View style={styles.body}>
          <View style={styles.scoreBox}>
            <View>
              <Text style={styles.scoreLabel}>Dự báo hiện tại</Text>
              <Text style={styles.scoreValue}>{fmtScore(prediction.expected)} / 10</Text>
            </View>
            <View style={styles.scoreRight}>
              <Text style={styles.rangeText}>
                Khoảng tin cậy: {fmtScore(prediction.low)} – {fmtScore(prediction.high)}
              </Text>
              <Text style={styles.metaText}>
                Độ phủ: {fmtPercent(prediction.coverage)} ({prediction.topicCount} chuyên đề)
              </Text>
            </View>
          </View>

          {prediction.priorities.length > 0 ? (
            <View style={styles.block}>
              <Text style={styles.blockTitle}>Chuyên đề nên ưu tiên</Text>
              {prediction.priorities.slice(0, 4).map((item) => (
                <View key={item.code} style={styles.priorityRow}>
                  <Text style={styles.priorityTitle} numberOfLines={2}>
                    {item.title || item.code}
                  </Text>
                  <Text style={styles.priorityMeta}>
                    Vững {fmtPercent(item.pEffective)} · +{fmtScore(item.potentialGain)}đ
                  </Text>
                </View>
              ))}
            </View>
          ) : null}

          {prediction.weeklyPlan ? (
            <View style={styles.planBox}>
              <Text style={styles.blockTitle}>
                Kế hoạch {prediction.weeklyPlan.weeks} tuần ({prediction.weeklyPlan.sessionsPerWeek}{' '}
                buổi/tuần)
              </Text>
              {prediction.weeklyPlan.note ? (
                <Text style={styles.planNote}>{prediction.weeklyPlan.note}</Text>
              ) : null}
              {prediction.weeklyPlan.focusByWeek.slice(0, 3).map((topics, idx) => (
                <Text key={idx} style={styles.weekLine}>
                  • Tuần {idx + 1}: {topics.join(', ')}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  headerText: { flex: 1, gap: 2 },
  title: { fontSize: 16, fontWeight: '800', color: '#1a1a1a' },
  sub: { fontSize: 12, color: '#5a665e' },
  targetRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  targetLabel: { fontSize: 13, color: '#333', fontWeight: '600' },
  targetInput: {
    width: 58,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    fontSize: 14,
    fontWeight: '700',
    color: '#1a1a1a',
    backgroundColor: '#f8faf8',
    textAlign: 'center',
  },
  applyBtn: {
    backgroundColor: ACCENT,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  applyBtnText: { color: '#fff', fontSize: 13, fontWeight: '700' },
  spinner: { marginVertical: 12 },
  error: { fontSize: 13, color: '#c0392b' },
  empty: { fontSize: 14, color: '#5a665e', lineHeight: 20 },
  body: { gap: 12 },
  scoreBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#eef6f2',
    borderRadius: 12,
    padding: 12,
    gap: 10,
  },
  scoreLabel: { fontSize: 12, color: '#355c4c', fontWeight: '600' },
  scoreValue: { fontSize: 22, fontWeight: '800', color: ACCENT },
  scoreRight: { flex: 1, alignItems: 'flex-end', gap: 2 },
  rangeText: { fontSize: 13, fontWeight: '700', color: '#1a1a1a' },
  metaText: { fontSize: 12, color: '#4d5c54' },
  block: { gap: 6 },
  blockTitle: { fontSize: 14, fontWeight: '700', color: '#1a1a1a' },
  priorityRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e4ebe6',
  },
  priorityTitle: { flex: 1, fontSize: 13, color: '#222' },
  priorityMeta: { fontSize: 12, fontWeight: '700', color: ACCENT },
  planBox: {
    backgroundColor: '#f7faf8',
    borderRadius: 10,
    padding: 10,
    gap: 4,
    borderWidth: 1,
    borderColor: '#e1ebe5',
  },
  planNote: { fontSize: 13, color: '#444' },
  weekLine: { fontSize: 13, color: '#2c3a32', lineHeight: 18 },
});

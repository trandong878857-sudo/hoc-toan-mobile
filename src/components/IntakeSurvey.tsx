import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  getStudentIntakeConfig,
  saveStudentIntake,
  type StudentGrade,
  type StudentProfile,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { Chip, Field, PrimaryButton, SectionTitle, errorMessage } from './ui';

const SCORE_LABELS = ['Thi HK1', 'Thi HK2 lớp trước', 'Kiểm tra gần nhất'];

function tierLabel(score: number | null): string | null {
  if (score === null) return null;
  if (score >= 8) return 'Giỏi';
  if (score >= 6.5) return 'Khá';
  if (score >= 5) return 'Trung bình';
  return 'Cần củng cố';
}

// Khảo sát năng lực đầu vào Step 2: điểm gần nhất + mảng mạnh/yếu theo
// lớp, lưu qua saveStudentIntake để server chèn p_init BKT (không ghi đè
// dữ liệu làm bài thật) và Gợi ý hôm nay nhắm đúng điểm yếu.
export function IntakeSurvey({
  grade,
  onDone,
  doneLabel = 'Hoàn tất & tạo lộ trình',
}: {
  grade: StudentGrade;
  onDone?: () => void;
  doneLabel?: string;
}) {
  const { token, student } = useAuth();
  const queryClient = useQueryClient();
  const config = useQuery({
    queryKey: ['studentIntakeConfig', student?.id, grade],
    queryFn: ({ signal }) => getStudentIntakeConfig(token as string, grade, signal),
    enabled: Boolean(token),
  });
  const profile: StudentProfile | undefined = config.data?.profile;
  const [scoreText, setScoreText] = useState('');
  const [scoreLabel, setScoreLabel] = useState('');
  const [strong, setStrong] = useState<string[]>([]);
  const [weak, setWeak] = useState<string[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!profile || hydrated) return;
    setHydrated(true);
    if (profile.recentMathScore !== null && profile.recentMathScore !== undefined) {
      setScoreText(String(profile.recentMathScore).replace('.', ','));
    }
    setScoreLabel(profile.recentMathScoreLabel ?? '');
    setStrong(profile.strongDomains ?? []);
    setWeak(profile.weakDomains ?? []);
  }, [profile, hydrated]);

  const parsedScore = (() => {
    const raw = scoreText.trim().replace(',', '.');
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value >= 0 && value <= 10 ? value : Number.NaN;
  })();
  const tier = typeof parsedScore === 'number' && !Number.isNaN(parsedScore)
    ? tierLabel(parsedScore)
    : null;

  const save = useMutation({
    mutationFn: () =>
      saveStudentIntake({
        sessionToken: token as string,
        grade,
        recentMathScore: parsedScore,
        recentMathScoreLabel: scoreLabel,
        strongDomains: strong,
        weakDomains: weak,
      }),
    retry: false,
    onSuccess: (data) => {
      setError(null);
      setMessage(
        `Đã lưu khảo sát · Học lực ${data.academicTierLabel}` +
          (data.intakeAiNote ? `\n${data.intakeAiNote}` : ''),
      );
      void queryClient.invalidateQueries({ queryKey: ['adaptiveMastery', student?.id] });
      void queryClient.invalidateQueries({ queryKey: ['studentIntakeConfig', student?.id] });
      void queryClient.invalidateQueries({ queryKey: ['examLibrary', student?.id] });
      onDone?.();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const toggle = (code: string, kind: 'strong' | 'weak') => {
    if (kind === 'strong') {
      setStrong((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
      setWeak((prev) => prev.filter((c) => c !== code));
    } else {
      setWeak((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
      setStrong((prev) => prev.filter((c) => c !== code));
    }
  };

  const onSave = () => {
    if (typeof parsedScore === 'number' && Number.isNaN(parsedScore)) {
      setError('Điểm Toán gần nhất từ 0 đến 10 nhé.');
      return;
    }
    setError(null);
    save.mutate();
  };

  const domains = config.data?.domains ?? [];
  return (
    <View style={styles.wrap}>
      <SectionTitle>Bước 2/2 · Khảo sát năng lực đầu vào</SectionTitle>
      <Text style={styles.intro}>
        Điểm và phần mạnh/yếu giúp app gợi ý đúng trình độ ngay từ đầu.
      </Text>
      <Field
        label="Điểm kiểm tra / thi Toán gần nhất (0–10, không bắt buộc)"
        placeholder="VD: 7,5"
        keyboardType="decimal-pad"
        value={scoreText}
        onChangeText={setScoreText}
        editable={!save.isPending}
      />
      <View style={styles.chips}>
        {SCORE_LABELS.map((label) => (
          <Chip
            key={label}
            label={label}
            active={scoreLabel === label}
            onPress={() => setScoreLabel(scoreLabel === label ? '' : label)}
          />
        ))}
      </View>
      {tier ? <Text style={styles.tier}>Học lực: {tier}</Text> : null}
      {config.isPending ? (
        <Text style={styles.intro}>Đang tải danh mục kiến thức lớp {grade}…</Text>
      ) : config.isError ? (
        <Text style={styles.error}>Chưa tải được danh mục khảo sát, em thử lại sau nhé.</Text>
      ) : (
        <>
          <SectionTitle>Phần em thấy tự tin / mạnh</SectionTitle>
          <View style={styles.chips}>
            {domains.map((domain) => (
              <Chip
                key={`s-${domain.code}`}
                label={domain.label}
                active={strong.includes(domain.code)}
                onPress={() => toggle(domain.code, 'strong')}
              />
            ))}
          </View>
          <SectionTitle>Phần em thấy còn yếu / hay sai</SectionTitle>
          <View style={styles.chips}>
            {domains.map((domain) => (
              <Chip
                key={`w-${domain.code}`}
                label={domain.label}
                active={weak.includes(domain.code)}
                onPress={() => toggle(domain.code, 'weak')}
              />
            ))}
          </View>
        </>
      )}
      {profile?.intakeAiNote ? <Text style={styles.note}>{profile.intakeAiNote}</Text> : null}
      {message ? <Text style={styles.note}>{message}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <PrimaryButton
        title={save.isPending ? 'Đang lưu…' : doneLabel}
        disabled={save.isPending || config.isPending}
        onPress={onSave}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10 },
  intro: { fontSize: 14, color: '#5a665e' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tier: { fontSize: 15, fontWeight: '700', color: '#0B6B4F' },
  note: { fontSize: 14, color: '#33413a', lineHeight: 20 },
  error: { fontSize: 14, color: '#c0392b' },
});

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import {
  getStudentIntakeConfig,
  saveStudentIntake,
  type ExamInterest,
  type StudentGrade,
  type StudentProfile,
  type StudentPurpose,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { EXAM_INTEREST_LABELS, PURPOSE_LABELS } from '../lib/formatters';
import { queryKeys } from '../lib/queryKeys';
import { Chip, Field, PrimaryButton, SectionTitle, errorMessage } from './ui';

const SCORE_LABELS = ['Thi HK1', 'Thi HK2 lớp trước', 'Kiểm tra gần nhất'];

type DomainLevel = 'weak' | 'average' | 'strong';

const DOMAIN_LEVEL_OPTIONS: readonly { key: DomainLevel; label: string }[] = [
  { key: 'weak', label: 'Yếu' },
  { key: 'average', label: 'Khá' },
  { key: 'strong', label: 'Giỏi' },
];

function tierLabel(score: number | null): string | null {
  if (score === null) return null;
  if (score >= 8) return 'Giỏi';
  if (score >= 6.5) return 'Khá';
  if (score >= 5) return 'Trung bình';
  return 'Cần củng cố';
}

// Khảo sát năng lực đầu vào Step 2: điểm gần nhất + mảng mạnh/yếu theo
// lớp + mục đích học tập (bắt buộc) + kỳ thi hướng tới (lớp 12), khớp
// Bước 2 trên web; lưu qua saveStudentIntake để server chèn p_init BKT
// (không ghi đè dữ liệu làm bài thật) và Gợi ý hôm nay nhắm đúng điểm yếu.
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
  const [purpose, setPurpose] = useState<StudentPurpose | null>(null);
  const [examInterests, setExamInterests] = useState<ExamInterest[]>([]);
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
    // Điền sẵn mục đích/kỳ thi đã chọn ở Bước 1 hoặc trong hồ sơ (nếu có)
    // để học sinh không phải chọn lại từ đầu, vẫn đổi được tại đây.
    setPurpose(
      profile.purpose && profile.purpose in PURPOSE_LABELS
        ? (profile.purpose as StudentPurpose)
        : null,
    );
    setExamInterests(
      (profile.examInterests ?? []).filter(
        (value): value is ExamInterest => value in EXAM_INTEREST_LABELS,
      ),
    );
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
        purpose: purpose ?? undefined,
        examInterests: grade === '12' ? examInterests : [],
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
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
      onDone?.();
    },
    onError: (err) => setError(errorMessage(err)),
  });

  const getDomainLevel = (code: string): DomainLevel => {
    if (weak.includes(code)) return 'weak';
    if (strong.includes(code)) return 'strong';
    return 'average';
  };

  const setDomainLevel = (code: string, level: DomainLevel) => {
    if (level === 'weak') {
      setWeak((prev) => (prev.includes(code) ? prev : [...prev, code]));
      setStrong((prev) => prev.filter((c) => c !== code));
    } else if (level === 'strong') {
      setStrong((prev) => (prev.includes(code) ? prev : [...prev, code]));
      setWeak((prev) => prev.filter((c) => c !== code));
    } else {
      setWeak((prev) => prev.filter((c) => c !== code));
      setStrong((prev) => prev.filter((c) => c !== code));
    }
  };

  const onSave = () => {
    if (typeof parsedScore === 'number' && Number.isNaN(parsedScore)) {
      setError('Điểm Toán gần nhất từ 0 đến 10 nhé.');
      return;
    }
    if (!purpose) {
      setError('Em chọn mục đích học tập trước nhé.');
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
        Điểm và đánh giá từng mảng kiến thức giúp app gợi ý đúng trình độ ngay từ đầu.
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
          <SectionTitle>Mức độ tự tin theo mảng kiến thức lớp {grade}</SectionTitle>
          <View style={styles.domainList}>
            {domains.map((domain) => {
              const level = getDomainLevel(domain.code);
              return (
                <View key={domain.code} style={styles.domainRow}>
                  <Text style={styles.domainLabel}>{domain.label}</Text>
                  <View style={styles.levelGroup}>
                    {DOMAIN_LEVEL_OPTIONS.map((option) => {
                      const active = level === option.key;
                      return (
                        <Pressable
                          key={option.key}
                          accessibilityRole="button"
                          accessibilityState={{ selected: active }}
                          disabled={save.isPending}
                          onPress={() => setDomainLevel(domain.code, option.key)}
                          style={[
                            styles.levelButton,
                            active && option.key === 'weak' && styles.levelWeakActive,
                            active && option.key === 'average' && styles.levelAverageActive,
                            active && option.key === 'strong' && styles.levelStrongActive,
                          ]}
                        >
                          <Text
                            style={[
                              styles.levelButtonText,
                              active && styles.levelButtonTextActive,
                            ]}
                          >
                            {option.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </View>
        </>
      )}
      <SectionTitle>
        Mục đích học tập <Text style={styles.requiredMark}>*</Text>
      </SectionTitle>
      <View style={styles.chips}>
        {(Object.keys(PURPOSE_LABELS) as StudentPurpose[]).map((value) => (
          <Chip
            key={value}
            label={PURPOSE_LABELS[value]}
            active={purpose === value}
            onPress={() => setPurpose(value)}
          />
        ))}
      </View>
      {grade === '12' ? (
        <>
          <SectionTitle>Kỳ thi em đang hướng tới</SectionTitle>
          <View style={styles.chips}>
            {(Object.keys(EXAM_INTEREST_LABELS) as ExamInterest[]).map((value) => (
              <Chip
                key={value}
                label={EXAM_INTEREST_LABELS[value]}
                active={examInterests.includes(value)}
                onPress={() =>
                  setExamInterests((prev) =>
                    prev.includes(value) ? prev.filter((item) => item !== value) : [...prev, value],
                  )
                }
              />
            ))}
          </View>
          <Text style={styles.intro}>
            Chọn một hoặc nhiều kỳ thi — thư viện sẽ ưu tiên đề của kỳ thi đó.
          </Text>
        </>
      ) : null}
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
  domainList: { gap: 8 },
  domainRow: {
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#dce4df',
    backgroundColor: '#f7faf8',
  },
  domainLabel: { fontSize: 14, fontWeight: '600', color: '#33413a' },
  levelGroup: { flexDirection: 'row', gap: 8 },
  levelButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#d5ddd8',
    backgroundColor: '#ffffff',
  },
  levelWeakActive: { backgroundColor: '#c0392b', borderColor: '#c0392b' },
  levelAverageActive: { backgroundColor: '#5a665e', borderColor: '#5a665e' },
  levelStrongActive: { backgroundColor: '#0B6B4F', borderColor: '#0B6B4F' },
  levelButtonText: { fontSize: 13, fontWeight: '600', color: '#33413a' },
  levelButtonTextActive: { color: '#ffffff' },
  tier: { fontSize: 15, fontWeight: '700', color: '#0B6B4F' },
  note: { fontSize: 14, color: '#33413a', lineHeight: 20 },
  error: { fontSize: 14, color: '#c0392b' },
  requiredMark: { color: '#c0392b' },
});

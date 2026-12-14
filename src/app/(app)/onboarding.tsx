import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { IntakeSurvey } from '../../components/IntakeSurvey';
import {
  Chip,
  Field,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../components/ui';
import {
  getStudentDashboardBySession,
  saveStudentProfile,
  type ExamInterest,
  type StudentDashboardResponse,
  type StudentGrade,
  type StudentProfile,
  type StudentPurpose,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { EXAM_INTEREST_LABELS, PURPOSE_LABELS } from '../../lib/formatters';
import { QUERY_PRESETS, queryKeys } from '../../lib/queryKeys';

const ONBOARDING_SKIPPED_KEY = 'ht-onboarding-skipped';

// Hồ sơ học tập lần đầu: khối, điểm Toán gần nhất, trường, mục đích học
// (lớp 12 thêm kỳ thi quan tâm) để app gợi ý bài đúng mức.
export default function OnboardingScreen() {
  const { token, student } = useAuth();
  const dashboard = useQuery({
    queryKey: queryKeys.dashboard(student?.id),
    queryFn: ({ signal }) => getStudentDashboardBySession(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.progress,
  });

  if (dashboard.isPending) {
    return (
      <Screen header keyboard>
        <LoadingState />
      </Screen>
    );
  }
  // Form con khởi tạo state từ hồ sơ server (điền sẵn nếu đã có một phần).
  return <OnboardingForm profile={dashboard.data?.profile ?? null} />;
}

function OnboardingForm({ profile }: { profile: StudentProfile | null }) {
  const { token, student } = useAuth();
  const queryClient = useQueryClient();

  const [grade, setGrade] = useState<StudentGrade | null>(
    profile?.grade === '10' || profile?.grade === '11' || profile?.grade === '12'
      ? profile.grade
      : null,
  );
  const [scoreText, setScoreText] = useState(
    profile?.latestMathScore !== null && profile?.latestMathScore !== undefined
      ? String(profile.latestMathScore).replace('.', ',')
      : '',
  );
  const [province, setProvince] = useState(profile?.province ?? '');
  const [schoolName, setSchoolName] = useState(profile?.schoolName ?? '');
  const [purpose, setPurpose] = useState<StudentPurpose | null>(
    profile?.purpose && profile.purpose in PURPOSE_LABELS
      ? (profile.purpose as StudentPurpose)
      : null,
  );
  const [examInterests, setExamInterests] = useState<ExamInterest[]>(
    (profile?.examInterests ?? []).filter(
      (value): value is ExamInterest => value in EXAM_INTEREST_LABELS,
    ),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [step, setStep] = useState<1 | 2>(1);

  const save = useMutation({
    mutationFn: (input: {
      grade: StudentGrade;
      latestMathScore: number | null;
      purpose: StudentPurpose;
    }) =>
      saveStudentProfile(token as string, {
        grade: input.grade,
        latestMathScore: input.latestMathScore,
        province: province.trim() || undefined,
        schoolName: schoolName.trim() || undefined,
        purpose: input.purpose,
        examInterests: input.grade === '12' ? examInterests : [],
      }),
    retry: false,
    onSuccess: async (data) => {
      // Cập nhật cache ngay để tab Tổng quan không chuyển hướng vòng lại đây.
      queryClient.setQueryData<StudentDashboardResponse>(
        queryKeys.dashboard(student?.id),
        (prev) => (prev ? { ...prev, profile: data.profile } : prev),
      );
      await AsyncStorage.removeItem(ONBOARDING_SKIPPED_KEY).catch(() => undefined);
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
      // Step 1 xong -> Step 2 khảo sát đầu vào (bỏ qua được).
      setStep(2);
    },
    onError: (err) => setFormError(errorMessage(err)),
  });

  const onSave = () => {
    if (!grade) {
      setFormError('Em chọn khối lớp trước nhé.');
      return;
    }
    if (!purpose) {
      setFormError('Em chọn mục đích học trước nhé.');
      return;
    }
    let latestMathScore: number | null = null;
    const rawScore = scoreText.trim().replace(',', '.');
    if (rawScore) {
      const parsed = Number(rawScore);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 10) {
        setFormError('Điểm Toán gần nhất từ 0 đến 10 nhé.');
        return;
      }
      latestMathScore = parsed;
    }
    setFormError(null);
    save.mutate({ grade, latestMathScore, purpose });
  };

  const onSkip = async () => {
    // Ghi cờ theo học sinh để tab Tổng quan không chuyển hướng lại mỗi lần mở.
    await AsyncStorage.setItem(ONBOARDING_SKIPPED_KEY, String(student?.id ?? '')).catch(
      () => undefined,
    );
    router.replace('/(app)/(tabs)');
  };

  if (step === 2 && grade) {
    return (
      <Screen header keyboard>
        <IntakeSurvey grade={grade} onDone={() => router.replace('/(app)/(tabs)')} />
        <Pressable
          accessibilityRole="button"
          onPress={() => router.replace('/(app)/(tabs)')}
          style={styles.skip}
        >
          <Text style={styles.skipText}>Bỏ qua, làm sau</Text>
        </Pressable>
        <View style={styles.bottomPad} />
      </Screen>
    );
  }

  return (
    <Screen header keyboard>
      <Text style={styles.intro}>Bước 1/2 · Cho thầy/cô biết thêm để gợi ý bài đúng mức của em.</Text>

      <SectionTitle>Em học lớp mấy?</SectionTitle>
      <View style={styles.chips}>
        {(['10', '11', '12'] as StudentGrade[]).map((value) => (
          <Chip
            key={value}
            label={`Lớp ${value}`}
            active={grade === value}
            onPress={() => setGrade(value)}
          />
        ))}
      </View>

      <Field
        label="Điểm Toán gần nhất (không bắt buộc)"
        placeholder="VD: 7,5"
        keyboardType="decimal-pad"
        value={scoreText}
        onChangeText={setScoreText}
        editable={!save.isPending}
      />
      <Field
        label="Tỉnh / thành phố"
        placeholder="VD: Tây Ninh"
        value={province}
        onChangeText={setProvince}
        editable={!save.isPending}
      />
      <Field
        label="Trường"
        placeholder="Tên trường của em"
        value={schoolName}
        onChangeText={setSchoolName}
        editable={!save.isPending}
      />

      <SectionTitle>Mục đích học</SectionTitle>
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
          <SectionTitle>Kỳ thi em quan tâm</SectionTitle>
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
        </>
      ) : null}

      {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
      <PrimaryButton
        title={save.isPending ? 'Đang lưu…' : 'Lưu hồ sơ'}
        disabled={save.isPending}
        onPress={onSave}
      />
      <Pressable
        accessibilityRole="button"
        disabled={save.isPending}
        onPress={() => void onSkip()}
        style={styles.skip}
      >
        <Text style={styles.skipText}>Để sau</Text>
      </Pressable>
      <View style={styles.bottomPad} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  intro: { fontSize: 15, color: '#33413a' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  errorText: { fontSize: 14, color: '#c0392b' },
  skip: { alignItems: 'center', paddingVertical: 10 },
  skipText: { fontSize: 15, fontWeight: '700', color: '#5a665e' },
  bottomPad: { height: 12 },
});

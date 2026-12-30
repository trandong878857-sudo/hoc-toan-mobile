import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BlueprintCaptureModal } from '../../components/BlueprintCaptureModal';
import {
  ACCENT,
  Card,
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
  listExamLibrary,
  listSchoolExamSchedules,
  saveStudentCommitmentProfile,
  type ExamInterest,
  type StudentDashboardResponse,
  type StudentGrade,
  type StudentProfile,
} from '../../lib/api';
import { normalizeVietnamese } from '../../lib/formatters';
import { useAuth } from '../../lib/auth';
import {
  computeTargetScoreLadder,
  estimateDefaultAnchor,
  fmtShortVnDate,
  fmtVnScore,
  isStartOfSchoolYear,
  lessonsForTrack,
  predictSchoolUpcomingExam,
  type ExamKindCode,
} from '../../lib/precisionCatalog';
import { QUERY_PRESETS, queryKeys } from '../../lib/queryKeys';

const GRADES: { value: StudentGrade; label: string }[] = [
  { value: '10', label: 'Lớp 10' },
  { value: '11', label: 'Lớp 11' },
  { value: '12', label: 'Lớp 12' },
];

const EXAM_KINDS: { value: ExamKindCode; label: string }[] = [
  { value: 'GK1', label: 'Giữa kỳ I' },
  { value: 'HK1', label: 'Học kỳ I' },
  { value: 'GK2', label: 'Giữa kỳ II' },
  { value: 'HK2', label: 'Học kỳ II' },
];

type PickerOption = { value: string; label: string };

function SelectModal({
  visible,
  title,
  options,
  selectedValue,
  onSelect,
  onClose,
}: {
  visible: boolean;
  title: string;
  options: PickerOption[];
  selectedValue: string;
  onSelect: (val: string) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState('');
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => o.label.toLowerCase().includes(q));
  }, [options, search]);

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View style={styles.modalRoot}>
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>{title}</Text>
          <Pressable onPress={onClose} hitSlop={10} style={styles.modalClose}>
            <Ionicons name="close" size={22} color="#141917" />
          </Pressable>
        </View>
        {options.length > 8 ? (
          <View style={styles.modalSearchWrap}>
            <TextInput
              style={styles.modalSearch}
              value={search}
              onChangeText={setSearch}
              placeholder="Tìm nhanh…"
              placeholderTextColor="#8B9691"
            />
          </View>
        ) : null}
        <ScrollView contentContainerStyle={styles.modalList} keyboardShouldPersistTaps="handled">
          {filtered.map((item) => {
            const active = item.value === selectedValue;
            return (
              <Pressable
                key={item.value}
                onPress={() => {
                  onSelect(item.value);
                  setSearch('');
                  onClose();
                }}
                style={[styles.modalRow, active && styles.modalRowActive]}
              >
                <Text style={[styles.modalRowText, active && styles.modalRowTextActive]}>
                  {item.label}
                </Text>
                {active ? <Ionicons name="checkmark-circle" size={20} color={ACCENT} /> : null}
              </Pressable>
            );
          })}
          {filtered.length === 0 ? (
            <Text style={styles.modalEmpty}>Không tìm thấy mục phù hợp.</Text>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}

// Cổng Cam kết đầu vào bắt buộc 1 lần (khi edit !== '1', KHÔNG có nút Bỏ qua).
export default function OnboardingScreen() {
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  const isEditMode = edit === '1';
  const { token, student, syncStudent } = useAuth();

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

  return (
    <CommitmentForm
      profile={dashboard.data?.profile ?? null}
      isEditMode={isEditMode}
    />
  );
}

function CommitmentForm({
  profile,
  isEditMode,
}: {
  profile: StudentProfile | null;
  isEditMode: boolean;
}) {
  const { token, student, syncStudent } = useAuth();
  const queryClient = useQueryClient();
  const allowLeaveRef = useRef(isEditMode);

  // Chặn vuốt/bấm Back thoát khỏi Cổng cam kết khi học sinh chưa hoàn thành lần đầu.
  usePreventRemove(!isEditMode && !allowLeaveRef.current, () => {});

  const libraryCatalog = useQuery({
    queryKey: queryKeys.examLibrary(student?.id),
    queryFn: ({ signal }) => listExamLibrary(token as string, signal),
    enabled: Boolean(token),
    ...QUERY_PRESETS.catalog,
  });

  const schoolSchedulesQuery = useQuery({
    queryKey: ['schoolExamSchedules'],
    queryFn: ({ signal }) => listSchoolExamSchedules(signal),
    staleTime: 120_000,
  });

  const rawGrade = profile?.grade || student?.grade || '';
  const initialGrade: StudentGrade =
    rawGrade === '10' || rawGrade === '11' || rawGrade === '12'
      ? rawGrade
      : '11';

  const initialRecent = profile?.recentMathScore ?? profile?.latestMathScore ?? null;
  const initialTarget =
    profile?.targetMathScore ??
    (initialRecent !== null ? Math.min(10, Math.round((initialRecent + 1) * 10) / 10) : 8);

  const [grade, setGrade] = useState<StudentGrade>(initialGrade);
  const [province, setProvince] = useState(profile?.province || student?.province || 'Tây Ninh');
  const [schoolName, setSchoolName] = useState(profile?.schoolName || student?.schoolName || '');
  const [recentScoreText, setRecentScoreText] = useState(
    initialRecent !== null ? String(initialRecent).replace('.', ',') : '',
  );
  const [targetScore, setTargetScore] = useState<number>(initialTarget);

  const startOfYear = useMemo(() => isStartOfSchoolYear(), []);
  const estimatedAnchor = useMemo(() => estimateDefaultAnchor(grade), [grade]);

  const [algCode, setAlgCode] = useState(profile?.currentAlgebraCode || estimatedAnchor.algebra);
  const [geoCode, setGeoCode] = useState(profile?.currentGeometryCode || estimatedAnchor.geometry);

  const basePredictedExam = useMemo(
    () => predictSchoolUpcomingExam(grade, schoolName),
    [grade, schoolName],
  );
  const predictedExam = useMemo(() => {
    const normSchool = normalizeVietnamese(schoolName);
    const list = schoolSchedulesQuery.data?.schedules ?? [];
    if (normSchool && list.length > 0) {
      const todayIso = new Date().toISOString().slice(0, 10);
      const matched = list
        .filter((sc) => {
          const scKey = normalizeVietnamese(sc.schoolName || sc.schoolKey);
          const schoolMatch =
            scKey && (normSchool.includes(scKey) || scKey.includes(normSchool));
          const gradeMatch = sc.grade === 'all' || sc.grade === grade;
          return schoolMatch && gradeMatch && sc.examDate >= todayIso;
        })
        .sort((a, b) => a.examDate.localeCompare(b.examDate))[0];
      if (matched) {
        return {
          examKind: matched.examKind,
          examDate: matched.examDate,
          label: `Lịch thi ${matched.examKind}`,
          schoolNote:
            matched.note?.trim() ||
            `Lịch thi ${matched.examKind} của ${matched.schoolName} (${fmtShortVnDate(matched.examDate)})`,
          hasVerifiedSchoolDate: true,
        };
      }
    }
    return basePredictedExam;
  }, [basePredictedExam, grade, schoolName, schoolSchedulesQuery.data?.schedules]);
  const [examKind, setExamKind] = useState<ExamKindCode>(
    (profile?.upcomingExamKind as ExamKindCode) || predictedExam.examKind,
  );
  const [examDate, setExamDate] = useState(profile?.upcomingExamDate || predictedExam.examDate);
  const [examInterests, setExamInterests] = useState<ExamInterest[]>(
    (profile?.examInterests ?? []).filter(
      (v): v is ExamInterest => v === 'tn' || v === 'vact' || v === 'dgnl',
    ),
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [blueprintOpen, setBlueprintOpen] = useState(false);

  // Picker modals
  const [pickerOpen, setPickerOpen] = useState<null | 'province' | 'school' | 'alg' | 'geo'>(null);

  const algLessons = useMemo(() => lessonsForTrack(grade, 'algebra'), [grade]);
  const geoLessons = useMemo(() => lessonsForTrack(grade, 'geometry'), [grade]);

  // Khi học sinh đổi khối -> đặt lại bài ước lượng thuộc đúng khối đó
  useEffect(() => {
    const validAlg = new Set(algLessons.map((l) => l.code));
    const validGeo = new Set(geoLessons.map((l) => l.code));
    if (!validAlg.has(algCode)) setAlgCode(estimatedAnchor.algebra);
    if (!validGeo.has(geoCode)) setGeoCode(estimatedAnchor.geometry);
  }, [grade, algLessons, geoLessons, algCode, geoCode, estimatedAnchor]);

  const provinceOptions = useMemo<PickerOption[]>(() => {
    const list = libraryCatalog.data?.allProvinces ?? ['Tây Ninh', 'TP. Hồ Chí Minh', 'Hà Nội'];
    return list.map((p) => ({ value: p, label: p }));
  }, [libraryCatalog.data?.allProvinces]);

  const schoolOptions = useMemo<PickerOption[]>(() => {
    const catalog = libraryCatalog.data?.catalogSchools ?? [];
    const normProv = province.trim().toLowerCase();
    const matched = catalog.filter((s) => !normProv || s.province.toLowerCase() === normProv);
    return matched.map((s) => ({ value: s.school, label: s.school }));
  }, [libraryCatalog.data?.catalogSchools, province]);

  const parsedRecentScore = useMemo(() => {
    const t = recentScoreText.trim().replace(',', '.');
    if (!t) return null;
    const n = Number(t);
    return Number.isFinite(n) && n >= 0 && n <= 10 ? Math.round(n * 10) / 10 : null;
  }, [recentScoreText]);

  const ladder = useMemo(
    () => computeTargetScoreLadder(parsedRecentScore ?? 6.0, targetScore),
    [parsedRecentScore, targetScore],
  );

  // Giữ targetScore luôn nằm trong [minTarget, maxTarget] mỗi khi học sinh đổi điểm gần nhất
  useEffect(() => {
    if (targetScore < ladder.minTarget || targetScore > ladder.maxTarget) {
      setTargetScore(ladder.recommendedTarget);
    }
  }, [ladder.minTarget, ladder.maxTarget, ladder.recommendedTarget, targetScore]);

  const saveMut = useMutation({
    mutationFn: () =>
      saveStudentCommitmentProfile({
        sessionToken: token ?? undefined,
        grade,
        province: province.trim(),
        schoolName: schoolName.trim(),
        recentMathScore: (parsedRecentScore ?? 6.5) as number,
        targetMathScore: ladder.activeTarget,
        currentAlgebraCode: startOfYear ? undefined : algCode,
        currentGeometryCode: startOfYear ? undefined : geoCode,
        upcomingExamKind: examKind,
        upcomingExamDate: /^\d{4}-\d{2}-\d{2}$/.test(examDate.trim()) ? examDate.trim() : undefined,
        examInterests: grade === '12' ? examInterests : [],
      }),
    retry: false,
    onSuccess: (res) => {
      allowLeaveRef.current = true;
      if (student) {
        syncStudent({
          ...student,
          grade: res.profile.grade || grade,
          province: res.profile.province || province.trim(),
          schoolName: res.profile.schoolName || schoolName.trim(),
        });
      }
      queryClient.setQueryData<StudentDashboardResponse>(
        queryKeys.dashboard(student?.id),
        (prev) =>
          prev
            ? {
                ...prev,
                profile: res.profile,
                student: {
                  ...prev.student,
                  province: res.profile.province,
                  schoolName: res.profile.schoolName,
                },
              }
            : prev,
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.studentTodayHub(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.studentReviewHub(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.examLibrary(student?.id) });
      if (isEditMode && router.canGoBack()) {
        router.back();
      } else {
        router.replace('/(app)/(tabs)');
      }
    },
    onError: (err) => setFormError(errorMessage(err)),
  });

  const handleSave = () => {
    setFormError(null);
    if (!province.trim() || province.trim().length < 2) {
      setFormError('Em hãy chọn hoặc nhập Tỉnh/Thành phố đang học.');
      return;
    }
    if (!schoolName.trim() || schoolName.trim().length < 2) {
      setFormError('Em hãy chọn hoặc nhập tên Trường đang học để hệ thống lọc đúng đề trường.');
      return;
    }
    // [V5.0] Không ép học sinh tự chấm điểm chủ quan — Bài Test Chẩn Đoán Đầu Khóa sẽ đo khách quan!
    saveMut.mutate();
  };

  const toggleInterest = (item: ExamInterest) => {
    setExamInterests((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : [...prev, item],
    );
  };

  const currentAlgLabel =
    algLessons.find((l) => l.code === algCode)?.label ?? `Bài ${algCode}`;
  const currentGeoLabel =
    geoLessons.find((l) => l.code === geoCode)?.label ?? `Bài ${geoCode}`;

  return (
    <Screen header keyboard>
      <View style={styles.heroBox}>
        <Text style={styles.heroTitle}>
          {isEditMode ? 'Cập nhật mục tiêu & mốc bài trên lớp' : 'Thiết lập lộ trình học 1 lần (30 giây)'}
        </Text>
        <Text style={styles.heroSubtitle}>
          Hệ thống khóa cứng 100% đúng khối lớp, bám đúng tốc độ trường em và lọc đề thật các năm
          của trường & tỉnh em.
        </Text>
      </View>

      {/* 1. Khối lớp, Tỉnh & Trường */}
      <SectionTitle>1. Khối lớp & Trường em đang học</SectionTitle>
      <Card>
        <Text style={styles.fieldLabel}>Khối lớp *</Text>
        <View style={styles.chipRow}>
          {GRADES.map((g) => (
            <Chip
              key={g.value}
              label={g.label}
              active={grade === g.value}
              onPress={() => {
                setGrade(g.value);
                setFormError(null);
              }}
            />
          ))}
        </View>

        <Text style={[styles.fieldLabel, { marginTop: 8 }]}>Tỉnh / Thành phố *</Text>
        <View style={styles.comboRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={province}
            onChangeText={setProvince}
            placeholder="Ví dụ: Tây Ninh"
            placeholderTextColor="#8B9691"
          />
          <Pressable style={styles.pickBtn} onPress={() => setPickerOpen('province')}>
            <Text style={styles.pickBtnText}>Chọn</Text>
          </Pressable>
        </View>

        <Text style={[styles.fieldLabel, { marginTop: 6 }]}>Trường THPT *</Text>
        <View style={styles.comboRow}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            value={schoolName}
            onChangeText={setSchoolName}
            placeholder="Ví dụ: THPT Nguyễn Trãi"
            placeholderTextColor="#8B9691"
          />
          {schoolOptions.length > 0 ? (
            <Pressable style={styles.pickBtn} onPress={() => setPickerOpen('school')}>
              <Text style={styles.pickBtnText}>Chọn</Text>
            </Pressable>
          ) : null}
        </View>

        {grade === '12' ? (
          <View style={{ marginTop: 6, gap: 6 }}>
            <Text style={styles.fieldLabel}>Kỳ thi quan tâm thêm (Lớp 12)</Text>
            <View style={styles.chipRow}>
              <Chip
                label="Tốt nghiệp THPT"
                active={examInterests.includes('tn')}
                onPress={() => toggleInterest('tn')}
              />
              <Chip
                label="ĐGNL V-ACT (ĐHQG)"
                active={examInterests.includes('vact')}
                onPress={() => toggleInterest('vact')}
              />
              <Chip
                label="ĐGNL H-SCA (ĐHSP)"
                active={examInterests.includes('hsca')}
                onPress={() => toggleInterest('hsca')}
              />
              <Chip
                label="Digital SAT"
                active={examInterests.includes('sat')}
                onPress={() => toggleInterest('sat')}
              />
            </View>
          </View>
        ) : null}

        <View style={{ marginTop: 10, padding: 10, borderRadius: 10, backgroundColor: '#ECFDF5', gap: 6 }}>
          <Text style={{ fontSize: 12.5, color: '#065F46', fontWeight: '700' }}>
            ⚡ Đã chọn xong Lớp &amp; Trường? Vào học ngay trong 10 giây — hệ thống sẽ đo năng lực khách quan bằng Bài Test Chẩn Đoán Đầu Khóa!
          </Text>
          <PrimaryButton
            title={saveMut.isPending ? 'Đang mở lộ trình…' : '🚀 Vào thẳng Phòng học ngay (10 giây)'}
            loading={saveMut.isPending}
            onPress={handleSave}
          />
        </View>
      </Card>

      {/* 2. Điểm gần nhất (duy nhất 1 ô) & Mục tiêu cam kết */}
      <SectionTitle>2. Mức điểm hiện tại & Mục tiêu cam kết</SectionTitle>
      <Card>
        <Field
          label="Điểm kiểm tra Toán gần nhất (0–10)"
          required
          placeholder="Ví dụ: 6,5"
          keyboardType="decimal-pad"
          value={recentScoreText}
          onChangeText={(v) => {
            setRecentScoreText(v);
            setFormError(null);
          }}
          editable={!saveMut.isPending}
        />

        <Text style={styles.fieldLabel}>
          Mục tiêu điểm cam kết ({fmtVnScore(ladder.minTarget)}–{fmtVnScore(ladder.maxTarget)}đ):{' '}
          <Text style={styles.targetHighlight}>{fmtVnScore(ladder.activeTarget)}đ</Text>
        </Text>
        <View style={styles.chipRow}>
          {ladder.presets.map((item) => (
            <Chip
              key={item.value}
              label={
                parsedRecentScore !== null
                  ? `${fmtVnScore(parsedRecentScore)} → ${fmtVnScore(item.value)}đ`
                  : `${fmtVnScore(item.value)}đ`
              }
              active={Math.abs(ladder.activeTarget - item.value) < 0.05}
              onPress={() => setTargetScore(item.value)}
            />
          ))}
        </View>
        {parsedRecentScore !== null ? (
          <View style={styles.ladderBox}>
            <Text style={styles.ladderText}>
              <Text style={styles.ladderBold}>Lộ trình liên tiếp: </Text>
              {ladder.stages
                .map((st) => `Chặng ${st.stage}: ${fmtVnScore(st.from)} → ${fmtVnScore(st.to)}đ`)
                .join('  ➔  ')}{' '}
              (đạt mỗi chặng hệ thống tự nâng tiếp!)
            </Text>
          </View>
        ) : null}
      </Card>

      {/* 3. Tiến độ trên lớp (chỉ hỏi từ 15/09 trở đi) */}
      <SectionTitle>3. Bài đang học trên lớp</SectionTitle>
      <Card>
        {startOfYear ? (
          <Text style={styles.infoText}>
            Đầu năm học mới — hệ thống tự gắn mốc bắt đầu từ Bài 1 Đại số & Hình học lớp {grade} để
            em đi trước lớp +1 tuần ngay lập tức.
          </Text>
        ) : (
          <>
            <Text style={styles.infoText}>
              Hệ thống đã chọn sẵn bài ước lượng tuần này. Chạm để đổi nếu trường em dạy nhanh hoặc
              chậm hơn:
            </Text>

            <Text style={styles.fieldLabel}>Đại số / Giải tích đang học</Text>
            <Pressable style={styles.selectBox} onPress={() => setPickerOpen('alg')}>
              <Text style={styles.selectBoxText} numberOfLines={2}>
                {currentAlgLabel}
              </Text>
              <Ionicons name="chevron-down" size={18} color="#5B6661" />
            </Pressable>

            <Text style={[styles.fieldLabel, { marginTop: 4 }]}>Hình học đang học</Text>
            <Pressable style={styles.selectBox} onPress={() => setPickerOpen('geo')}>
              <Text style={styles.selectBoxText} numberOfLines={2}>
                {currentGeoLabel}
              </Text>
              <Ionicons name="chevron-down" size={18} color="#5B6661" />
            </Pressable>
          </>
        )}
      </Card>

      {/* 4. Lịch thi sắp tới */}
      <SectionTitle>4. Lịch thi sắp tới của trường</SectionTitle>
      <Card>
        <View style={styles.chipRow}>
          {EXAM_KINDS.map((k) => (
            <Chip
              key={k.value}
              label={k.label}
              active={examKind === k.value}
              onPress={() => setExamKind(k.value)}
            />
          ))}
        </View>

        <View style={styles.examHintBox}>
          <Text style={styles.examHintTitle}>
            {predictedExam.hasVerifiedSchoolDate ? '✅ Đã có lịch xác thực của trường' : '📅 Dự đoán sớm 1 tuần an toàn'}
          </Text>
          <Text style={styles.examHintSub}>{predictedExam.schoolNote}</Text>
          <View style={styles.quickActionRow}>
            <Pressable
              style={styles.quickPill}
              onPress={() => {
                setExamKind(predictedExam.examKind);
                setExamDate(predictedExam.examDate);
              }}
            >
              <Text style={styles.quickPillText}>
                {predictedExam.hasVerifiedSchoolDate
                  ? `Áp dụng ${fmtShortVnDate(predictedExam.examDate)}`
                  : 'Trường chưa báo — Tự dự đoán sớm 1 tuần'}
              </Text>
            </Pressable>
            <Pressable style={styles.quickPillOutline} onPress={() => setBlueprintOpen(true)}>
              <Text style={styles.quickPillOutlineText}>📸 Gửi cấu trúc bài thi {examKind}</Text>
            </Pressable>
          </View>
        </View>

        <Field
          label="Ngày thi dự kiến (YYYY-MM-DD)"
          placeholder="Ví dụ: 2026-12-28"
          value={examDate}
          onChangeText={setExamDate}
          autoCapitalize="none"
          autoCorrect={false}
        />
      </Card>

      {formError ? <Text style={styles.error}>{formError}</Text> : null}

      <PrimaryButton
        title={saveMut.isPending ? 'Đang lưu lộ trình…' : '🚀 Cam kết & Vào lộ trình hôm nay'}
        loading={saveMut.isPending}
        disabled={saveMut.isPending}
        onPress={handleSave}
      />

      {isEditMode ? (
        <Pressable
          onPress={() => router.back()}
          disabled={saveMut.isPending}
          style={styles.cancelBtn}
        >
          <Text style={styles.cancelText}>Đóng</Text>
        </Pressable>
      ) : null}

      {/* Select Modals */}
      <SelectModal
        visible={pickerOpen === 'province'}
        title="Chọn Tỉnh / Thành phố"
        options={provinceOptions}
        selectedValue={province}
        onSelect={(val) => setProvince(val)}
        onClose={() => setPickerOpen(null)}
      />
      <SelectModal
        visible={pickerOpen === 'school'}
        title={`Chọn Trường (${province || 'Toàn quốc'})`}
        options={schoolOptions}
        selectedValue={schoolName}
        onSelect={(val) => setSchoolName(val)}
        onClose={() => setPickerOpen(null)}
      />
      <SelectModal
        visible={pickerOpen === 'alg'}
        title={`Bài Đại số / Giải tích Lớp ${grade}`}
        options={algLessons.map((l) => ({ value: l.code, label: l.label }))}
        selectedValue={algCode}
        onSelect={(val) => setAlgCode(val)}
        onClose={() => setPickerOpen(null)}
      />
      <SelectModal
        visible={pickerOpen === 'geo'}
        title={`Bài Hình học Lớp ${grade}`}
        options={geoLessons.map((l) => ({ value: l.code, label: l.label }))}
        selectedValue={geoCode}
        onSelect={(val) => setGeoCode(val)}
        onClose={() => setPickerOpen(null)}
      />

      <BlueprintCaptureModal
        visible={blueprintOpen}
        onClose={() => setBlueprintOpen(false)}
        defaultExamKind={examKind}
        defaultExamDate={examDate}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  heroBox: {
    backgroundColor: '#E8F3EE',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#C5DDD1',
    gap: 4,
  },
  heroTitle: { fontSize: 18, fontWeight: '800', color: '#141917' },
  heroSubtitle: { fontSize: 13, color: '#394740', lineHeight: 19 },
  fieldLabel: { fontSize: 13, fontWeight: '700', color: '#141917' },
  targetHighlight: { color: ACCENT, fontWeight: '800' },
  ladderBox: {
    backgroundColor: '#EDF6F1',
    borderWidth: 1,
    borderColor: '#C5DDD1',
    borderRadius: 10,
    padding: 9,
  },
  ladderText: { fontSize: 12.5, color: '#2B3A33', lineHeight: 18 },
  ladderBold: { fontWeight: '800', color: ACCENT },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  comboRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D6DFDA',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#141917',
  },
  pickBtn: {
    backgroundColor: '#EDF4F0',
    borderWidth: 1,
    borderColor: '#C4D9CE',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  pickBtnText: { fontSize: 13, fontWeight: '700', color: ACCENT },
  infoText: { fontSize: 13, color: '#4B5550', lineHeight: 19 },
  selectBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#F8FAF9',
    borderWidth: 1,
    borderColor: '#D6DFDA',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  selectBoxText: { flex: 1, fontSize: 14, color: '#141917', fontWeight: '600' },
  examHintBox: {
    backgroundColor: '#F7FAF8',
    borderWidth: 1,
    borderColor: '#DCE8E2',
    borderRadius: 10,
    padding: 10,
    gap: 6,
  },
  examHintTitle: { fontSize: 13, fontWeight: '700', color: '#141917' },
  examHintSub: { fontSize: 12, color: '#4B5550', lineHeight: 18 },
  quickActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  quickPill: {
    backgroundColor: '#E3EFE9',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  quickPillText: { fontSize: 12, fontWeight: '700', color: ACCENT },
  quickPillOutline: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: ACCENT,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  quickPillOutlineText: { fontSize: 12, fontWeight: '700', color: ACCENT },
  error: { color: '#B42318', fontSize: 13, fontWeight: '600' },
  cancelBtn: { alignItems: 'center', paddingVertical: 12 },
  cancelText: { fontSize: 14, fontWeight: '600', color: '#5B6661' },
  modalRoot: { flex: 1, backgroundColor: '#F4F5F3' },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 18 : 16,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E1E6E3',
  },
  modalTitle: { fontSize: 16, fontWeight: '700', color: '#141917' },
  modalClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F3',
  },
  modalSearchWrap: { padding: 12, backgroundColor: '#FFFFFF' },
  modalSearch: {
    backgroundColor: '#F4F5F3',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: '#141917',
  },
  modalList: { padding: 12, gap: 6, paddingBottom: 32 },
  modalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E1E6E3',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  modalRowActive: { borderColor: ACCENT, backgroundColor: '#EDF6F1' },
  modalRowText: { flex: 1, fontSize: 14, color: '#141917' },
  modalRowTextActive: { color: ACCENT, fontWeight: '700' },
  modalEmpty: { textAlign: 'center', color: '#5B6661', paddingVertical: 24 },
});

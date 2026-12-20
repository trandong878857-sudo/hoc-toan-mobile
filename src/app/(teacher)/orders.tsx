import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import {
  ACCENT,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Field,
  LoadingState,
  PrimaryButton,
  Screen,
  SectionTitle,
  errorMessage,
} from '../../components/ui';
import {
  adminGrantStudentPlusDays,
  adminMarkShuffleOrderPaid,
  adminMarkStudentPlusOrderPaid,
  getShuffleAdminOverview,
  getStudentPlusAdminOverview,
  listOrders,
  markOrderPaid,
  saveShuffleAdminSettings,
  updateStudentPlusSettings,
  type ShuffleCreditPackage,
  type StudentPlusPackage,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';

type DraftPkg = {
  id: string;
  label: string;
  creditsText: string;
  amountText: string;
};

type DraftPlusPkg = {
  id: string;
  label: string;
  daysText: string;
  amountText: string;
  badge: string;
  enabled: boolean;
};

const FALLBACK_PKGS: ShuffleCreditPackage[] = [
  { id: 'pack10', label: 'Gói Cơ bản (10 lượt)', credits: 10, amountVnd: 10000 },
  { id: 'pack30', label: 'Gói Phổ biến (30 lượt)', credits: 30, amountVnd: 25000 },
  { id: 'pack80', label: 'Gói Tiết kiệm (80 lượt)', credits: 80, amountVnd: 50000 },
];

const DEFAULT_PLUS_PKGS: StudentPlusPackage[] = [
  { id: 'plus14', label: 'Vé Nước Rút Mùa Thi', days: 14, amountVnd: 39000, badge: 'Phổ biến mùa thi', enabled: true },
  { id: 'plus150', label: 'Gói Học Kỳ Plus', days: 150, amountVnd: 119000, badge: 'Tiết kiệm', enabled: true },
  { id: 'plus300', label: 'Gói Trọn Năm + TN THPT & V-ACT', days: 300, amountVnd: 199000, badge: 'Trọn gói 12', enabled: true },
];

function toDraftPlusPkgs(pkgs: StudentPlusPackage[]): DraftPlusPkg[] {
  return pkgs.map((p) => ({
    id: p.id,
    label: p.label,
    daysText: String(p.days),
    amountText: String(p.amountVnd),
    badge: p.badge ?? '',
    enabled: p.enabled !== false,
  }));
}

export default function TeacherOrdersScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const isOwner = teacherAuth?.kind === 'owner';
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';
  const [tab, setTab] = useState<'plus' | 'shuffle' | 'courses' | 'sepay'>(
    isOwner ? 'plus' : 'courses',
  );

  // ---- Trạng thái cấu hình Học sinh Plus (Admin Owner) ----
  const [plusBillingEnabled, setPlusBillingEnabled] = useState(true);
  const [plusAutoFreeEnrolled, setPlusAutoFreeEnrolled] = useState(true);
  const [plusLockFormulas, setPlusLockFormulas] = useState(true);
  const [plusLockCasio, setPlusLockCasio] = useState(true);
  const [freeCasioUnlocksText, setFreeCasioUnlocksText] = useState('1');
  const [freeExamsText, setFreeExamsText] = useState('1');
  const [freeExplText, setFreeExplText] = useState('3');
  const [freeAiText, setFreeAiText] = useState('3');
  const [plusAiText, setPlusAiText] = useState('40');
  const [plusEssayAiText, setPlusEssayAiText] = useState('10');
  const [stepTutorEnabled, setStepTutorEnabled] = useState(true);
  const [stepTutorMinLevelText, setStepTutorMinLevelText] = useState('3');
  const [freeDeepQuestionsText, setFreeDeepQuestionsText] = useState('1');
  const [plusDeepQuestionsText, setPlusDeepQuestionsText] = useState('25');
  const [maxTurnsPerDeepText, setMaxTurnsPerDeepText] = useState('8');
  const [freeQuickAskText, setFreeQuickAskText] = useState('3');
  const [plusQuickAskText, setPlusQuickAskText] = useState('30');
  const [draftPlusPkgs, setDraftPlusPkgs] = useState<DraftPlusPkg[]>(() =>
    toDraftPlusPkgs(DEFAULT_PLUS_PKGS),
  );
  const [grantEmail, setGrantEmail] = useState('');
  const [grantDaysText, setGrantDaysText] = useState('14');

  // ---- Trạng thái cấu hình Thu phí & Gói lượt Trộn đề (Admin Owner) ----
  const [billingEnabled, setBillingEnabled] = useState(true);
  const [sepayAutoEnabled, setSepayAutoEnabled] = useState(true);
  const [freeCreditsText, setFreeCreditsText] = useState('3');
  const [draftPackages, setDraftPackages] = useState<DraftPkg[]>(
    FALLBACK_PKGS.map((p) => ({
      id: p.id,
      label: p.label,
      creditsText: String(p.credits),
      amountText: String(p.amountVnd),
    })),
  );
  const [showPgEditor, setShowPgEditor] = useState(false);
  const [pgEnv, setPgEnv] = useState<'sandbox' | 'production'>('production');
  const [pgMerchantId, setPgMerchantId] = useState('');
  const [pgSecretKey, setPgSecretKey] = useState('');

  const plusAdmin = useQuery({
    queryKey: ['studentPlusAdminOverview', scope],
    queryFn: ({ signal }) => getStudentPlusAdminOverview(creds, signal),
    enabled: isOwner,
    staleTime: 15_000,
  });

  const courseOrders = useQuery({
    queryKey: ['teacherOrders', scope],
    queryFn: ({ signal }) => listOrders(creds, signal),
    enabled: Boolean(teacherAuth),
    staleTime: 15_000,
  });

  const shuffleAdmin = useQuery({
    queryKey: ['shuffleAdminOverview', scope],
    queryFn: ({ signal }) => getShuffleAdminOverview(creds, signal),
    enabled: isOwner,
    staleTime: 15_000,
  });

  useEffect(() => {
    const s = plusAdmin.data?.settings;
    if (!s) return;
    setPlusBillingEnabled(Boolean(s.billingEnabled));
    setPlusAutoFreeEnrolled(Boolean(s.autoFreeForEnrolled));
    setPlusLockFormulas(Boolean(s.lockAdvancedFormulas));
    setPlusLockCasio(s.lockAdvancedCasio ?? true);
    setFreeCasioUnlocksText(String(s.freeCasioPlusUnlocksPerDay ?? 1));
    setFreeExamsText(String(s.freeExamsPerDay ?? 1));
    setFreeExplText(String(s.freeExplanationsPerDay ?? 3));
    setFreeAiText(String(s.freeAiTurnsPerDay ?? 3));
    setPlusAiText(String(s.plusAiTurnsPerDay ?? 40));
    setPlusEssayAiText(String(s.plusEssayAiGradesPerDay ?? 10));
    setStepTutorEnabled(s.stepTutorEnabled ?? true);
    setStepTutorMinLevelText(String(s.stepTutorMinLevel ?? 3));
    setFreeDeepQuestionsText(String(s.freeDeepQuestionsPerDay ?? 1));
    setPlusDeepQuestionsText(String(s.plusDeepQuestionsPerDay ?? 25));
    setMaxTurnsPerDeepText(String(s.maxTurnsPerDeepQuestion ?? 8));
    setFreeQuickAskText(String(s.freeQuickAskDailyLimit ?? 3));
    setPlusQuickAskText(String(s.plusQuickAskDailyLimit ?? 30));
    setDraftPlusPkgs(toDraftPlusPkgs(s.packages?.length ? s.packages : DEFAULT_PLUS_PKGS));
  }, [plusAdmin.data]);

  useEffect(() => {
    const s = shuffleAdmin.data?.settings;
    if (s) {
      setBillingEnabled(Boolean(s.billingEnabled));
      setSepayAutoEnabled(Boolean(s.sepayAutoEnabled));
      setFreeCreditsText(String(s.freeCreditsOnSignup ?? 3));
      const pkgs = s.packages?.length ? s.packages : FALLBACK_PKGS;
      setDraftPackages(
        pkgs.map((p) => ({
          id: p.id,
          label: p.label,
          creditsText: String(p.credits),
          amountText: String(p.amountVnd),
        })),
      );
    }
    const pg = shuffleAdmin.data?.sepayPg;
    if (pg) {
      setPgEnv(pg.env === 'sandbox' ? 'sandbox' : 'production');
      setPgMerchantId(pg.merchantId ?? '');
    }
  }, [shuffleAdmin.data]);

  // ---- Mutations: Học sinh Plus ----
  const savePlusSettings = useMutation({
    mutationFn: (overridePkgs?: StudentPlusPackage[]) => {
      const packages: StudentPlusPackage[] =
        overridePkgs ??
        draftPlusPkgs.map((p, idx) => ({
          id: p.id || `plus${idx + 1}`,
          label: p.label.trim() || `Gói Plus ${idx + 1}`,
          days: Math.max(1, Math.min(3650, Math.floor(Number(p.daysText) || 14))),
          amountVnd: Math.max(1000, Math.floor(Number(p.amountText) || 39000)),
          badge: p.badge.trim(),
          enabled: p.enabled,
        }));
      return updateStudentPlusSettings(creds, {
        billingEnabled: plusBillingEnabled,
        autoFreeForEnrolled: plusAutoFreeEnrolled,
        lockAdvancedFormulas: plusLockFormulas,
        lockAdvancedCasio: plusLockCasio,
        freeCasioPlusUnlocksPerDay: Math.max(0, Math.min(20, Math.floor(Number(freeCasioUnlocksText) || 0))),
        freeExamsPerDay: Math.max(0, Math.min(100, Math.floor(Number(freeExamsText) || 0))),
        freeExplanationsPerDay: Math.max(0, Math.min(200, Math.floor(Number(freeExplText) || 0))),
        freeAiTurnsPerDay: Math.max(0, Math.min(100, Math.floor(Number(freeAiText) || 0))),
        plusAiTurnsPerDay: Math.max(1, Math.min(500, Math.floor(Number(plusAiText) || 40))),
        plusEssayAiGradesPerDay: Math.max(1, Math.min(200, Math.floor(Number(plusEssayAiText) || 10))),
        stepTutorEnabled,
        stepTutorMinLevel: Math.max(1, Math.min(4, Math.floor(Number(stepTutorMinLevelText) || 3))),
        freeDeepQuestionsPerDay: Math.max(0, Math.min(50, Math.floor(Number(freeDeepQuestionsText) || 0))),
        plusDeepQuestionsPerDay: Math.max(1, Math.min(200, Math.floor(Number(plusDeepQuestionsText) || 25))),
        maxTurnsPerDeepQuestion: Math.max(2, Math.min(20, Math.floor(Number(maxTurnsPerDeepText) || 8))),
        freeQuickAskDailyLimit: Math.max(0, Math.min(100, Math.floor(Number(freeQuickAskText) || 0))),
        plusQuickAskDailyLimit: Math.max(1, Math.min(300, Math.floor(Number(plusQuickAskText) || 30))),
        packages,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['studentPlusAdminOverview'] });
      Alert.alert('Đã lưu Học sinh Plus', 'Giá gói và hạn mức đã áp dụng ngay lập tức.');
    },
    onError: (err) => Alert.alert('Lưu thất bại', errorMessage(err)),
  });

  const grantPlusDays = useMutation({
    mutationFn: () =>
      adminGrantStudentPlusDays(creds, {
        email: grantEmail.trim(),
        deltaDays: Math.round(Number(grantDaysText) || 0),
      }),
    onSuccess: async (res) => {
      setGrantEmail('');
      await queryClient.invalidateQueries({ queryKey: ['studentPlusAdminOverview'] });
      Alert.alert(
        'Đã cập nhật ngày Plus',
        `${res.studentName} (${res.studentEmail}) — hạn mới: ${res.expiresAt > Date.now() ? new Date(res.expiresAt).toLocaleDateString('vi-VN') : 'Đã hết hạn'}.`,
      );
    },
    onError: (err) => Alert.alert('Không cập nhật được ngày Plus', errorMessage(err)),
  });

  const markPlusPaid = useMutation({
    mutationFn: (orderCode: string) => adminMarkStudentPlusOrderPaid(creds, orderCode),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['studentPlusAdminOverview'] });
      Alert.alert('Đã duyệt đơn Plus', `Đã cộng +${res.daysAdded} ngày Plus cho học sinh.`);
    },
    onError: (err) => Alert.alert('Không duyệt được đơn', errorMessage(err)),
  });

  // ---- Mutations: Khóa học & Trộn đề ----
  const markCoursePaid = useMutation({
    mutationFn: (id: number) => markOrderPaid(creds, id),
    onSuccess: async (res) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['teacherOrders'] }),
        queryClient.invalidateQueries({ queryKey: ['teacherWorkspace'] }),
      ]);
      Alert.alert(
        'Đã xác nhận thanh toán khóa học',
        res.activationCode ? `Mã kích hoạt của học sinh: ${res.activationCode}` : 'Đơn đã chuyển sang Đã thanh toán.',
      );
    },
    onError: (err) => Alert.alert('Chưa xác nhận được', errorMessage(err)),
  });

  const markShufflePaid = useMutation({
    mutationFn: (orderCode: string) => adminMarkShuffleOrderPaid(creds, orderCode),
    onSuccess: async (res) => {
      await queryClient.invalidateQueries({ queryKey: ['shuffleAdminOverview'] });
      Alert.alert('Đã xác nhận nạp lượt', `Đã cộng +${res.creditsAdded} lượt trộn đề cho giáo viên.`);
    },
    onError: (err) => Alert.alert('Không duyệt được đơn', errorMessage(err)),
  });

  const saveSettings = useMutation({
    mutationFn: () => {
      const freeCreditsOnSignup = Math.max(0, Math.min(500, Math.floor(Number(freeCreditsText) || 0)));
      const packages: ShuffleCreditPackage[] = draftPackages.map((p, idx) => ({
        id: p.id || `pack${idx + 1}`,
        label: p.label.trim() || `Gói ${idx + 1}`,
        credits: Math.max(1, Math.floor(Number(p.creditsText) || 10)),
        amountVnd: Math.max(1000, Math.floor(Number(p.amountText) || 10000)),
      }));
      const payload: Record<string, unknown> = {
        billingEnabled,
        sepayAutoEnabled,
        freeCreditsOnSignup,
        packages,
      };
      if (showPgEditor) {
        payload.sepayPg = {
          env: pgEnv,
          merchantId: pgMerchantId.trim(),
          ...(pgSecretKey.trim() ? { secretKey: pgSecretKey.trim() } : {}),
        };
      }
      return saveShuffleAdminSettings(creds, payload);
    },
    onSuccess: async () => {
      setPgSecretKey('');
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['shuffleAdminOverview'] }),
        queryClient.invalidateQueries({ queryKey: ['shuffleStatus'] }),
      ]);
      Alert.alert('Đã lưu cấu hình thu phí', 'Giá gói nạp và thiết lập lượt tải đã được cập nhật ngay.');
    },
    onError: (err) => Alert.alert('Lưu cấu hình thất bại', errorMessage(err)),
  });

  const updateDraftPkg = (index: number, patch: Partial<DraftPkg>) => {
    setDraftPackages((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  const updateDraftPlusPkg = (index: number, patch: Partial<DraftPlusPkg>) => {
    setDraftPlusPkgs((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  };

  if (!teacherAuth) {
    return (
      <Screen header>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  const sortedCourseOrders = [...(courseOrders.data?.orders ?? [])].sort(
    (a, b) => Number(a.status === 'paid') - Number(b.status === 'paid'),
  );
  const pendingCourses = sortedCourseOrders.filter((o) => o.status === 'pending').length;
  const sepayPg = shuffleAdmin.data?.sepayPg;
  const plusOrders = plusAdmin.data?.orders ?? [];

  return (
    <Screen
      header
      keyboard
      refreshing={courseOrders.isRefetching || shuffleAdmin.isRefetching || plusAdmin.isRefetching}
      onRefresh={() => {
        void courseOrders.refetch();
        if (isOwner) {
          void shuffleAdmin.refetch();
          void plusAdmin.refetch();
        }
      }}
    >
      {isOwner ? (
        <View style={styles.tabs}>
          <Chip
            label={`Học sinh Plus (${plusOrders.length})`}
            active={tab === 'plus'}
            onPress={() => setTab('plus')}
          />
          <Chip
            label={`Trộn đề (${shuffleAdmin.data?.orders.length ?? 0})`}
            active={tab === 'shuffle'}
            onPress={() => setTab('shuffle')}
          />
          <Chip
            label={`Khóa học (${sortedCourseOrders.length})`}
            active={tab === 'courses'}
            onPress={() => setTab('courses')}
          />
          <Chip
            label={`SePay (${shuffleAdmin.data?.sepayLogs?.length ?? 0})`}
            active={tab === 'sepay'}
            onPress={() => setTab('sepay')}
          />
        </View>
      ) : null}

      {/* ===== TAB 1: HỌC SINH PLUS (OWNER) ===== */}
      {isOwner && tab === 'plus' ? (
        <>
          <SectionTitle>✨ Cấu hình Gói Học sinh Plus</SectionTitle>
          {plusAdmin.isPending && !plusAdmin.data ? (
            <LoadingState />
          ) : plusAdmin.isError && !plusAdmin.data ? (
            <ErrorState message={errorMessage(plusAdmin.error)} onRetry={() => void plusAdmin.refetch()} />
          ) : (
            <Card>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Bật thu phí Học sinh Plus</Text>
                  <Text style={styles.meta}>Tắt để mở miễn phí toàn bộ cho học sinh</Text>
                </View>
                <Switch
                  value={plusBillingEnabled}
                  onValueChange={setPlusBillingEnabled}
                  trackColor={{ true: ACCENT }}
                />
              </View>

              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Miễn phí cho học sinh lớp của Admin</Text>
                  <Text style={styles.meta}>HS đã duyệt vào lớp Admin tự động có Plus</Text>
                </View>
                <Switch
                  value={plusAutoFreeEnrolled}
                  onValueChange={setPlusAutoFreeEnrolled}
                  trackColor={{ true: ACCENT }}
                />
              </View>

              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Khóa công thức Giải nhanh &amp; Tham số m</Text>
                  <Text style={styles.meta}>Tầng chuẩn SGK luôn miễn phí</Text>
                </View>
                <Switch
                  value={plusLockFormulas}
                  onValueChange={setPlusLockFormulas}
                  trackColor={{ true: ACCENT }}
                />
              </View>

              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Khóa chuyên đề Casio Thực chiến (tầng Plus)</Text>
                  <Text style={styles.meta}>Tầng Mặt tiền &amp; Thành viên Free luôn miễn phí</Text>
                </View>
                <Switch
                  value={plusLockCasio}
                  onValueChange={setPlusLockCasio}
                  trackColor={{ true: ACCENT }}
                />
              </View>

              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Bật Trợ giảng bài khó &amp; Video</Text>
                  <Text style={styles.meta}>Học sinh hỏi sâu bước chưa hiểu trên lời giải &amp; video</Text>
                </View>
                <Switch
                  value={stepTutorEnabled}
                  onValueChange={setStepTutorEnabled}
                  trackColor={{ true: ACCENT }}
                />
              </View>

              <View style={styles.pkgNumRow}>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>Đề Free/ngày</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={freeExamsText}
                    onChangeText={setFreeExamsText}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>Lời giải/ngày</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={freeExplText}
                    onChangeText={setFreeExplText}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>AI Free/ngày</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={freeAiText}
                    onChangeText={setFreeAiText}
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              <View style={styles.pkgNumRow}>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>Trần AI Plus/ngày</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={plusAiText}
                    onChangeText={setPlusAiText}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>AI chấm TL Plus/ngày</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={plusEssayAiText}
                    onChangeText={setPlusEssayAiText}
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              <View style={styles.pkgNumRow}>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>Mức nổi bật (1-4)</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={stepTutorMinLevelText}
                    onChangeText={setStepTutorMinLevelText}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>Hỏi sâu Free/ngày</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={freeDeepQuestionsText}
                    onChangeText={setFreeDeepQuestionsText}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>Hỏi sâu Plus/ngày</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={plusDeepQuestionsText}
                    onChangeText={setPlusDeepQuestionsText}
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              <View style={styles.pkgNumRow}>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>Lượt hỏi tối đa / câu</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={maxTurnsPerDeepText}
                    onChangeText={setMaxTurnsPerDeepText}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>Hỏi liền Free/ngày</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={freeQuickAskText}
                    onChangeText={setFreeQuickAskText}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>Casio Plus thử/ngày</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={freeCasioUnlocksText}
                    onChangeText={setFreeCasioUnlocksText}
                    keyboardType="number-pad"
                  />
                </View>
                <View style={styles.pkgNumCol}>
                  <Text style={styles.pkgNumLabel}>Hỏi liền Plus/ngày</Text>
                  <TextInput
                    style={styles.pkgNumInput}
                    value={plusQuickAskText}
                    onChangeText={setPlusQuickAskText}
                    keyboardType="number-pad"
                  />
                </View>
              </View>

              <View style={styles.rowBetween}>
                <Text style={styles.pkgHeader}>Các gói Học sinh Plus</Text>
                <Pressable
                  onPress={() => {
                    setDraftPlusPkgs(toDraftPlusPkgs(DEFAULT_PLUS_PKGS));
                    savePlusSettings.mutate(DEFAULT_PLUS_PKGS);
                  }}
                >
                  <Text style={styles.pgToggleLink}>Khôi phục mặc định</Text>
                </Pressable>
              </View>

              <View style={styles.pkgList}>
                {draftPlusPkgs.map((pkg, idx) => (
                  <View key={pkg.id || idx} style={styles.pkgCard}>
                    <View style={styles.rowBetween}>
                      <TextInput
                        style={[styles.pkgLabelInput, { flex: 1 }]}
                        value={pkg.label}
                        onChangeText={(v) => updateDraftPlusPkg(idx, { label: v })}
                        placeholder={`Tên gói ${idx + 1}`}
                        placeholderTextColor="#8b968e"
                      />
                      <Switch
                        value={pkg.enabled}
                        onValueChange={(v) => updateDraftPlusPkg(idx, { enabled: v })}
                        trackColor={{ true: ACCENT }}
                      />
                    </View>
                    <View style={styles.pkgNumRow}>
                      <View style={styles.pkgNumCol}>
                        <Text style={styles.pkgNumLabel}>Số ngày</Text>
                        <TextInput
                          style={styles.pkgNumInput}
                          value={pkg.daysText}
                          onChangeText={(v) => updateDraftPlusPkg(idx, { daysText: v })}
                          keyboardType="number-pad"
                        />
                      </View>
                      <View style={styles.pkgNumCol}>
                        <Text style={styles.pkgNumLabel}>Giá (VNĐ)</Text>
                        <TextInput
                          style={styles.pkgNumInput}
                          value={pkg.amountText}
                          onChangeText={(v) => updateDraftPlusPkg(idx, { amountText: v })}
                          keyboardType="number-pad"
                        />
                      </View>
                    </View>
                  </View>
                ))}
              </View>

              <PrimaryButton
                title={savePlusSettings.isPending ? 'Đang lưu…' : 'Lưu cấu hình Học sinh Plus'}
                disabled={savePlusSettings.isPending}
                onPress={() => savePlusSettings.mutate(undefined)}
              />
            </Card>
          )}

          <SectionTitle>Cấp / Điều chỉnh ngày Plus thủ công</SectionTitle>
          <Card>
            <Field
              label="Email học sinh"
              value={grantEmail}
              onChangeText={setGrantEmail}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              placeholder="hocsinh@gmail.com"
            />
            <Field
              label="Số ngày (+ để cộng, - để trừ, vd 14 hoặc -7)"
              value={grantDaysText}
              onChangeText={setGrantDaysText}
              keyboardType="numbers-and-punctuation"
              placeholder="14"
            />
            <PrimaryButton
              title={grantPlusDays.isPending ? 'Đang áp dụng…' : 'Áp dụng ngày Plus'}
              disabled={grantPlusDays.isPending || !grantEmail.trim()}
              onPress={() => grantPlusDays.mutate()}
            />
          </Card>

          <SectionTitle>
            Đơn Học sinh Plus ({plusOrders.length}) · Đang hoạt động:{' '}
            {plusAdmin.data?.stats.activeSubscriptionsCount ?? 0}
          </SectionTitle>
          {plusOrders.length === 0 ? (
            <EmptyState message="Chưa có đơn Học sinh Plus nào." />
          ) : (
            plusOrders.map((ord) => (
              <Card key={ord.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.title} selectable>
                    {ord.orderCode}
                  </Text>
                  <Text
                    style={[
                      styles.badge,
                      ord.status === 'paid' ? styles.badgePaid : styles.badgePending,
                    ]}
                  >
                    {ord.status === 'paid' ? `Đã thu (${ord.paidVia ?? 'sepay'})` : 'Chờ CK'}
                  </Text>
                </View>
                <Text style={styles.meta}>
                  {ord.studentName || `HS #${ord.studentId}`}
                  {ord.studentEmail ? ` · ${ord.studentEmail}` : ''}
                </Text>
                <Text style={styles.amount}>
                  {ord.packageLabel} (+{ord.durationDays} ngày) ·{' '}
                  {ord.amountVnd.toLocaleString('vi-VN')}đ
                </Text>
                {ord.status !== 'paid' ? (
                  <PrimaryButton
                    title={markPlusPaid.isPending ? 'Đang duyệt…' : 'Xác nhận đã thu & Cộng ngày'}
                    disabled={markPlusPaid.isPending}
                    onPress={() =>
                      Alert.alert(
                        'Duyệt đơn Học sinh Plus',
                        `Cộng +${ord.durationDays} ngày Plus cho ${ord.studentName || ord.studentEmail}?`,
                        [
                          { text: 'Hủy', style: 'cancel' },
                          { text: 'Duyệt ngay', onPress: () => markPlusPaid.mutate(ord.orderCode) },
                        ],
                      )
                    }
                  />
                ) : null}
              </Card>
            ))
          )}
        </>
      ) : tab === 'courses' ? (
        <>
          <SectionTitle>
            Đơn khóa học ({sortedCourseOrders.length}){pendingCourses > 0 ? ` · ${pendingCourses} chờ thanh toán` : ''}
          </SectionTitle>
          {courseOrders.isPending ? (
            <LoadingState />
          ) : courseOrders.isError ? (
            <ErrorState message={errorMessage(courseOrders.error)} onRetry={() => void courseOrders.refetch()} />
          ) : sortedCourseOrders.length === 0 ? (
            <EmptyState message="Chưa có đơn đăng ký khóa học nào." />
          ) : (
            sortedCourseOrders.map((ord) => (
              <Card key={ord.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.title}>{ord.courseTitle}</Text>
                  <Text style={[styles.badge, ord.status === 'paid' ? styles.badgePaid : styles.badgePending]}>
                    {ord.status === 'paid' ? (ord.paidVia === 'sepay' ? 'Đã thu · SePay' : 'Đã thu · tay') : 'Chờ thanh toán'}
                  </Text>
                </View>
                <Text style={styles.meta}>{ord.learnerName} · {ord.learnerEmail}</Text>
                <Text style={styles.amount}>
                  {ord.amountVnd.toLocaleString('vi-VN')}đ
                  {ord.orderCode ? ` · Mã ${ord.orderCode}` : ''}
                  {ord.claimedPaidAt ? ' · HS báo đã CK' : ''}
                </Text>
                {ord.activationCode ? (
                  <Text style={styles.code} selectable>Mã kích hoạt: {ord.activationCode}</Text>
                ) : null}
                {ord.status === 'pending' ? (
                  <PrimaryButton
                    title={markCoursePaid.isPending ? 'Đang xác nhận…' : 'Xác nhận đã nhận tiền'}
                    onPress={() =>
                      Alert.alert('Xác nhận đã nhận tiền?', `Cấp mã kích hoạt ngay cho ${ord.learnerName} (${ord.learnerEmail})?`, [
                        { text: 'Hủy', style: 'cancel' },
                        { text: 'Đã nhận tiền', onPress: () => markCoursePaid.mutate(ord.id) },
                      ])
                    }
                    disabled={markCoursePaid.isPending}
                  />
                ) : null}
              </Card>
            ))
          )}
        </>
      ) : tab === 'shuffle' ? (
        <>
          <SectionTitle>⚙ Cấu hình Thu phí &amp; Gói lượt Trộn đề</SectionTitle>
          {shuffleAdmin.isPending && !shuffleAdmin.data ? (
            <LoadingState />
          ) : shuffleAdmin.isError && !shuffleAdmin.data ? (
            <ErrorState message={errorMessage(shuffleAdmin.error)} onRetry={() => void shuffleAdmin.refetch()} />
          ) : (
            <Card>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Bật thu phí theo lượt tải</Text>
                  <Text style={styles.meta}>Tắt nếu muốn miễn phí hoàn toàn cho mọi giáo viên</Text>
                </View>
                <Switch
                  value={billingEnabled}
                  onValueChange={setBillingEnabled}
                  trackColor={{ true: ACCENT }}
                />
              </View>

              <View style={styles.rowBetween}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.settingTitle}>Tự động duyệt đơn qua SePay</Text>
                  <Text style={styles.meta}>Cộng lượt ngay khi nhận webhook/IPN thanh toán</Text>
                </View>
                <Switch
                  value={sepayAutoEnabled}
                  onValueChange={setSepayAutoEnabled}
                  trackColor={{ true: ACCENT }}
                />
              </View>

              <Field
                label="Số lượt miễn phí tặng tài khoản GV mới"
                value={freeCreditsText}
                onChangeText={setFreeCreditsText}
                keyboardType="number-pad"
                placeholder="3"
              />

              <Text style={styles.pkgHeader}>Bảng giá gói nạp lượt (tên, số lượt &amp; giá VNĐ)</Text>
              <View style={styles.pkgList}>
                {draftPackages.map((pkg, idx) => (
                  <View key={pkg.id || idx} style={styles.pkgCard}>
                    <TextInput
                      style={styles.pkgLabelInput}
                      value={pkg.label}
                      onChangeText={(v) => updateDraftPkg(idx, { label: v })}
                      placeholder={`Tên gói ${idx + 1}`}
                      placeholderTextColor="#8b968e"
                    />
                    <View style={styles.pkgNumRow}>
                      <View style={styles.pkgNumCol}>
                        <Text style={styles.pkgNumLabel}>Số lượt</Text>
                        <TextInput
                          style={styles.pkgNumInput}
                          value={pkg.creditsText}
                          onChangeText={(v) => updateDraftPkg(idx, { creditsText: v })}
                          keyboardType="number-pad"
                          placeholder="10"
                        />
                      </View>
                      <View style={styles.pkgNumCol}>
                        <Text style={styles.pkgNumLabel}>Giá tiền (VNĐ)</Text>
                        <TextInput
                          style={styles.pkgNumInput}
                          value={pkg.amountText}
                          onChangeText={(v) => updateDraftPkg(idx, { amountText: v })}
                          keyboardType="number-pad"
                          placeholder="10000"
                        />
                      </View>
                    </View>
                  </View>
                ))}
              </View>

              <View style={styles.pgBox}>
                <View style={styles.rowBetween}>
                  <Text style={styles.settingTitle}>Cổng SePay Payment Gateway</Text>
                  <Text style={[styles.badge, sepayPg?.configured ? styles.badgePaid : styles.badgePending]}>
                    {sepayPg?.configured
                      ? `Đã bật · ${sepayPg.env === 'sandbox' ? 'Sandbox' : 'Production'}`
                      : 'Chưa cấu hình'}
                  </Text>
                </View>
                {sepayPg?.configured ? (
                  <Text style={styles.meta}>
                    Merchant: {sepayPg.merchantId} · Secret: {sepayPg.secretKeyMasked || '••••••'}
                  </Text>
                ) : (
                  <Text style={styles.meta}>Hiện dùng VietQR dự phòng khi thanh toán.</Text>
                )}
                <Pressable onPress={() => setShowPgEditor((v) => !v)}>
                  <Text style={styles.pgToggleLink}>
                    {showPgEditor ? 'Ẩn chỉnh thông số SePay PG ▲' : 'Chỉnh thông số SePay PG ▾'}
                  </Text>
                </Pressable>

                {showPgEditor ? (
                  <View style={styles.pgForm}>
                    <View style={styles.tabs}>
                      <Chip
                        label="Production"
                        active={pgEnv === 'production'}
                        onPress={() => setPgEnv('production')}
                      />
                      <Chip
                        label="Sandbox"
                        active={pgEnv === 'sandbox'}
                        onPress={() => setPgEnv('sandbox')}
                      />
                    </View>
                    <Field
                      label="Merchant ID"
                      value={pgMerchantId}
                      onChangeText={setPgMerchantId}
                      autoCapitalize="none"
                      autoCorrect={false}
                      placeholder="SP-LIVE-..."
                    />
                    <Field
                      label="Secret Key mới (để trống nếu giữ nguyên)"
                      value={pgSecretKey}
                      onChangeText={setPgSecretKey}
                      autoCapitalize="none"
                      autoCorrect={false}
                      secureTextEntry
                      placeholder={sepayPg?.secretKeyMasked || 'spsk_...'}
                    />
                  </View>
                ) : null}
              </View>

              <PrimaryButton
                title={saveSettings.isPending ? 'Đang lưu cấu hình…' : 'Lưu cấu hình thu phí'}
                disabled={saveSettings.isPending}
                onPress={() => saveSettings.mutate()}
              />
            </Card>
          )}

          <SectionTitle>Đơn nạp lượt Trộn đề ({shuffleAdmin.data?.orders.length ?? 0})</SectionTitle>
          {shuffleAdmin.isPending ? (
            <LoadingState />
          ) : shuffleAdmin.isError ? (
            <ErrorState message={errorMessage(shuffleAdmin.error)} onRetry={() => void shuffleAdmin.refetch()} />
          ) : (shuffleAdmin.data?.orders.length ?? 0) === 0 ? (
            <EmptyState message="Chưa có đơn nạp lượt trộn đề nào." />
          ) : (
            (shuffleAdmin.data?.orders ?? []).map((ord) => (
              <Card key={ord.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.title} selectable>{ord.orderCode}</Text>
                  <Text style={[styles.badge, ord.status === 'paid' ? styles.badgePaid : styles.badgePending]}>
                    {ord.status === 'paid' ? `Đã thu (${ord.paidVia ?? 'sepay'})` : 'Chờ CK'}
                  </Text>
                </View>
                <Text style={styles.meta}>{ord.teacherEmail}</Text>
                <Text style={styles.amount}>+{ord.credits} lượt · {ord.amountVnd.toLocaleString('vi-VN')}đ</Text>
                {ord.status !== 'paid' ? (
                  <PrimaryButton
                    title={markShufflePaid.isPending ? 'Đang duyệt…' : 'Xác nhận đã thu & Cộng lượt'}
                    onPress={() =>
                      Alert.alert('Duyệt đơn nạp lượt', `Cộng +${ord.credits} lượt cho ${ord.teacherEmail}?`, [
                        { text: 'Hủy', style: 'cancel' },
                        { text: 'Duyệt ngay', onPress: () => markShufflePaid.mutate(ord.orderCode) },
                      ])
                    }
                    disabled={markShufflePaid.isPending}
                  />
                ) : null}
              </Card>
            ))
          )}
        </>
      ) : (
        <>
          <SectionTitle>Nhật ký Webhook SePay ({shuffleAdmin.data?.sepayLogs?.length ?? 0})</SectionTitle>
          {sepayPg ? (
            <Card>
              <View style={styles.rowBetween}>
                <Text style={styles.settingTitle}>Trạng thái SePay PG</Text>
                <Text style={[styles.badge, sepayPg.configured ? styles.badgePaid : styles.badgePending]}>
                  {sepayPg.configured ? `Đã bật (${sepayPg.env})` : 'Chưa cấu hình'}
                </Text>
              </View>
              <Text style={styles.meta}>
                IPN: {sepayPg.ipnPath}
                {sepayPg.merchantId ? ` · Merchant ${sepayPg.merchantId}` : ''}
              </Text>
            </Card>
          ) : null}
          {shuffleAdmin.isPending ? (
            <LoadingState />
          ) : (shuffleAdmin.data?.sepayLogs?.length ?? 0) === 0 ? (
            <EmptyState message="Chưa có nhật ký webhook SePay nào." />
          ) : (
            (shuffleAdmin.data?.sepayLogs ?? []).map((lg) => (
              <Card key={lg.id}>
                <View style={styles.rowBetween}>
                  <Text style={styles.title}>GD #{lg.sepayTransactionId}</Text>
                  <Text style={[styles.badge, lg.status === 'fulfilled' ? styles.badgePaid : styles.badgePending]}>
                    {lg.status}
                  </Text>
                </View>
                <Text style={styles.meta}>{new Date(lg.receivedAt).toLocaleString('vi-VN')}</Text>
                <Text style={styles.meta}>{lg.note || '—'}</Text>
              </Card>
            ))
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 16, fontWeight: '700', color: '#1c2420' },
  settingTitle: { fontSize: 14.5, fontWeight: '700', color: '#1c2420' },
  meta: { fontSize: 13.5, color: '#5a665e' },
  amount: { fontSize: 15, fontWeight: '800', color: ACCENT },
  code: { fontSize: 13.5, fontWeight: '700', color: '#1c2420', backgroundColor: '#eef3ef', padding: 8, borderRadius: 8 },
  badge: { fontSize: 11.5, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, overflow: 'hidden' },
  badgePaid: { backgroundColor: '#e3efe9', color: ACCENT },
  badgePending: { backgroundColor: '#fef5e7', color: '#b45309' },

  pkgHeader: { fontSize: 13.5, fontWeight: '700', color: '#1c2420', marginTop: 4 },
  pkgList: { gap: 8 },
  pkgCard: {
    backgroundColor: '#f8faf9',
    borderWidth: 1,
    borderColor: '#dce4df',
    borderRadius: 12,
    padding: 10,
    gap: 8,
  },
  pkgLabelInput: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1c2420',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d3ddd7',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  pkgNumRow: { flexDirection: 'row', gap: 10 },
  pkgNumCol: { flex: 1, gap: 3 },
  pkgNumLabel: { fontSize: 12, color: '#5a665e', fontWeight: '600' },
  pkgNumInput: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1c2420',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d3ddd7',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },

  pgBox: {
    backgroundColor: '#f4f8f6',
    borderWidth: 1,
    borderColor: '#d0dfd7',
    borderRadius: 12,
    padding: 11,
    gap: 6,
  },
  pgToggleLink: { fontSize: 13, fontWeight: '700', color: ACCENT, marginTop: 2 },
  pgForm: { gap: 8, marginTop: 6 },
});

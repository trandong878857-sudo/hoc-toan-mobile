import { MobileLibrarySortFilterBar } from '../../../components/MobileLibrarySortFilterBar';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import { EXAM_TYPE_GROUP_OPTIONS, matchesExamTypeFilter, uncoveredExamTypes } from '../../../lib/examTypeTaxonomy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  Share,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { WebView as RNWebView } from 'react-native-webview';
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
} from '../../../components/ui';
import {
  bulkUpdateGeneratedExams,
  createExamShareLink,
  exportExamPdf,
  exportExamTex,
  exportExamWord,
  forkExamByShareCode,
  listExamLibraryTeacher,
  listExamShareLinks,
  listQuestionBank,
  previewExamByShareCode,
  setExamShareCode,
  shuffleExamVersions,
  type GeneratedExamSummary,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { normalizeVietnamese } from '../../../lib/formatters';

const WebView = RNWebView as unknown as React.ComponentType<Record<string, unknown>>;

type Segment = 'generated' | 'library';
type ViewMode = 'list' | 'grid';

const VIEW_MODE_KEY = 'ht-mobile-exams-view';
const PUBLIC_ORIGIN = 'https://hocgihocdi.online';

function escapeHtmlAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function buildFileDownloadHtml(filename: string, mime: string, base64: string): string {
  const safeName = escapeHtmlAttr(filename);
  const dataUrl = `data:${mime};base64,${base64}`;
  const isPdf = mime === 'application/pdf';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
  body{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;margin:0;padding:16px;background:#f7f5f0;color:#1c2420;}
  .card{background:#fff;border:1px solid #d5ddd7;border-radius:14px;padding:16px;text-align:center;}
  .name{font-weight:700;font-size:15px;word-break:break-all;margin:0 0 8px;}
  .hint{font-size:13px;color:#5a665e;margin:0 0 14px;}
  .btn{display:inline-block;background:#1f6f54;color:#fff;text-decoration:none;font-weight:700;padding:11px 18px;border-radius:10px;font-size:14px;}
  iframe{width:100%;height:70vh;border:1px solid #d5ddd7;border-radius:10px;margin-top:14px;background:#fff;}
</style></head><body>
  <div class="card">
    <p class="name">${safeName}</p>
    <p class="hint">Tệp đã sẵn sàng. Bấm nút bên dưới để lưu về máy hoặc chia sẻ.</p>
    <a id="dl" class="btn" href="${dataUrl}" download="${safeName}">⬇ Tải tệp về máy</a>
  </div>
  ${isPdf ? `<iframe src="${dataUrl}"></iframe>` : ''}
  <script>setTimeout(function(){ var a=document.getElementById('dl'); if(a) a.click(); }, 250);</script>
</body></html>`;
}

// Tab Đề: đề đã tạo (Hàng ngang kiểu Gmail / Ô thẻ + Thanh thao tác Gộp Chung vs Đơn Lẻ),
// thư viện đề (tìm + lọc loại), nhận đề từ giáo viên khác bằng mã chia sẻ.
export default function TeacherExamsScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};
  const teacherToken = teacherAuth?.kind === 'teacher' ? teacherAuth.token : undefined;
  const scope = teacherAuth ? `${teacherAuth.kind}:${teacherAuth.teacher?.id ?? 'owner'}` : 'none';

  const [segment, setSegment] = useState<Segment>('generated');
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [genSearch, setGenSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  const [search, setSearch] = useState('');
  const [examType, setExamType] = useState('');
  const [visibilityFilter, setVisibilityFilter] = useState<'' | 'public' | 'pending_public' | 'private'>('');
  const [shareCode, setShareCode] = useState('');
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewExamByShareCode>> | null>(null);

  // Modal Trộn mã đề nhanh (Đơn lẻ)
  const [shuffleTarget, setShuffleTarget] = useState<GeneratedExamSummary | null>(null);
  const [shuffleCount, setShuffleCount] = useState('4');
  const [shuffleFirstCode, setShuffleFirstCode] = useState('101');

  // Modal Xuất file PDF / Word MathType / LaTeX (Đơn lẻ)
  const [exportTarget, setExportTarget] = useState<GeneratedExamSummary | null>(null);
  const [exportIncludeAnswers, setExportIncludeAnswers] = useState(false);
  const [exportBusy, setExportBusy] = useState<'pdf' | 'word' | 'tex' | null>(null);
  const [downloadPreview, setDownloadPreview] = useState<{
    filename: string;
    mime: string;
    base64: string;
  } | null>(null);

  useEffect(() => {
    void AsyncStorage.getItem(VIEW_MODE_KEY)
      .then((saved) => {
        if (saved === 'list' || saved === 'grid') setViewMode(saved);
      })
      .catch(() => undefined);
  }, []);

  const changeViewMode = (next: ViewMode) => {
    setViewMode(next);
    void AsyncStorage.setItem(VIEW_MODE_KEY, next).catch(() => undefined);
  };

  const bank = useQuery({
    queryKey: ['teacherBankExams', scope],
    queryFn: ({ signal }) => listQuestionBank(creds, { limit: 1, offset: 0 }, signal),
    enabled: Boolean(teacherAuth) && segment === 'generated',
    staleTime: 30_000,
  });
  const library = useQuery({
    queryKey: ['teacherLibrary', scope],
    queryFn: ({ signal }) => listExamLibraryTeacher(teacherToken, signal),
    enabled: Boolean(teacherAuth) && segment === 'library',
    staleTime: 60_000,
  });

  const filteredGenerated = useMemo(() => {
    const all = bank.data?.exams ?? [];
    const q = normalizeVietnamese(genSearch);
    if (!q) return all;
    return all.filter(
      (exam) =>
        normalizeVietnamese(exam.title).includes(q) ||
        normalizeVietnamese(exam.versionCode).includes(q) ||
        normalizeVietnamese(exam.grade).includes(q) ||
        normalizeVietnamese(exam.shareCode ?? '').includes(q),
    );
  }, [bank.data?.exams, genSearch]);

  // Đồng bộ danh sách chọn khi danh sách đề thay đổi
  useEffect(() => {
    const valid = new Set((bank.data?.exams ?? []).map((e) => e.id));
    setSelectedIds((prev) => {
      const next = prev.filter((id) => valid.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [bank.data?.exams]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const allFilteredSelected =
    filteredGenerated.length > 0 && filteredGenerated.every((e) => selectedSet.has(e.id));

  const singleSelectedExam = useMemo(() => {
    if (selectedIds.length !== 1) return null;
    const targetId = selectedIds[0];
    return (bank.data?.exams ?? []).find((e) => e.id === targetId) ?? null;
  }, [selectedIds, bank.data?.exams]);

  const toggleSelect = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSelectAll = () => {
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredGenerated.map((e) => e.id));
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      const merged = new Set(selectedIds);
      for (const e of filteredGenerated) merged.add(e.id);
      setSelectedIds(Array.from(merged));
    }
  };

  const bulkAction = useMutation({
    mutationFn: (input: { ids: number[]; operation: 'publish' | 'unpublish' | 'delete' }) =>
      bulkUpdateGeneratedExams(creds, input),
    onSuccess: async (res, vars) => {
      await queryClient.invalidateQueries({ queryKey: ['teacherBankExams', scope] });
      if (vars.operation === 'delete') {
        const deleted = new Set(res.succeededIds);
        setSelectedIds((prev) => prev.filter((id) => !deleted.has(id)));
      }
      const actionLabel =
        vars.operation === 'publish'
          ? 'Đã mở cho học sinh'
          : vars.operation === 'unpublish'
            ? 'Đã đóng đề (về nháp)'
            : 'Đã xóa đề';
      if (res.skipped.length > 0) {
        const skippedText = res.skipped
          .slice(0, 5)
          .map((s) => `• Mã ${s.versionCode}: ${s.reason}`)
          .join('\n');
        Alert.alert(
          `${actionLabel} (${res.succeededIds.length} đề)`,
          `Bỏ qua ${res.skipped.length} đề:\n${skippedText}`,
        );
      } else {
        Alert.alert(actionLabel, `Hoàn tất trên ${res.succeededIds.length} đề.`);
      }
    },
    onError: (err) => Alert.alert('Không thực hiện được', errorMessage(err)),
  });

  const shareLinkAction = useMutation({
    mutationFn: async (exam: GeneratedExamSummary) => {
      const existing = await listExamShareLinks(creds, { examId: exam.id });
      const active = existing.links.find((l) => l.enabled) ?? existing.links[0];
      if (active) return { token: active.token, title: exam.title };
      const created = await createExamShareLink(creds, {
        examId: exam.id,
        config: {
          shuffleQuestions: true,
          shuffleOptions: true,
          resultVisibility: 'immediate',
          showAnswers: true,
        },
      });
      return { token: created.token, title: exam.title };
    },
    onSuccess: async ({ token }) => {
      const url = `${PUBLIC_ORIGIN}/?thi=${encodeURIComponent(token)}`;
      try {
        await Share.share(Platform.OS === 'ios' ? { url } : { message: url });
      } catch {
        Alert.alert('Link thi online', url);
      }
    },
    onError: (err) => Alert.alert('Chưa tạo được link thi', errorMessage(err)),
  });

  const shareCodeAction = useMutation({
    mutationFn: async (exam: GeneratedExamSummary) => {
      if (exam.shareCode) return { shareCode: exam.shareCode, title: exam.title };
      const res = await setExamShareCode(creds, { examKind: 'generated', examId: exam.id });
      return { shareCode: res.shareCode, title: exam.title };
    },
    onSuccess: async ({ shareCode: code, title }) => {
      await queryClient.invalidateQueries({ queryKey: ['teacherBankExams', scope] });
      if (!code) {
        Alert.alert('Chưa tạo được mã chia sẻ GV');
        return;
      }
      try {
        await Share.share({
          title: `Mã chia sẻ đề: ${title}`,
          message: `Mã chia sẻ cho giáo viên (đề "${title}"): ${code}`,
        });
      } catch {
        Alert.alert('Mã chia sẻ giáo viên', code);
      }
    },
    onError: (err) => Alert.alert('Không tạo được mã chia sẻ GV', errorMessage(err)),
  });

  const shuffleAction = useMutation({
    mutationFn: async () => {
      if (!shuffleTarget) throw new Error('Chưa chọn đề.');
      const count = Math.max(1, Math.min(12, Number(shuffleCount) || 4));
      const firstCode = Math.max(1, Number(shuffleFirstCode) || 101);
      return shuffleExamVersions(creds, {
        examId: shuffleTarget.id,
        count,
        firstCode,
        shuffleQuestions: true,
        shuffleOptions: true,
      });
    },
    onSuccess: async (res) => {
      setShuffleTarget(null);
      await queryClient.invalidateQueries({ queryKey: ['teacherBankExams', scope] });
      Alert.alert(
        'Đã trộn mã đề thành công',
        `Tạo mới ${res.codes.length} mã đề: ${res.codes.join(', ')}.`,
      );
    },
    onError: (err) => Alert.alert('Chưa trộn được mã đề', errorMessage(err)),
  });

  const handleExport = async (fmt: 'pdf' | 'word' | 'tex') => {
    if (!exportTarget || exportBusy) return;
    setExportBusy(fmt);
    try {
      if (fmt === 'tex') {
        const res = await exportExamTex(creds, exportTarget.id, exportIncludeAnswers);
        await Share.share({
          title: res.filename,
          message: res.tex,
        });
      } else if (fmt === 'pdf') {
        const res = await exportExamPdf(creds, exportTarget.id, exportIncludeAnswers);
        setDownloadPreview({
          filename: res.filename,
          mime: 'application/pdf',
          base64: res.pdfBase64,
        });
      } else {
        const res = await exportExamWord(creds, exportTarget.id, {
          includeAnswers: exportIncludeAnswers,
          format: 'mathtype',
        });
        setDownloadPreview({
          filename: res.filename,
          mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          base64: res.docxBase64,
        });
      }
    } catch (err) {
      Alert.alert('Xuất tệp thất bại', errorMessage(err));
    } finally {
      setExportBusy(null);
    }
  };

  const previewCode = useMutation({
    mutationFn: () => previewExamByShareCode(creds, shareCode.trim()),
    onSuccess: (res) => setPreview(res),
    onError: (err) => Alert.alert('Chưa xem được đề', errorMessage(err)),
  });
  const fork = useMutation({
    mutationFn: () => forkExamByShareCode(creds, shareCode.trim()),
    onSuccess: async (res) => {
      setShareCode('');
      setPreview(null);
      await queryClient.invalidateQueries({ queryKey: ['teacherLibrary', scope] });
      Alert.alert('Đã nhận đề', `Đề đã vào thư viện của bạn (${res.questionCount} câu).`);
    },
    onError: (err) => Alert.alert('Chưa nhận được đề', errorMessage(err)),
  });

  const libraryExams = useMemo(() => {
    const all = library.data?.exams ?? [];
    const q = normalizeVietnamese(search);
    return all.filter((exam) => {
      if (examType && !matchesExamTypeFilter(examType, exam.title, exam.examType)) return false;
      if (!q) return true;
      return (
        normalizeVietnamese(exam.title).includes(q) ||
        normalizeVietnamese(exam.school).includes(q) ||
        normalizeVietnamese(exam.lessonSummary ?? '').includes(q)
      );
    });
  }, [library.data, search, examType]);

  if (!teacherAuth) {
    return (
      <Screen tab keyboard>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  const confirmBulkDelete = () => {
    const count = selectedIds.length;
    Alert.alert(
      `Xóa ${count} đề đã chọn?`,
      'Hành động này không thể hoàn tác. Các đề đang mở cho học sinh sẽ được tự động giữ lại để đảm bảo an toàn.',
      [
        { text: 'Hủy', style: 'cancel' },
        {
          text: `Xóa (${count})`,
          style: 'destructive',
          onPress: () => bulkAction.mutate({ ids: selectedIds, operation: 'delete' }),
        },
      ],
    );
  };

  return (
    <Screen
      tab
      keyboard
      refreshing={bank.isRefetching || library.isRefetching}
      onRefresh={() => {
        void bank.refetch();
        void library.refetch();
      }}
    >
      <View style={styles.chipRow}>
        <Chip label="Đề đã tạo" active={segment === 'generated'} onPress={() => setSegment('generated')} />
        <Chip label="Thư viện" active={segment === 'library'} onPress={() => setSegment('library')} />
        <Chip
          label="📐 Ma trận đề"
          active={false}
          onPress={() => router.push('/(teacher)/matrices')}
        />
      </View>
      {segment === 'library' ? <MobileLibrarySortFilterBar /> : null}

      {segment === 'generated' ? (
        bank.isPending ? (
          <LoadingState />
        ) : bank.isError ? (
          <ErrorState message={errorMessage(bank.error)} onRetry={() => void bank.refetch()} />
        ) : bank.data.exams.length === 0 ? (
          <EmptyState message="Chưa có đề đã tạo nào." />
        ) : (
          <>
            {/* Thanh tìm kiếm & chuyển chế độ xem Hàng ngang / Ô thẻ */}
            <Field
              label="Tìm nhanh đề đã tạo"
              value={genSearch}
              onChangeText={setGenSearch}
              placeholder="Tên đề, mã đề, khối lớp..."
            />

            <View style={styles.toolbarRow}>
              <Pressable
                onPress={toggleSelectAll}
                style={({ pressed }) => [styles.selectAllBtn, pressed && styles.pressed]}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: allFilteredSelected }}
              >
                <View style={[styles.checkbox, allFilteredSelected && styles.checkboxChecked]}>
                  {allFilteredSelected ? <Text style={styles.checkboxMark}>✓</Text> : null}
                </View>
                <Text style={styles.selectAllText}>
                  Chọn tất cả ({filteredGenerated.length})
                </Text>
              </Pressable>

              <View style={styles.viewToggle}>
                <Pressable
                  onPress={() => changeViewMode('list')}
                  style={[styles.viewToggleBtn, viewMode === 'list' && styles.viewToggleActive]}
                >
                  <Text
                    style={[styles.viewToggleText, viewMode === 'list' && styles.viewToggleTextActive]}
                  >
                    ☰ Hàng ngang
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => changeViewMode('grid')}
                  style={[styles.viewToggleBtn, viewMode === 'grid' && styles.viewToggleActive]}
                >
                  <Text
                    style={[styles.viewToggleText, viewMode === 'grid' && styles.viewToggleTextActive]}
                  >
                    ⊞ Ô thẻ
                  </Text>
                </Pressable>
              </View>
            </View>

            {/* Thanh công cụ nổi khi tích chọn >= 1 đề: tách rõ Gộp Chung vs Đơn Lẻ */}
            {selectedIds.length > 0 ? (
              <View style={styles.bulkBar}>
                <View style={styles.bulkHeader}>
                  <Text style={styles.bulkTitle}>
                    Đã chọn {selectedIds.length} đề
                    {selectedIds.length === 1 && singleSelectedExam
                      ? ` · Mã ${singleSelectedExam.versionCode}`
                      : ''}
                  </Text>
                  <Pressable onPress={() => setSelectedIds([])} hitSlop={8}>
                    <Text style={styles.bulkClear}>Bỏ chọn</Text>
                  </Pressable>
                </View>

                {/* Nhóm Gộp Chung: dùng cho 1 hoặc nhiều đề */}
                <Text style={styles.bulkGroupLabel}>Thao tác chung</Text>
                <View style={styles.bulkActionWrap}>
                  <Pressable
                    disabled={bulkAction.isPending}
                    onPress={() => bulkAction.mutate({ ids: selectedIds, operation: 'publish' })}
                    style={({ pressed }) => [styles.actionPill, styles.actionPillAccent, pressed && styles.pressed]}
                  >
                    <Text style={styles.actionPillAccentText}>Mở cho HS</Text>
                  </Pressable>
                  <Pressable
                    disabled={bulkAction.isPending}
                    onPress={() => bulkAction.mutate({ ids: selectedIds, operation: 'unpublish' })}
                    style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
                  >
                    <Text style={styles.actionPillText}>Đóng đề</Text>
                  </Pressable>
                  <Pressable
                    disabled={bulkAction.isPending}
                    onPress={confirmBulkDelete}
                    style={({ pressed }) => [styles.actionPill, styles.actionPillDanger, pressed && styles.pressed]}
                  >
                    <Text style={styles.actionPillDangerText}>Xóa ({selectedIds.length} đề)</Text>
                  </Pressable>
                </View>

                {/* Nhóm Đơn Lẻ: CHỈ hiện khi tích chọn đúng 1 đề; ẩn khi >= 2 đề */}
                {singleSelectedExam ? (
                  <>
                    <Text style={[styles.bulkGroupLabel, { marginTop: 4 }]}>
                      Thao tác riêng cho đề này
                    </Text>
                    <View style={styles.bulkActionWrap}>
                      <Pressable
                        onPress={() => router.push(`/(teacher)/exam/${singleSelectedExam.id}`)}
                        style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
                      >
                        <Text style={styles.actionPillText}>Mở đề</Text>
                      </Pressable>
                      <Pressable
                        disabled={shareLinkAction.isPending}
                        onPress={() => shareLinkAction.mutate(singleSelectedExam)}
                        style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
                      >
                        <Text style={styles.actionPillText}>
                          {shareLinkAction.isPending ? 'Đang tạo…' : 'Link thi'}
                        </Text>
                      </Pressable>
                      <Pressable
                        disabled={shareCodeAction.isPending}
                        onPress={() => shareCodeAction.mutate(singleSelectedExam)}
                        style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
                      >
                        <Text style={styles.actionPillText}>
                          {shareCodeAction.isPending ? 'Đang tạo…' : 'Chia sẻ mã GV'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setShuffleTarget(singleSelectedExam);
                          setShuffleCount('4');
                          setShuffleFirstCode('101');
                        }}
                        style={({ pressed }) => [styles.actionPill, pressed && styles.pressed]}
                      >
                        <Text style={styles.actionPillText}>Trộn mã đề</Text>
                      </Pressable>
                      <Pressable
                        onPress={() => {
                          setExportTarget(singleSelectedExam);
                          setExportIncludeAnswers(false);
                          setDownloadPreview(null);
                        }}
                        style={({ pressed }) => [styles.actionPill, styles.actionPillSoft, pressed && styles.pressed]}
                      >
                        <Text style={styles.actionPillSoftText}>Xuất PDF / Word / .tex</Text>
                      </Pressable>
                    </View>
                  </>
                ) : null}
              </View>
            ) : null}

            {filteredGenerated.length === 0 ? (
              <EmptyState message="Không có đề nào khớp từ khóa." />
            ) : viewMode === 'list' ? (
              /* Chế độ Hàng ngang kiểu Gmail (mặc định) */
              <View style={styles.gmailList}>
                {filteredGenerated.map((exam, idx) => {
                  const checked = selectedSet.has(exam.id);
                  return (
                    <View
                      key={exam.id}
                      style={[
                        styles.gmailRow,
                        idx > 0 && styles.gmailRowBorder,
                        checked && styles.gmailRowSelected,
                      ]}
                    >
                      <Pressable
                        onPress={() => toggleSelect(exam.id)}
                        hitSlop={8}
                        style={styles.gmailCheckHit}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked }}
                      >
                        <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                          {checked ? <Text style={styles.checkboxMark}>✓</Text> : null}
                        </View>
                      </Pressable>

                      <Pressable
                        style={({ pressed }) => [styles.gmailBody, pressed && styles.pressed]}
                        onPress={() => router.push(`/(teacher)/exam/${exam.id}`)}
                        onLongPress={() => toggleSelect(exam.id)}
                      >
                        <View style={styles.gmailTopLine}>
                          <Text
                            style={[
                              styles.statusPill,
                              exam.published ? styles.statusOpen : styles.statusDraft,
                            ]}
                          >
                            {exam.published ? 'Đang mở' : 'Nháp'}
                          </Text>
                          <Text style={styles.gmailTitle} numberOfLines={1}>
                            {typeof exam.title === 'string' ? formatInlineTexForNativeText(exam.title) : exam.title}
                          </Text>
                        </View>
                        <Text style={styles.gmailMeta} numberOfLines={1}>
                          Mã {exam.versionCode} · {exam.grade} · {exam.questionCount} câu · {exam.durationMinutes}p
                          {exam.shareCode ? ` · GV:${exam.shareCode}` : ''}
                        </Text>
                      </Pressable>

                      <Pressable
                        onPress={() => router.push(`/(teacher)/exam/${exam.id}`)}
                        hitSlop={6}
                        style={styles.gmailChevronHit}
                      >
                        <Text style={styles.gmailChevron}>›</Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            ) : (
              /* Chế độ Ô thẻ 2 cột */
              <View style={styles.gridWrap}>
                {filteredGenerated.map((exam) => {
                  const checked = selectedSet.has(exam.id);
                  return (
                    <View
                      key={exam.id}
                      style={[styles.gridCard, checked && styles.gridCardSelected]}
                    >
                      <View style={styles.gridCardHeader}>
                        <Text
                          style={[
                            styles.statusPill,
                            exam.published ? styles.statusOpen : styles.statusDraft,
                          ]}
                        >
                          {exam.published ? 'Đang mở' : 'Nháp'}
                        </Text>
                        <Pressable
                          onPress={() => toggleSelect(exam.id)}
                          hitSlop={8}
                          accessibilityRole="checkbox"
                          accessibilityState={{ checked }}
                        >
                          <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
                            {checked ? <Text style={styles.checkboxMark}>✓</Text> : null}
                          </View>
                        </Pressable>
                      </View>
                      <Pressable
                        onPress={() => router.push(`/(teacher)/exam/${exam.id}`)}
                        onLongPress={() => toggleSelect(exam.id)}
                        style={({ pressed }) => [styles.gridCardBody, pressed && styles.pressed]}
                      >
                        <Text style={styles.gridCardTitle} numberOfLines={2}>
                          {typeof exam.title === 'string' ? formatInlineTexForNativeText(exam.title) : exam.title}
                        </Text>
                        <Text style={styles.gridCardMeta} numberOfLines={2}>
                          Mã {exam.versionCode} · {exam.grade}
                          {'\n'}
                          {exam.questionCount} câu · {exam.durationMinutes} phút
                        </Text>
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            )}
          </>
        )
      ) : library.isPending ? (
        <LoadingState />
      ) : library.isError ? (
        <ErrorState message={errorMessage(library.error)} onRetry={() => void library.refetch()} />
      ) : (
        <>
          <Field
            label="Tìm đề thư viện"
            value={search}
            onChangeText={setSearch}
            placeholder="Tên đề, trường, bài học"
          />
          <View style={styles.chipRow}>
            <Chip label="Tất cả trạng thái" active={!visibilityFilter} onPress={() => setVisibilityFilter('')} />
            <Chip
              label="🌐 Công khai"
              active={visibilityFilter === 'public'}
              onPress={() => setVisibilityFilter(visibilityFilter === 'public' ? '' : 'public')}
            />
            <Chip
              label="⏳ Chờ Admin duyệt"
              active={visibilityFilter === 'pending_public'}
              onPress={() =>
                setVisibilityFilter(visibilityFilter === 'pending_public' ? '' : 'pending_public')
              }
            />
            <Chip
              label="🔒 Riêng tư"
              active={visibilityFilter === 'private'}
              onPress={() => setVisibilityFilter(visibilityFilter === 'private' ? '' : 'private')}
            />
          </View>
          <View style={styles.chipRow}>
            {[
              { value: '', label: 'Tất cả kỳ thi' },
              { value: 'TERM:THPT', label: '🎓 TN THPT' },
              { value: 'TERM:VACT', label: '🧭 V-ACT' },
              { value: 'TERM:HSCA', label: '🏛️ H-SCA (ĐHSP)' },
              { value: 'TERM:SAT', label: '🌐 Digital SAT' },
            ].map((q) => (
              <Chip
                key={`quick-lib-${q.value || 'all'}`}
                label={q.label}
                active={examType === q.value}
                onPress={() => setExamType(q.value && examType === q.value ? '' : q.value)}
              />
            ))}
            {EXAM_TYPE_GROUP_OPTIONS.filter(
              (item) => !['TERM:THPT', 'TERM:VACT', 'TERM:HSCA', 'TERM:SAT'].includes(item.value),
            ).map((item) => (
              <Chip
                key={item.value}
                label={item.label}
                active={examType === item.value}
                onPress={() => setExamType(examType === item.value ? '' : item.value)}
              />
            ))}
            {uncoveredExamTypes(library.data.facets.examTypes ?? []).map((type) => (
              <Chip
                key={type}
                label={type}
                active={examType === type}
                onPress={() => setExamType(examType === type ? '' : type)}
              />
            ))}
          </View>
          {(() => {
            const visibleLibraryExams = visibilityFilter
              ? libraryExams.filter((e) => (e.visibility ?? 'private') === visibilityFilter)
              : libraryExams;
            return (
              <>
                <Text style={styles.muted}>{visibleLibraryExams.length} đề</Text>
                {visibleLibraryExams.length === 0 ? (
                  <EmptyState message="Không thấy đề nào khớp." />
                ) : (
                  visibleLibraryExams.slice(0, 100).map((exam) => {
                    const vis = exam.visibility ?? 'private';
                    const visBadge =
                      exam.status !== 'published'
                        ? 'Nháp'
                        : vis === 'public'
                          ? '🌐 Công khai'
                          : vis === 'pending_public'
                            ? '⏳ Chờ Admin duyệt'
                            : '🔒 Riêng tư';
                    return (
                      <Card key={exam.id} onPress={() => router.push(`/(teacher)/library/${exam.id}`)}>
                        <Text style={styles.cardTitle}>{typeof exam.title === 'string' ? formatInlineTexForNativeText(exam.title) : exam.title}</Text>
                        <Text style={styles.muted}>
                          {exam.examType} · {exam.questionCount} câu · {exam.schoolYear} · {visBadge}
                        </Text>
                        {exam.lessonSummary ? <Text style={styles.muted}>{exam.lessonSummary}</Text> : null}
                      </Card>
                    );
                  })
                )}
                {visibleLibraryExams.length > 100 ? (
                  <Text style={styles.muted}>Đang hiện 100 đề đầu, hãy tìm kiếm để thu hẹp.</Text>
                ) : null}
              </>
            );
          })()}
        </>
      )}

      <SectionTitle>Nhận đề bằng mã chia sẻ</SectionTitle>
      <Card>
        <Field
          label="Mã chia sẻ"
          value={shareCode}
          onChangeText={(value) => {
            setShareCode(value);
            setPreview(null);
          }}
          autoCapitalize="characters"
          autoCorrect={false}
          placeholder="Vd: QFCUC5"
        />
        <PrimaryButton
          title={previewCode.isPending ? 'Đang xem…' : 'Xem đề'}
          disabled={!shareCode.trim() || previewCode.isPending}
          onPress={() => previewCode.mutate()}
        />
        {preview ? (
          <>
            <Text style={styles.cardTitle}>{typeof preview.title === 'string' ? formatInlineTexForNativeText(preview.title) : preview.title}</Text>
            <Text style={styles.muted}>
              {preview.label} · {preview.questionCount} câu · của {preview.ownerName}
            </Text>
            <PrimaryButton
              title={fork.isPending ? 'Đang nhận…' : 'Nhận đề về thư viện của tôi'}
              disabled={fork.isPending}
              onPress={() =>
                Alert.alert('Nhận đề?', `Sao chép “${preview.title}” về thư viện của bạn?`, [
                  { text: 'Hủy', style: 'cancel' },
                  { text: 'Nhận đề', onPress: () => fork.mutate() },
                ])
              }
            />
          </>
        ) : null}
      </Card>

      {/* Modal Trộn mã đề nhanh */}
      <Modal
        visible={Boolean(shuffleTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setShuffleTarget(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Trộn mã đề</Text>
            {shuffleTarget ? (
              <Text style={styles.muted}>
                Đề gốc: {typeof shuffleTarget.title === 'string' ? formatInlineTexForNativeText(shuffleTarget.title) : shuffleTarget.title} (Mã {shuffleTarget.versionCode})
              </Text>
            ) : null}
            <Field
              label="Số mã đề muốn tạo (1–12)"
              value={shuffleCount}
              onChangeText={setShuffleCount}
              keyboardType="number-pad"
              placeholder="4"
            />
            <Field
              label="Mã đề bắt đầu"
              value={shuffleFirstCode}
              onChangeText={setShuffleFirstCode}
              keyboardType="number-pad"
              placeholder="101"
            />
            <View style={styles.modalBtns}>
              <Pressable onPress={() => setShuffleTarget(null)} style={styles.modalCancelBtn}>
                <Text style={styles.modalCancelText}>Đóng</Text>
              </Pressable>
              <View style={{ flex: 1 }}>
                <PrimaryButton
                  title={shuffleAction.isPending ? 'Đang trộn…' : 'Tạo các mã đề'}
                  disabled={shuffleAction.isPending}
                  onPress={() => shuffleAction.mutate()}
                />
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Xuất PDF / Word MathType / LaTeX (.tex) */}
      <Modal
        visible={Boolean(exportTarget)}
        animationType="slide"
        transparent={!downloadPreview}
        onRequestClose={() => {
          setExportTarget(null);
          setDownloadPreview(null);
        }}
      >
        {downloadPreview ? (
          <SafeAreaView style={styles.previewModal}>
            <View style={styles.previewHeader}>
              <Text style={styles.previewTitle} numberOfLines={1}>
                {downloadPreview.filename}
              </Text>
              <Pressable
                onPress={() => {
                  setDownloadPreview(null);
                  setExportTarget(null);
                }}
                style={styles.previewCloseBtn}
              >
                <Text style={styles.previewCloseText}>Đóng</Text>
              </Pressable>
            </View>
            <WebView
              originWhitelist={['*']}
              source={{
                html: buildFileDownloadHtml(
                  downloadPreview.filename,
                  downloadPreview.mime,
                  downloadPreview.base64,
                ),
              }}
              style={{ flex: 1 }}
            />
          </SafeAreaView>
        ) : (
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Xuất đề thi</Text>
              {exportTarget ? (
                <Text style={styles.muted}>
                  {typeof exportTarget.title === 'string' ? formatInlineTexForNativeText(exportTarget.title) : exportTarget.title} · Mã {exportTarget.versionCode}
                </Text>
              ) : null}

              <View style={styles.rowBetween}>
                <Text style={styles.rowLabel}>Kèm đáp án & lời giải chi tiết</Text>
                <Switch
                  value={exportIncludeAnswers}
                  onValueChange={setExportIncludeAnswers}
                  trackColor={{ true: ACCENT }}
                />
              </View>

              <View style={styles.exportBtns}>
                <Pressable
                  disabled={Boolean(exportBusy)}
                  onPress={() => void handleExport('pdf')}
                  style={({ pressed }) => [styles.exportRowBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.exportRowTitle}>📄 Xuất PDF</Text>
                  {exportBusy === 'pdf' ? (
                    <ActivityIndicator size="small" color={ACCENT} />
                  ) : (
                    <Text style={styles.exportRowSub}>Sẵn sàng in ấn</Text>
                  )}
                </Pressable>

                <Pressable
                  disabled={Boolean(exportBusy)}
                  onPress={() => void handleExport('word')}
                  style={({ pressed }) => [styles.exportRowBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.exportRowTitle}>📘 Xuất Word (MathType)</Text>
                  {exportBusy === 'word' ? (
                    <ActivityIndicator size="small" color={ACCENT} />
                  ) : (
                    <Text style={styles.exportRowSub}>Công thức sửa được</Text>
                  )}
                </Pressable>

                <Pressable
                  disabled={Boolean(exportBusy)}
                  onPress={() => void handleExport('tex')}
                  style={({ pressed }) => [styles.exportRowBtn, pressed && styles.pressed]}
                >
                  <Text style={styles.exportRowTitle}>∑ Xuất LaTeX (.tex)</Text>
                  {exportBusy === 'tex' ? (
                    <ActivityIndicator size="small" color={ACCENT} />
                  ) : (
                    <Text style={styles.exportRowSub}>Chia sẻ mã nguồn</Text>
                  )}
                </Pressable>
              </View>

              <Pressable
                onPress={() => setExportTarget(null)}
                style={[styles.modalCancelBtn, { alignSelf: 'stretch' }]}
              >
                <Text style={styles.modalCancelText}>Đóng</Text>
              </Pressable>
            </View>
          </View>
        )}
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  cardTitle: { fontSize: 16, fontWeight: '700', color: '#1c2420' },
  muted: { fontSize: 13.5, color: '#5a665e' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  rowLabel: { flex: 1, fontSize: 14.5, color: '#1c2420' },
  pressed: { opacity: 0.72 },

  toolbarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  selectAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  selectAllText: { fontSize: 13.5, fontWeight: '600', color: '#1c2420' },
  viewToggle: {
    flexDirection: 'row',
    backgroundColor: '#e9efeb',
    borderRadius: 10,
    padding: 3,
    gap: 2,
  },
  viewToggleBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  viewToggleActive: {
    backgroundColor: '#fff',
  },
  viewToggleText: { fontSize: 12.5, fontWeight: '600', color: '#5a665e' },
  viewToggleTextActive: { color: ACCENT, fontWeight: '700' },

  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#98a69d',
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    borderColor: ACCENT,
    backgroundColor: ACCENT,
  },
  checkboxMark: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '800',
    lineHeight: 15,
  },

  bulkBar: {
    backgroundColor: '#f1f7f4',
    borderWidth: 1,
    borderColor: '#bcd7c9',
    borderRadius: 14,
    padding: 12,
    gap: 8,
  },
  bulkHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bulkTitle: { fontSize: 14, fontWeight: '800', color: '#164d3b' },
  bulkClear: { fontSize: 13, fontWeight: '700', color: '#5a665e' },
  bulkGroupLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#4e6357',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  bulkActionWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  actionPill: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#c9d6ce',
    backgroundColor: '#fff',
  },
  actionPillText: { fontSize: 12.5, fontWeight: '700', color: '#1c2420' },
  actionPillAccent: { backgroundColor: ACCENT, borderColor: ACCENT },
  actionPillAccentText: { fontSize: 12.5, fontWeight: '700', color: '#fff' },
  actionPillSoft: { backgroundColor: '#e3efe9', borderColor: '#a8cfbd' },
  actionPillSoftText: { fontSize: 12.5, fontWeight: '700', color: '#15543e' },
  actionPillDanger: { backgroundColor: '#fff4f4', borderColor: '#f1bcbc' },
  actionPillDangerText: { fontSize: 12.5, fontWeight: '700', color: '#b42318' },

  gmailList: {
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#dce3de',
    overflow: 'hidden',
  },
  gmailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: '#fff',
  },
  gmailRowBorder: { borderTopWidth: 1, borderTopColor: '#edf1ee' },
  gmailRowSelected: { backgroundColor: '#f2f9f5' },
  gmailCheckHit: { paddingRight: 10, paddingVertical: 4 },
  gmailBody: { flex: 1, minWidth: 0, gap: 3 },
  gmailTopLine: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  gmailTitle: { flex: 1, fontSize: 14.5, fontWeight: '700', color: '#1c2420' },
  gmailMeta: { fontSize: 12.5, color: '#5a665e' },
  gmailChevronHit: { paddingLeft: 8, paddingVertical: 4 },
  gmailChevron: { fontSize: 20, color: '#8a9890', fontWeight: '600' },

  statusPill: {
    fontSize: 11,
    fontWeight: '700',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    overflow: 'hidden',
  },
  statusOpen: { backgroundColor: '#e3efe9', color: ACCENT },
  statusDraft: { backgroundColor: '#eef1ef', color: '#5a665e' },

  gridWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  gridCard: {
    width: '48.3%',
    backgroundColor: '#fff',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#dce3de',
    padding: 11,
    gap: 8,
  },
  gridCardSelected: {
    borderColor: ACCENT,
    backgroundColor: '#f2f9f5',
  },
  gridCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  gridCardBody: { gap: 4 },
  gridCardTitle: { fontSize: 14, fontWeight: '700', color: '#1c2420', lineHeight: 19 },
  gridCardMeta: { fontSize: 12, color: '#5a665e', lineHeight: 17 },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 20, 0.45)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontWeight: '800', color: '#1c2420' },
  modalBtns: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  modalCancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d0dad4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: { fontSize: 14.5, fontWeight: '700', color: '#3b4740' },

  exportBtns: { gap: 8 },
  exportRowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#d5dfd9',
    backgroundColor: '#fafcfb',
  },
  exportRowTitle: { fontSize: 14.5, fontWeight: '700', color: '#1c2420' },
  exportRowSub: { fontSize: 12, color: '#5a665e' },

  previewModal: { flex: 1, backgroundColor: '#f7f5f0' },
  previewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#dce3de',
    gap: 10,
  },
  previewTitle: { flex: 1, fontSize: 14.5, fontWeight: '700', color: '#1c2420' },
  previewCloseBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#eef3ef',
  },
  previewCloseText: { fontSize: 13.5, fontWeight: '700', color: '#1c2420' },
});

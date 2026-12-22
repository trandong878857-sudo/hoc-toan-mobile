import AsyncStorage from '@react-native-async-storage/async-storage';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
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
  errorMessage,
} from '../../components/ui';
import {
  deleteSolutionVideo,
  listSolutionVideosTeacher,
  resolveMediaUrl,
  saveSolutionVideo,
  type SolutionVideo,
} from '../../lib/api';
import { useAuth } from '../../lib/auth';

type VideoViewMode = 'row' | 'grid';
const VIEW_KEY = 'ht-mobile-videos-view-mode';

const KIND_LABELS: Record<SolutionVideo['kind'], string> = {
  lesson: 'Bài giảng SGK',
  solution: 'Chữa câu hỏi',
  exam_prep: 'Luyện đề',
  vact: 'ĐGNL / V-ACT',
};

export default function TeacherVideosMobileScreen() {
  const { teacherAuth } = useAuth();
  const queryClient = useQueryClient();
  const creds = teacherAuth?.creds ?? {};

  const [viewMode, setViewMode] = useState<VideoViewMode>('row');
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | SolutionVideo['kind']>('all');
  const [gradeFilter, setGradeFilter] = useState<'all' | '10' | '11' | '12'>('all');

  const [editing, setEditing] = useState<Partial<SolutionVideo> | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formUrl, setFormUrl] = useState('');
  const [formSummary, setFormSummary] = useState('');
  const [formKind, setFormKind] = useState<SolutionVideo['kind']>('solution');
  const [formVisibility, setFormVisibility] = useState<'public' | 'private'>('public');
  const [formBankQId, setFormBankQId] = useState('');

  useEffect(() => {
    void AsyncStorage.getItem(VIEW_KEY)
      .then((v) => {
        if (v === 'row' || v === 'grid') setViewMode(v);
      })
      .catch(() => undefined);
  }, []);

  const changeView = (next: VideoViewMode) => {
    setViewMode(next);
    void AsyncStorage.setItem(VIEW_KEY, next).catch(() => undefined);
  };

  const videosQuery = useQuery({
    queryKey: ['mobile-teacher-videos', teacherAuth?.kind],
    queryFn: ({ signal }) => listSolutionVideosTeacher(creds.teacherToken, signal),
    enabled: Boolean(teacherAuth),
  });

  const saveMut = useMutation({
    mutationFn: () =>
      saveSolutionVideo(creds, {
        id: editing?.id,
        title: formTitle.trim(),
        kind: formKind,
        summary: formSummary.trim(),
        visibility: formVisibility,
        videoUrl: formUrl.trim() || undefined,
        bankQuestionId: formBankQId.trim() ? Number(formBankQId.trim()) : null,
      }),
    onSuccess: async () => {
      setEditing(null);
      await queryClient.invalidateQueries({ queryKey: ['mobile-teacher-videos'] });
      Alert.alert('Đã lưu video', 'Kho video đã được cập nhật.');
    },
    onError: (err) => Alert.alert('Không lưu được video', errorMessage(err)),
  });

  const deleteMut = useMutation({
    mutationFn: (id: number) => deleteSolutionVideo(creds, id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['mobile-teacher-videos'] });
    },
    onError: (err) => Alert.alert('Không xóa được video', errorMessage(err)),
  });

  const openEditor = (v?: SolutionVideo) => {
    setEditing(v ?? {});
    setFormTitle(v?.title ?? '');
    setFormUrl(v?.url ?? '');
    setFormSummary(v?.summary ?? '');
    setFormKind(v?.kind ?? 'solution');
    setFormVisibility(v?.visibility ?? 'public');
    setFormBankQId(v?.bankQuestionId ? String(v.bankQuestionId) : '');
  };

  const openPreview = (v: SolutionVideo) => {
    const resolved = resolveMediaUrl(v.url);
    if (!resolved) {
      Alert.alert('Chưa có đường dẫn phát', 'Video này chưa có URL tệp phát.');
      return;
    }
    void Linking.openURL(resolved).catch(() =>
      Alert.alert('Không mở được trình phát', resolved),
    );
  };

  const confirmDelete = (v: SolutionVideo) => {
    Alert.alert('Xóa video này?', v.title, [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Xóa', style: 'destructive', onPress: () => deleteMut.mutate(v.id) },
    ]);
  };

  const allVideos = videosQuery.data?.videos ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allVideos.filter((v) => {
      if (kindFilter !== 'all' && v.kind !== kindFilter) return false;
      if (gradeFilter !== 'all' && !(v.grade ?? '').includes(gradeFilter)) return false;
      if (q) {
        const hay = `${v.title} ${v.lessonTitle ?? ''} ${v.track ?? ''} #${v.id} ${v.bankQuestionId ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allVideos, search, kindFilter, gradeFilter]);

  if (!teacherAuth) {
    return (
      <Screen header>
        <EmptyState message="Chưa đăng nhập giáo viên." />
      </Screen>
    );
  }

  return (
    <Screen
      header
      refreshing={videosQuery.isRefetching}
      onRefresh={() => {
        void videosQuery.refetch();
      }}
    >
      <View style={styles.topBar}>
        <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
          <Chip label="☰ Hàng ngang" active={viewMode === 'row'} onPress={() => changeView('row')} />
          <Chip label="⊞ Ô lưới" active={viewMode === 'grid'} onPress={() => changeView('grid')} />
        </View>
        <Chip label="＋ Thêm video" active onPress={() => openEditor()} />
      </View>

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder={`Tìm trong ${allVideos.length} video (tên bài, mã #ID, mã câu)…`}
        placeholderTextColor="#9aa39c"
        style={styles.search}
      />

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.chipRow}>
          <Chip label="Tất cả loại" active={kindFilter === 'all'} onPress={() => setKindFilter('all')} />
          {(['lesson', 'solution', 'exam_prep', 'vact'] as const).map((k) => (
            <Chip
              key={k}
              label={KIND_LABELS[k]}
              active={kindFilter === k}
              onPress={() => setKindFilter(k)}
            />
          ))}
        </View>
      </ScrollView>

      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.chipRow}>
          {(['all', '10', '11', '12'] as const).map((g) => (
            <Chip
              key={g}
              label={g === 'all' ? 'Mọi khối' : `Khối ${g}`}
              active={gradeFilter === g}
              onPress={() => setGradeFilter(g)}
            />
          ))}
        </View>
      </ScrollView>

      {videosQuery.isPending ? (
        <LoadingState />
      ) : videosQuery.isError ? (
        <ErrorState message={errorMessage(videosQuery.error)} onRetry={() => void videosQuery.refetch()} />
      ) : filtered.length === 0 ? (
        <EmptyState message="Không có video khớp bộ lọc hiện tại." />
      ) : viewMode === 'row' ? (
        <View style={{ gap: 6 }}>
          {filtered.map((v) => (
            <View key={v.id} style={styles.compactRow}>
              <Pressable style={{ flex: 1, gap: 2 }} onPress={() => openPreview(v)}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  🎬 #{v.id} · {v.title}
                </Text>
                <Text style={styles.rowMeta} numberOfLines={1}>
                  {[
                    KIND_LABELS[v.kind] ?? v.kind,
                    v.grade ? `K${v.grade}` : null,
                    v.bankQuestionId ? `Câu #${v.bankQuestionId}` : null,
                    v.visibility === 'private' ? '🔒 Riêng tư' : 'Công khai',
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Text>
              </Pressable>
              <Pressable style={styles.miniAct} onPress={() => openPreview(v)}>
                <Text style={styles.miniActText}>Phát</Text>
              </Pressable>
              <Pressable style={styles.miniAct} onPress={() => openEditor(v)}>
                <Text style={styles.miniActText}>Sửa</Text>
              </Pressable>
              <Pressable style={styles.miniDanger} onPress={() => confirmDelete(v)}>
                <Text style={styles.miniDangerText}>Xóa</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.gridWrap}>
          {filtered.map((v) => (
            <View key={v.id} style={styles.gridCol}>
              <Card onPress={() => openPreview(v)}>
                <Text style={styles.gridBadge}>
                  #{v.id} · {KIND_LABELS[v.kind] ?? v.kind}
                </Text>
                <Text style={styles.rowTitle} numberOfLines={2}>
                  {v.title}
                </Text>
                <Text style={styles.rowMeta} numberOfLines={1}>
                  {v.bankQuestionId ? `Gắn Câu #${v.bankQuestionId}` : v.lessonTitle ?? 'Chưa gắn câu'}
                </Text>
                <View style={styles.gridActions}>
                  <Pressable onPress={() => openEditor(v)}>
                    <Text style={styles.miniActText}>Sửa</Text>
                  </Pressable>
                  <Pressable onPress={() => confirmDelete(v)}>
                    <Text style={styles.miniDangerText}>Xóa</Text>
                  </Pressable>
                </View>
              </Card>
            </View>
          ))}
        </View>
      )}

      <Modal visible={Boolean(editing)} animationType="slide" onRequestClose={() => setEditing(null)}>
        <View style={styles.modalWrap}>
          <View style={styles.modalHead}>
            <Text style={styles.modalTitle}>
              {editing?.id ? `Sửa video #${editing.id}` : 'Thêm video mới'}
            </Text>
            <Pressable onPress={() => setEditing(null)}>
              <Text style={styles.closeBtn}>Đóng ✕</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
            <Field label="Tiêu đề video" required value={formTitle} onChangeText={setFormTitle} />
            <Field
              label="Đường dẫn video (MP4 / HLS / YouTube)"
              value={formUrl}
              onChangeText={setFormUrl}
              autoCapitalize="none"
            />
            <Field
              label="Mã câu hỏi Ngân hàng gắn kèm (tùy chọn)"
              value={formBankQId}
              onChangeText={setFormBankQId}
              keyboardType="numeric"
            />
            <Field
              label="Tóm tắt ngắn"
              value={formSummary}
              onChangeText={setFormSummary}
              multiline
            />
            <View style={styles.chipRow}>
              {(['solution', 'lesson', 'exam_prep', 'vact'] as const).map((k) => (
                <Chip
                  key={k}
                  label={KIND_LABELS[k]}
                  active={formKind === k}
                  onPress={() => setFormKind(k)}
                />
              ))}
            </View>
            <View style={styles.chipRow}>
              <Chip
                label="Công khai"
                active={formVisibility === 'public'}
                onPress={() => setFormVisibility('public')}
              />
              <Chip
                label="🔒 Riêng tư (chỉ học viên)"
                active={formVisibility === 'private'}
                onPress={() => setFormVisibility('private')}
              />
            </View>
            <PrimaryButton
              title={saveMut.isPending ? 'Đang lưu…' : 'Lưu video'}
              disabled={!formTitle.trim() || saveMut.isPending}
              onPress={() => saveMut.mutate()}
            />
          </ScrollView>
        </View>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  search: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#1c2420',
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#dfe5df',
    borderRadius: 10,
    paddingVertical: 9,
    paddingHorizontal: 11,
  },
  rowTitle: { fontSize: 14, fontWeight: '700', color: '#1c2420' },
  rowMeta: { fontSize: 12, color: '#5a665e' },
  miniAct: {
    borderWidth: 1,
    borderColor: '#c9d4ca',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  miniActText: { fontSize: 12, fontWeight: '700', color: ACCENT },
  miniDanger: {
    borderWidth: 1,
    borderColor: '#fecaca',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  miniDangerText: { fontSize: 12, fontWeight: '700', color: '#c0392b' },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridCol: { width: '48%' },
  gridBadge: { fontSize: 11, fontWeight: '800', color: ACCENT },
  gridActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  modalWrap: { flex: 1, backgroundColor: '#F4F5F3', padding: 16, paddingTop: 48, gap: 12 },
  modalHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#1c2420' },
  closeBtn: { fontSize: 15, fontWeight: '800', color: ACCENT },
});

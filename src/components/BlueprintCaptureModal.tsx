import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { parseClassroomBlueprintWithAi } from '../lib/api';
import { useAuth } from '../lib/auth';
import { queryKeys } from '../lib/queryKeys';
import { ACCENT, Chip, PrimaryButton, errorMessage } from './ui';

type BlueprintExamKind = 'KTTX' | 'GK1' | 'HK1' | 'GK2' | 'HK2' | 'THPT';

const KIND_OPTIONS: { value: BlueprintExamKind; label: string }[] = [
  { value: 'KTTX', label: 'KTTX 15p' },
  { value: 'GK1', label: 'Giữa kỳ I' },
  { value: 'HK1', label: 'Học kỳ I' },
  { value: 'GK2', label: 'Giữa kỳ II' },
  { value: 'HK2', label: 'Học kỳ II' },
  { value: 'THPT', label: 'TN THPT' },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  defaultExamKind?: BlueprintExamKind;
  defaultExamDate?: string;
  onSaved?: (summaryLine: string) => void;
};

export function BlueprintCaptureModal({
  visible,
  onClose,
  defaultExamKind = 'HK1',
  defaultExamDate = '',
  onSaved,
}: Props) {
  const { token, student } = useAuth();
  const queryClient = useQueryClient();

  const [examKind, setExamKind] = useState<BlueprintExamKind>(defaultExamKind);
  const [examDate, setExamDate] = useState(defaultExamDate);

  useEffect(() => {
    if (!visible) return;
    setExamKind(defaultExamKind);
    setExamDate(defaultExamDate);
  }, [visible, defaultExamKind, defaultExamDate]);
  const [textNote, setTextNote] = useState('');
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const pickImage = async (source: 'camera' | 'library') => {
    setErrorMsg(null);
    try {
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Cần quyền camera', 'Em hãy cấp quyền máy ảnh để chụp tờ đề cương nhé.');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          Alert.alert('Cần quyền thư viện ảnh', 'Em hãy cấp quyền chọn ảnh để tải ảnh Zalo đề cương.');
          return;
        }
      }
      const res =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              mediaTypes: ['images'],
              quality: 0.85,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              quality: 0.85,
            });
      if (res.canceled || !res.assets[0]?.uri) return;

      const manipulated = await ImageManipulator.manipulateAsync(
        res.assets[0].uri,
        [{ resize: { width: 1280 } }],
        {
          compress: 0.8,
          format: ImageManipulator.SaveFormat.JPEG,
          base64: true,
        },
      );
      if (!manipulated.base64) {
        setErrorMsg('Không đọc được dữ liệu ảnh. Em thử chọn lại nhé.');
        return;
      }
      setImageDataUrl(`data:image/jpeg;base64,${manipulated.base64}`);
    } catch (err) {
      setErrorMsg(errorMessage(err));
    }
  };

  const submitMut = useMutation({
    mutationFn: () =>
      parseClassroomBlueprintWithAi({
        sessionToken: token ?? undefined,
        imageDataUrl: imageDataUrl ?? undefined,
        textNote: textNote.trim() || undefined,
        examKind,
        examDate: /^\d{4}-\d{2}-\d{2}$/.test(examDate.trim()) ? examDate.trim() : undefined,
      }),
    retry: false,
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.studentTodayHub(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.studentReviewHub(student?.id) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
      setTextNote('');
      setImageDataUrl(null);
      setErrorMsg(null);
      onSaved?.(res.summaryLine);
      Alert.alert('Đã lưu cấu trúc đề cương', res.summaryLine);
      onClose();
    },
    onError: (err) => setErrorMsg(errorMessage(err)),
  });

  const handleSubmit = () => {
    setErrorMsg(null);
    if (!imageDataUrl && textNote.trim().length < 5) {
      setErrorMsg('Em hãy chụp/chọn ảnh đề cương hoặc dán tin nhắn giáo viên dặn (ít nhất 5 ký tự).');
      return;
    }
    submitMut.mutate();
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View style={styles.header}>
          <Text style={styles.title}>📸 Gửi cấu trúc bài thi {examKind}</Text>
          <Pressable onPress={onClose} hitSlop={10} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color="#141917" />
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Text style={styles.desc}>
            Chụp tờ đề cương ôn tập hoặc dán tin nhắn giáo viên gửi — hệ thống sẽ tự đọc phạm vi bài
            học, số câu từng phần và dựng đúng đề ôn vừa sức cho em.
          </Text>

          <Text style={styles.label}>Kỳ kiểm tra</Text>
          <View style={styles.chipRow}>
            {KIND_OPTIONS.map((opt) => (
              <Chip
                key={opt.value}
                label={opt.label}
                active={examKind === opt.value}
                onPress={() => setExamKind(opt.value)}
              />
            ))}
          </View>

          <Text style={styles.label}>Ngày thi (nếu giáo viên đã báo — YYYY-MM-DD)</Text>
          <TextInput
            style={styles.input}
            value={examDate}
            onChangeText={setExamDate}
            placeholder="Ví dụ: 2026-12-28 (để trống nếu chưa rõ)"
            placeholderTextColor="#8B9691"
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.label}>Ảnh tờ đề cương / ảnh chụp Zalo</Text>
          <View style={styles.photoBtnRow}>
            <Pressable
              style={styles.photoBtn}
              onPress={() => void pickImage('camera')}
              disabled={submitMut.isPending}
            >
              <Ionicons name="camera-outline" size={18} color={ACCENT} />
              <Text style={styles.photoBtnText}>Chụp ảnh</Text>
            </Pressable>
            <Pressable
              style={styles.photoBtn}
              onPress={() => void pickImage('library')}
              disabled={submitMut.isPending}
            >
              <Ionicons name="images-outline" size={18} color={ACCENT} />
              <Text style={styles.photoBtnText}>Chọn từ thư viện</Text>
            </Pressable>
          </View>

          {imageDataUrl ? (
            <View style={styles.previewWrap}>
              <Image source={{ uri: imageDataUrl }} style={styles.previewImg} resizeMode="contain" />
              <Pressable onPress={() => setImageDataUrl(null)} style={styles.removePhotoBtn}>
                <Text style={styles.removePhotoText}>Xóa ảnh</Text>
              </Pressable>
            </View>
          ) : null}

          <Text style={styles.label}>Hoặc dán tin nhắn giáo viên dặn</Text>
          <TextInput
            style={[styles.input, styles.textArea]}
            multiline
            numberOfLines={4}
            textAlignVertical="top"
            value={textNote}
            onChangeText={setTextNote}
            placeholder="Ví dụ: Thi HK1 ngày 28/12, 60 phút: 12 TN + 2 Đ/S + 4 TLN + 1 Tự luận về Hình không gian, phạm vi từ Bài 1 đến Bài 14..."
            placeholderTextColor="#8B9691"
          />

          {errorMsg ? <Text style={styles.error}>{errorMsg}</Text> : null}

          <PrimaryButton
            title={submitMut.isPending ? 'AI đang đọc cấu trúc…' : '✨ Phân tích & Lưu cấu trúc đề'}
            loading={submitMut.isPending}
            disabled={submitMut.isPending}
            onPress={handleSubmit}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F4F5F3' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 18 : 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E1E6E3',
    backgroundColor: '#FFFFFF',
  },
  title: { fontSize: 17, fontWeight: '700', color: '#141917' },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F1F5F3',
  },
  body: { padding: 16, gap: 12, paddingBottom: 40 },
  desc: { fontSize: 14, color: '#4B5550', lineHeight: 20 },
  label: { fontSize: 13, fontWeight: '700', color: '#141917', marginTop: 4 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
  textArea: { minHeight: 96 },
  photoBtnRow: { flexDirection: 'row', gap: 10 },
  photoBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: ACCENT,
    borderRadius: 10,
    paddingVertical: 11,
  },
  photoBtnText: { fontSize: 14, fontWeight: '700', color: ACCENT },
  previewWrap: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E1E6E3',
    padding: 8,
    gap: 8,
  },
  previewImg: { width: '100%', height: 180, borderRadius: 8, backgroundColor: '#F4F5F3' },
  removePhotoBtn: { alignSelf: 'flex-end', paddingHorizontal: 10, paddingVertical: 4 },
  removePhotoText: { fontSize: 13, fontWeight: '600', color: '#B42318' },
  error: { fontSize: 13, color: '#B42318', fontWeight: '600' },
});

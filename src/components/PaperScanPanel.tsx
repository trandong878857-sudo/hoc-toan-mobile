import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { adaptiveAnalyzePaperScan, type AdaptivePaperScanResponse } from '../lib/api';
import { useAuth } from '../lib/auth';
import { queryKeys } from '../lib/queryKeys';
import { ACCENT, Card, PrimaryButton, errorMessage } from './ui';

// Chấm bài làm trên giấy bằng ảnh (Vision AI):
// chụp hoặc chọn ảnh, thu nhỏ cạnh dài <= 1600px JPEG trên máy trước khi gửi.
export function PaperScanPanel() {
  const { token, student } = useAuth();
  const queryClient = useQueryClient();
  const [previewUri, setPreviewUri] = useState<string | null>(null);
  const [imageBase64, setImageBase64] = useState('');
  const [pickError, setPickError] = useState<string | null>(null);
  const [result, setResult] = useState<AdaptivePaperScanResponse | null>(null);

  const analyze = useMutation({
    mutationFn: () =>
      adaptiveAnalyzePaperScan({
        sessionToken: token as string,
        imageBase64,
        mimeType: 'image/jpeg',
      }),
    onSuccess: (data) => {
      setResult(data);
      void queryClient.invalidateQueries({ queryKey: ['adaptiveMastery', student?.id] });
      void queryClient.invalidateQueries({ queryKey: queryKeys.dashboard(student?.id) });
    },
  });

  if (!token) return null;

  const prepareAsset = async (asset: ImagePicker.ImagePickerAsset) => {
    const shortest = Math.min(asset.width ?? 0, asset.height ?? 0);
    if (shortest > 0 && shortest < 320) {
      throw new Error('Ảnh chụp hơi nhỏ/mờ (dưới 320px) — hệ thống chặn sớm để không tốn lượt chấm AI của em. Em giữ chắc tay chụp gần và đủ sáng nhé!');
    }
    const longest = Math.max(asset.width ?? 0, asset.height ?? 0);
    const actions =
      longest > 1600
        ? [
            asset.width >= asset.height
              ? { resize: { width: 1600 } }
              : { resize: { height: 1600 } },
          ]
        : [];
    const manipulated = await manipulateAsync(asset.uri, actions, {
      compress: 0.85,
      format: SaveFormat.JPEG,
      base64: true,
    });
    if (!manipulated.base64) {
      throw new Error('Không đọc được dữ liệu ảnh — em thử ảnh khác nhé.');
    }
    setPreviewUri(manipulated.uri);
    setImageBase64(manipulated.base64);
    setResult(null);
    setPickError(null);
  };

  const pickImage = async (source: 'camera' | 'library') => {
    try {
      setPickError(null);
      if (source === 'camera') {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          setPickError('Em cần cấp quyền máy ảnh để chụp bài làm trên giấy.');
          return;
        }
        const picked = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          quality: 0.9,
        });
        if (!picked.canceled && picked.assets[0]) {
          await prepareAsset(picked.assets[0]);
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          setPickError('Em cần cấp quyền thư viện ảnh để chọn ảnh bài làm.');
          return;
        }
        const picked = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.9,
        });
        if (!picked.canceled && picked.assets[0]) {
          await prepareAsset(picked.assets[0]);
        }
      }
    } catch (err) {
      setPickError(errorMessage(err));
    }
  };

  return (
    <Card>
      <Text style={styles.title}>Chấm bài giấy bằng ảnh</Text>
      <Text style={styles.sub}>
        Chụp bài làm trên giấy để hệ thống chấm từng câu, chỉ ra lỗi sai và cập nhật mức vững.
      </Text>

      <View style={styles.pickRow}>
        <Pressable style={styles.outlineBtn} onPress={() => void pickImage('camera')}>
          <Text style={styles.outlineBtnText}>Chụp ảnh bài làm</Text>
        </Pressable>
        <Pressable style={styles.outlineBtn} onPress={() => void pickImage('library')}>
          <Text style={styles.outlineBtnText}>Chọn từ thư viện</Text>
        </Pressable>
      </View>

      {previewUri ? (
        <Image source={{ uri: previewUri }} style={styles.preview} contentFit="contain" />
      ) : null}

      {imageBase64 ? (
        <PrimaryButton
          title={analyze.isPending ? 'Đang chấm bài…' : 'Chấm bài bằng AI'}
          loading={analyze.isPending}
          disabled={analyze.isPending}
          onPress={() => analyze.mutate()}
        />
      ) : null}

      {pickError ? <Text style={styles.error}>{pickError}</Text> : null}
      {analyze.isError ? <Text style={styles.error}>{errorMessage(analyze.error)}</Text> : null}

      {result ? (
        <View style={styles.resultBox}>
          <Text style={styles.summary}>{result.summary}</Text>
          <Text style={styles.meta}>
            Đã cập nhật mức vững cho {result.masteryUpdated} chuyên đề.
          </Text>
          {result.questions.map((q, idx) => (
            <View
              key={idx}
              style={[styles.qRow, q.isCorrect ? styles.qOk : styles.qErr]}
            >
              <Text style={styles.qHead}>
                Câu {idx + 1}: {q.isCorrect ? 'Đúng' : 'Chưa đúng'}
                {q.selectedOption ? ` (Em chọn ${q.selectedOption}` : ''}
                {!q.isCorrect && q.correctOption ? ` · Đáp án ${q.correctOption}` : ''}
                {q.selectedOption ? ')' : ''}
              </Text>
              {q.questionText ? <Text style={styles.qText}>{q.questionText}</Text> : null}
              {q.errorType ? <Text style={styles.qErrType}>Dạng lỗi: {q.errorType}</Text> : null}
              {q.feedback ? <Text style={styles.qFeedback}>{q.feedback}</Text> : null}
            </View>
          ))}
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: 16, fontWeight: '800', color: '#1a1a1a' },
  sub: { fontSize: 13, color: '#5a665e', lineHeight: 19 },
  pickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  outlineBtn: {
    borderWidth: 1,
    borderColor: ACCENT,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  outlineBtnText: { color: ACCENT, fontSize: 13, fontWeight: '700' },
  preview: {
    width: '100%',
    height: 200,
    borderRadius: 10,
    backgroundColor: '#f1f4f2',
  },
  error: { fontSize: 13, color: '#c0392b' },
  resultBox: { gap: 8, marginTop: 4 },
  summary: { fontSize: 14, fontWeight: '700', color: '#1a1a1a', lineHeight: 20 },
  meta: { fontSize: 12, color: ACCENT, fontWeight: '600' },
  qRow: {
    borderRadius: 10,
    padding: 10,
    gap: 3,
    borderWidth: 1,
  },
  qOk: { backgroundColor: '#f1faf5', borderColor: '#b7e1c9' },
  qErr: { backgroundColor: '#fff6f6', borderColor: '#efc0c0' },
  qHead: { fontSize: 13, fontWeight: '800', color: '#1a1a1a' },
  qText: { fontSize: 13, color: '#333' },
  qErrType: { fontSize: 12, color: '#9b1c1c', fontWeight: '600' },
  qFeedback: { fontSize: 13, color: '#2b3a32', lineHeight: 18 },
});

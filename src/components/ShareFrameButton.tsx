import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import {
  Alert,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getQuestionShareSlug, type SharedFrameType } from '../lib/api';
import { ACCENT } from './ui';

const BASE_ORIGIN = 'https://hocgihocdi.online';
const questionSlugCache = new Map<number, string | null>();

export interface ShareFrameButtonProps {
  type: SharedFrameType;
  slug?: string;
  questionId?: number;
  calc?: '580' | '880';
  title?: string;
  compact?: boolean;
  label?: string;
  disabled?: boolean;
}

export function ShareFrameButton({
  type,
  slug,
  questionId,
  calc,
  compact = false,
  label,
  disabled = false,
}: ShareFrameButtonProps) {
  const [busy, setBusy] = useState(false);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (disabled) return null;
  if (!slug && !(type === 'cau-hoi' && typeof questionId === 'number' && questionId > 0)) {
    return null;
  }

  const handleOpenSheet = async () => {
    if (busy) return;
    setBusy(true);
    try {
      let finalSlug = (slug ?? '').trim();
      if (!finalSlug && type === 'cau-hoi' && typeof questionId === 'number' && questionId > 0) {
        if (questionSlugCache.has(questionId)) {
          finalSlug = questionSlugCache.get(questionId) ?? '';
        } else {
          const res = await getQuestionShareSlug({ questionId, calc });
          const cached = res.shareable && res.slug ? res.slug : null;
          questionSlugCache.set(questionId, cached);
          finalSlug = cached ?? '';
        }
      }
      if (!finalSlug) {
        Alert.alert(
          'Không thể chia sẻ công khai',
          'Nội dung này thuộc đề nội bộ riêng tư chưa duyệt công khai.',
        );
        return;
      }
      const query = calc === '580' || calc === '880' ? `?calc=${calc}` : '';
      const url = `${BASE_ORIGIN}/s/${type}/${encodeURIComponent(finalSlug)}${query}`;
      setCopied(false);
      setSheetUrl(url);
    } catch {
      Alert.alert('Chưa tạo được đường link', 'Vui lòng thử lại sau giây lát.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!sheetUrl) return;
    try {
      await Clipboard.setStringAsync(sheetUrl);
      setCopied(true);
      setTimeout(() => {
        setSheetUrl(null);
        setCopied(false);
      }, 650);
    } catch {
      Alert.alert('Không sao chép được', 'Vui lòng thử lại.');
    }
  };

  const handleNativeShare = async () => {
    if (!sheetUrl) return;
    const url = sheetUrl;
    setSheetUrl(null);
    try {
      // CHỈ chia sẻ đúng đường link URL sạch (không dính tiêu đề/đề bài)
      await Share.share(Platform.OS === 'ios' ? { url } : { message: url });
    } catch {
      Alert.alert('Chưa chia sẻ được', 'Vui lòng thử lại sau giây lát.');
    }
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label || 'Chia sẻ đường link'}
        disabled={busy}
        onPress={() => void handleOpenSheet()}
        style={({ pressed }) => [
          styles.btn,
          compact && styles.btnCompact,
          pressed && styles.pressed,
        ]}
      >
        <Ionicons name="share-social-outline" size={compact ? 14 : 15} color={ACCENT} />
        <Text style={[styles.text, compact && styles.textCompact]}>
          {busy ? 'Đang tạo…' : label || 'Chia sẻ'}
        </Text>
      </Pressable>

      <Modal
        visible={Boolean(sheetUrl)}
        transparent
        animationType="fade"
        onRequestClose={() => setSheetUrl(null)}
      >
        <Pressable style={styles.backdrop} onPress={() => setSheetUrl(null)}>
          <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
            <View style={styles.sheetHandle} />
            <Text style={styles.sheetTitle}>Chia sẻ đường link</Text>
            {sheetUrl ? (
              <Text style={styles.urlPreview} numberOfLines={2} selectable>
                {sheetUrl}
              </Text>
            ) : null}

            <Pressable
              accessibilityRole="button"
              onPress={() => void handleCopyUrl()}
              style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}
            >
              <View style={styles.actionIconWrap}>
                <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={18} color={ACCENT} />
              </View>
              <View style={styles.actionBody}>
                <Text style={styles.actionTitle}>
                  {copied ? 'Đã sao chép đường link!' : 'Sao chép đường link'}
                </Text>
                <Text style={styles.actionSub}>Sao chép nhanh URL sạch để dán vào tin nhắn</Text>
              </View>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => void handleNativeShare()}
              style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}
            >
              <View style={styles.actionIconWrap}>
                <Ionicons name="paper-plane-outline" size={18} color={ACCENT} />
              </View>
              <View style={styles.actionBody}>
                <Text style={styles.actionTitle}>Chia sẻ qua Zalo / Ứng dụng</Text>
                <Text style={styles.actionSub}>Gửi trực tiếp đường link sạch tới bạn bè hoặc nhóm lớp</Text>
              </View>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              onPress={() => setSheetUrl(null)}
              style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}
            >
              <Text style={styles.cancelText}>Đóng</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#C5D8CE',
    backgroundColor: '#FFFFFF',
  },
  btnCompact: {
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  pressed: {
    opacity: 0.72,
  },
  text: {
    fontSize: 12.5,
    fontWeight: '700',
    color: ACCENT,
  },
  textCompact: {
    fontSize: 11.5,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 20, 0.48)',
    justifyContent: 'flex-end',
    padding: 12,
  },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 16,
    gap: 10,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: '#D0DBD5',
    marginBottom: 2,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#141917',
  },
  urlPreview: {
    fontSize: 12.5,
    color: '#4E5D55',
    backgroundColor: '#F3F7F4',
    borderWidth: 1,
    borderColor: '#DDE7E1',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#DCE6E0',
    backgroundColor: '#F8FBF9',
  },
  actionIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#E5F2EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionBody: {
    flex: 1,
    gap: 2,
  },
  actionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#141917',
  },
  actionSub: {
    fontSize: 12,
    color: '#5B6961',
  },
  cancelBtn: {
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: '#EEF2EF',
    marginTop: 2,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#34413A',
  },
});

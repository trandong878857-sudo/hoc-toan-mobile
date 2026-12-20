import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Alert, Pressable, Share, StyleSheet, Text } from 'react-native';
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
  title,
  compact = false,
  label,
  disabled = false,
}: ShareFrameButtonProps) {
  const [busy, setBusy] = useState(false);

  if (disabled) return null;
  if (!slug && !(type === 'cau-hoi' && typeof questionId === 'number' && questionId > 0)) {
    return null;
  }

  const handleShare = async () => {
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
      const cleanTitle = (title || 'Học Gì Học Đi — Toán THPT').trim();
      await Share.share({
        title: cleanTitle,
        message: `${cleanTitle}\n${url}`,
        url,
      });
    } catch {
      Alert.alert('Chưa chia sẻ được', 'Vui lòng thử lại sau giây lát.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label || 'Chia sẻ khung nội dung'}
      disabled={busy}
      onPress={() => void handleShare()}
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
});

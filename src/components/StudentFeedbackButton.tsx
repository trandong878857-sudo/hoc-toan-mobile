import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import {
  Alert,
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
import {
  submitStudentFeedback,
  type FeedbackCategory,
  type FeedbackTargetKind,
} from '../lib/api';
import { useAuth } from '../lib/auth';
import { ACCENT, Chip, PrimaryButton, errorMessage } from './ui';

const CATEGORY_OPTIONS: { value: FeedbackCategory; label: string }[] = [
  { value: 'wrong_answer', label: 'Sai đáp án' },
  { value: 'tex_display', label: 'Lỗi công thức' },
  { value: 'video_issue', label: 'Lỗi video' },
  { value: 'feature_idea', label: 'Góp ý tính năng' },
  { value: 'other', label: 'Khác' },
];

export interface StudentFeedbackButtonProps {
  targetKind?: FeedbackTargetKind;
  targetId?: number | null;
  defaultCategory?: FeedbackCategory;
  pageUrl?: string;
  label?: string;
  compact?: boolean;
  variant?: 'pill' | 'card';
}

export function StudentFeedbackButton({
  targetKind = 'app',
  targetId = null,
  defaultCategory,
  pageUrl = '',
  label = '🚩 Báo lỗi / Góp ý',
  compact = false,
  variant = 'pill',
}: StudentFeedbackButtonProps) {
  const { token } = useAuth();
  const initialCategory: FeedbackCategory =
    defaultCategory ??
    (targetKind === 'solution_video' || targetKind === 'casio_skill'
      ? 'video_issue'
      : targetKind === 'bank_question' || targetKind === 'library_question'
        ? 'wrong_answer'
        : 'feature_idea');

  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<FeedbackCategory>(initialCategory);
  const [message, setMessage] = useState('');

  const sendMut = useMutation({
    mutationFn: () =>
      submitStudentFeedback({
        sessionToken: token ?? undefined,
        category,
        targetKind,
        targetId: targetId ?? null,
        pageUrl,
        message: message.trim(),
      }),
    retry: false,
    onSuccess: () => {
      setMessage('');
      setOpen(false);
      Alert.alert(
        'Đã nhận phản hồi',
        'Cảm ơn em đã báo lỗi / góp ý! Đội ngũ sẽ kiểm tra và cập nhật sớm nhất.',
      );
    },
    onError: (err) => Alert.alert('Chưa gửi được phản hồi', errorMessage(err)),
  });

  if (!token) return null;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => {
          setCategory(initialCategory);
          setOpen(true);
        }}
        style={({ pressed }) => [
          variant === 'card'
            ? styles.cardBtn
            : [styles.pillBtn, compact && styles.pillBtnCompact],
          pressed && styles.pressed,
        ]}
      >
        <Text
          style={[
            variant === 'card'
              ? styles.cardBtnText
              : [styles.pillBtnText, compact && styles.pillBtnTextCompact],
          ]}
        >
          {label}
        </Text>
      </Pressable>

      <Modal
        visible={open}
        transparent
        animationType="fade"
        onRequestClose={() => setOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.backdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.dialog}>
            <View style={styles.headerRow}>
              <Text style={styles.title}>🚩 Báo lỗi / Góp ý</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={8}>
                <Text style={styles.closeText}>Đóng</Text>
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10 }}>
              <Text style={styles.sub}>Chọn loại phản hồi:</Text>
              <View style={styles.chipRow}>
                {CATEGORY_OPTIONS.map((opt) => (
                  <Chip
                    key={opt.value}
                    label={opt.label}
                    active={category === opt.value}
                    onPress={() => setCategory(opt.value)}
                  />
                ))}
              </View>
              <Text style={styles.sub}>Mô tả ngắn chỗ chưa đúng hoặc góp ý của em:</Text>
              <TextInput
                style={styles.input}
                multiline
                numberOfLines={4}
                maxLength={1000}
                textAlignVertical="top"
                value={message}
                onChangeText={setMessage}
                placeholder="Ví dụ: Đáp án câu này nên là B vì…, hoặc công thức bị lỗi hiển thị ở bước 2…"
                placeholderTextColor="#8B9691"
              />
              <PrimaryButton
                title={sendMut.isPending ? 'Đang gửi…' : 'Gửi phản hồi'}
                loading={sendMut.isPending}
                disabled={sendMut.isPending || message.trim().length < 4}
                onPress={() => sendMut.mutate()}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pillBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#D6DFD9',
    backgroundColor: '#F8FAF9',
  },
  pillBtnCompact: {
    paddingHorizontal: 9,
    paddingVertical: 4.5,
  },
  pillBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#4B5B53',
  },
  pillBtnTextCompact: {
    fontSize: 11.5,
  },
  cardBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D8E2DC',
    borderRadius: 12,
    paddingVertical: 13,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  cardBtnText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: ACCENT,
  },
  pressed: { opacity: 0.75 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 20, 0.5)',
    justifyContent: 'center',
    padding: 16,
  },
  dialog: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    gap: 10,
    maxHeight: '82%',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  title: { fontSize: 16, fontWeight: '800', color: '#141917' },
  closeText: { fontSize: 14, fontWeight: '700', color: '#5A665E' },
  sub: { fontSize: 13, fontWeight: '700', color: '#33413A' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  input: {
    minHeight: 92,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD9D2',
    backgroundColor: '#F9FBFA',
    padding: 10,
    fontSize: 14,
    color: '#141917',
  },
});

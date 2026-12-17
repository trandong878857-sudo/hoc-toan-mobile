import React, { Fragment, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
  type TextInputKeyPressEvent,
} from 'react-native';
import { ACCENT } from './PrimaryButton';

export type OtpSixDigitsInputProps = {
  value: string;
  onChangeText: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  error?: boolean;
  autoFocus?: boolean;
};

const SLOT_COUNT = 6;

export function extractOtpDigits(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, SLOT_COUNT);
}

/**
 * Cụm 6 ô nhập mã xác thực OTP tối giản trên React Native:
 * - Tự co giãn theo useWindowDimensions() để nhịp "3 ô – · – 3 ô" luôn nằm gọn trên 1 hàng kể cả màn 320px.
 * - Hỗ trợ dán mã có khoảng trắng/gạch ngang ("482 915", "482-915"), iOS oneTimeCode & Android sms-otp.
 * - Tự động gọi onComplete 1 lần khi đủ 6 số hợp lệ (có chốt chống gọi lặp nếu mã sai).
 */
export function OtpSixDigitsInput({
  value,
  onChangeText,
  onComplete,
  disabled = false,
  error = false,
  autoFocus = false,
}: OtpSixDigitsInputProps) {
  const { width } = useWindowDimensions();
  const cleanValue = extractOtpDigits(value);
  const slots = Array.from({ length: SLOT_COUNT }, (_, idx) => cleanValue[idx] ?? '');
  const inputRefs = useRef<(React.ComponentRef<typeof TextInput> | null)[]>([]);
  const [focusedIdx, setFocusedIdx] = useState<number | null>(null);
  const lastCompletedRef = useRef<string>('');
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const shakeAnim = useRef(new Animated.Value(0)).current;

  // Tính toán kích thước ô vừa khít 1 hàng kể cả màn hình 320px (padding ngang + gap + separator)
  const gap = width < 360 ? 5 : 8;
  const sepWidth = width < 360 ? 12 : 16;
  const available = Math.max(240, width - 72 - gap * 6 - sepWidth);
  const boxWidth = Math.max(34, Math.min(46, Math.floor(available / SLOT_COUNT)));
  const boxHeight = Math.max(44, Math.min(54, Math.round(boxWidth * 1.18)));

  useEffect(() => {
    if (!autoFocus || disabled) return;
    const idx = Math.min(cleanValue.length, SLOT_COUNT - 1);
    const t = setTimeout(() => {
      inputRefs.current[idx]?.focus();
    }, 120);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);

  useEffect(() => {
    if (!error) return;
    shakeAnim.setValue(0);
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: -6, duration: 45, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -4, duration: 55, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0, duration: 55, useNativeDriver: true }),
    ]).start();
  }, [error, shakeAnim]);

  useEffect(() => {
    if (cleanValue.length < SLOT_COUNT) {
      lastCompletedRef.current = '';
      return;
    }
    if (disabled || !onCompleteRef.current) return;
    if (lastCompletedRef.current === cleanValue) return;
    lastCompletedRef.current = cleanValue;
    onCompleteRef.current(cleanValue);
  }, [cleanValue, disabled]);

  const focusBox = (idx: number) => {
    const target = Math.max(0, Math.min(SLOT_COUNT - 1, idx));
    inputRefs.current[target]?.focus();
  };

  const handleChange = (index: number, raw: string) => {
    if (disabled) return;
    const digits = raw.replace(/\D/g, '');
    if (!digits) {
      const next = [...slots];
      next[index] = '';
      onChangeText(next.join(''));
      return;
    }
    if (digits.length > 1) {
      const origin = digits.length >= 4 ? 0 : index;
      const next = [...slots];
      for (let i = 0; i < digits.length && origin + i < SLOT_COUNT; i += 1) {
        next[origin + i] = digits[i]!;
      }
      const joined = next.join('').slice(0, SLOT_COUNT);
      onChangeText(joined);
      focusBox(Math.min(SLOT_COUNT - 1, origin + digits.length));
      return;
    }
    const next = [...slots];
    next[index] = digits[0]!;
    onChangeText(next.join(''));
    if (index < SLOT_COUNT - 1) focusBox(index + 1);
  };

  const handleKeyPress = (index: number, e: TextInputKeyPressEvent) => {
    if (disabled) return;
    if (e.nativeEvent.key === 'Backspace') {
      if (!slots[index] && index > 0) {
        const next = [...slots];
        next[index - 1] = '';
        onChangeText(next.join(''));
        focusBox(index - 1);
      }
    }
  };

  return (
    <Animated.View
      style={[
        styles.row,
        { gap, transform: [{ translateX: shakeAnim }] },
        disabled && styles.rowDisabled,
      ]}
      accessibilityRole="none"
    >
      {slots.map((digit, index) => {
        const focused = focusedIdx === index;
        const filled = digit.length === 1;
        return (
          <Fragment key={index}>
            {index === 3 ? (
              <Text style={[styles.separator, { width: sepWidth }]} accessible={false}>
                ·
              </Text>
            ) : null}
            <TextInput
              ref={(el) => {
                inputRefs.current[index] = el;
              }}
              value={digit}
              editable={!disabled}
              keyboardType="number-pad"
              returnKeyType={index === SLOT_COUNT - 1 ? 'done' : 'next'}
              maxLength={SLOT_COUNT}
              textContentType={Platform.OS === 'ios' ? 'oneTimeCode' : undefined}
              autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
              selectTextOnFocus
              accessibilityLabel={`Chữ số thứ ${index + 1} của mã 6 số`}
              onFocus={() => setFocusedIdx(index)}
              onBlur={() => setFocusedIdx((cur) => (cur === index ? null : cur))}
              onChangeText={(text) => handleChange(index, text)}
              onKeyPress={(e) => handleKeyPress(index, e)}
              style={[
                styles.box,
                { width: boxWidth, height: boxHeight },
                filled && styles.boxFilled,
                focused && styles.boxFocused,
                error && styles.boxError,
              ]}
            />
          </Fragment>
        );
      })}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingVertical: 4,
  },
  rowDisabled: {
    opacity: 0.58,
  },
  separator: {
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '700',
    color: '#7a877f',
  },
  box: {
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#cfd8d1',
    backgroundColor: '#ffffff',
    color: '#1c2420',
    fontSize: 21,
    fontWeight: '800',
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
    padding: 0,
  },
  boxFilled: {
    backgroundColor: '#f1f8f4',
    borderColor: '#5da68a',
  },
  boxFocused: {
    borderColor: ACCENT,
    borderWidth: 2,
    transform: [{ translateY: -1 }],
  },
  boxError: {
    borderColor: '#c0392b',
    backgroundColor: '#fdf3f2',
  },
});

import { Fragment, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  Animated,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputKeyPressEvent,
} from 'react-native';
import { ACCENT } from './PrimaryButton';

export interface OtpSixDigitsInputProps {
  value: string;
  onChange: (next: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  hasError?: boolean;
  autoFocus?: boolean;
  ariaLabel?: string;
}

const digitsOf = (raw: string) => raw.replace(/\D/g, '');
const toCells = (raw: string) => {
  const digits = digitsOf(raw).slice(0, 6).split('');
  return Array.from({ length: 6 }, (_, i) => digits[i] ?? '');
};

// Cụm 6 ô nhập mã xác thực dùng chung các màn OTP mobile, đồng bộ trải
// nghiệm với web: dán/tự điền rải đều 6 ô, Backspace lùi xóa ô trước,
// đủ 6 số tự xác thực một lần cho mỗi mã (chốt chống gọi lặp khi sai).
export function OtpSixDigitsInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
  autoFocus = false,
  ariaLabel = 'Mã xác thực 6 số',
}: OtpSixDigitsInputProps) {
  const [cells, setCells] = useState<string[]>(() => toCells(value));
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [errorFor, setErrorFor] = useState<string | null>(null);
  const inputRefs = useRef<Array<ComponentRef<typeof TextInput> | null>>([]);
  const lastSubmittedCodeRef = useRef<string | null>(null);
  const cellsRef = useRef(cells);
  cellsRef.current = cells;
  const shake = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const external = digitsOf(value).slice(0, 6);
    if (external !== cellsRef.current.join('')) {
      setCells(toCells(external));
      if (!external) lastSubmittedCodeRef.current = null;
    }
  }, [value]);

  useEffect(() => {
    if (hasError && value.length === 6) {
      setErrorFor(value);
      Animated.sequence([
        Animated.timing(shake, { toValue: -4, duration: 55, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 4, duration: 70, useNativeDriver: true }),
        Animated.timing(shake, { toValue: -2, duration: 50, useNativeDriver: true }),
        Animated.timing(shake, { toValue: 0, duration: 45, useNativeDriver: true }),
      ]).start();
    }
    if (!hasError) setErrorFor(null);
  }, [hasError, value, shake]);

  useEffect(() => {
    if (autoFocus && !disabled) inputRefs.current[0]?.focus();
    // Chỉ tự focus lần đầu hiện cụm ô.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showError = hasError && errorFor !== null && errorFor === cells.join('');

  const focusCell = (index: number) => {
    inputRefs.current[Math.max(0, Math.min(5, index))]?.focus();
  };

  const commit = (next: string[], focusIndex?: number) => {
    setCells(next);
    cellsRef.current = next;
    const code = next.join('');
    onChange(code);
    if (focusIndex !== undefined) focusCell(focusIndex);
    if (code.length === 6 && next.every(Boolean) && lastSubmittedCodeRef.current !== code) {
      lastSubmittedCodeRef.current = code;
      onComplete?.(code);
    }
  };

  const handleChangeText = (index: number, raw: string) => {
    const digits = digitsOf(raw);
    if (digits.length > 1) {
      // Dán hoặc tự điền cả chuỗi vào một ô: đủ 6 số điền trọn từ đầu,
      // ít hơn thì rải từ ô đang đứng sang các ô kế tiếp.
      if (digits.length >= 6) {
        commit(toCells(digits), 5);
      } else {
        const next = [...cellsRef.current];
        digits
          .slice(0, 6 - index)
          .split('')
          .forEach((digit, offset) => {
            next[index + offset] = digit;
          });
        commit(next, Math.min(5, index + digits.length - 1));
      }
      return;
    }
    if (digits.length === 1) {
      const next = [...cellsRef.current];
      next[index] = digits;
      commit(next, index + 1);
      return;
    }
    if (cellsRef.current[index]) {
      const next = [...cellsRef.current];
      next[index] = '';
      commit(next);
    }
  };

  const handleKeyPress = (
    index: number,
    event: TextInputKeyPressEvent,
  ) => {
    if (event.nativeEvent.key !== 'Backspace') return;
    if (!cellsRef.current[index] && index > 0) {
      const next = [...cellsRef.current];
      next[index - 1] = '';
      commit(next, index - 1);
    }
  };

  const handleFocus = (index: number) => {
    const firstEmpty = cellsRef.current.findIndex((cell) => !cell);
    if (firstEmpty !== -1 && index > firstEmpty && !cellsRef.current[index]) {
      focusCell(firstEmpty);
      return;
    }
    setFocusedIndex(index);
  };

  return (
    <Animated.View
      style={[styles.row, disabled && styles.disabled, { transform: [{ translateX: shake }] }]}
      accessibilityLabel={ariaLabel}
    >
      {cells.map((cell, index) => (
        <Fragment key={index}>
          {index === 3 ? (
            <Text style={styles.separator} accessibilityElementsHidden>
              ·
            </Text>
          ) : null}
          <TextInput
            ref={(el) => {
              inputRefs.current[index] = el;
            }}
            style={[
              styles.input,
              cell ? styles.inputFilled : null,
              focusedIndex === index ? styles.inputFocused : null,
              showError ? styles.inputError : null,
            ]}
            value={cell}
            editable={!disabled}
            keyboardType="number-pad"
            autoComplete={index === 0 ? 'one-time-code' : 'off'}
            textContentType={index === 0 ? 'oneTimeCode' : 'none'}
            autoCapitalize="none"
            autoCorrect={false}
            selectTextOnFocus
            accessibilityLabel={`Chữ số thứ ${index + 1} của mã xác thực 6 số`}
            onChangeText={(text) => handleChangeText(index, text)}
            onKeyPress={(event) => handleKeyPress(index, event)}
            onFocus={() => handleFocus(index)}
            onBlur={() =>
              setFocusedIndex((current) => (current === index ? null : current))
            }
          />
        </Fragment>
      ))}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  disabled: { opacity: 0.6 },
  separator: { color: '#5a665e', fontSize: 20, fontWeight: '700' },
  input: {
    flex: 1,
    maxWidth: 46,
    height: 54,
    padding: 0,
    textAlign: 'center',
    fontSize: 22,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    color: '#17211b',
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: '#c9d4ca',
    borderRadius: 12,
  },
  inputFilled: { backgroundColor: '#eef5f1', borderColor: '#7fae9c' },
  inputFocused: { borderColor: ACCENT, transform: [{ translateY: -1 }] },
  inputError: { borderColor: '#B3261E' },
});

import { themeTokensV605 } from "../lib/themeTokensV605";
import React, { Fragment, useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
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
  const hiddenInputRef = useRef<React.ComponentRef<typeof TextInput> | null>(null);
  const [focused, setFocused] = useState(false);
  const lastCompletedRef = useRef<string>('');
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const shakeAnim = useRef(new Animated.Value(0)).current;

  const gap = width < 360 ? 5 : 8;
  const sepWidth = width < 360 ? 12 : 16;
  const available = Math.max(240, width - 72 - gap * 6 - sepWidth);
  const boxWidth = Math.max(34, Math.min(46, Math.floor(available / SLOT_COUNT)));
  const boxHeight = Math.max(44, Math.min(54, Math.round(boxWidth * 1.18)));

  useEffect(() => {
    if (!autoFocus || disabled) return;
    const t = setTimeout(() => { hiddenInputRef.current?.focus(); }, 120);
    return () => clearTimeout(t);
  }, [autoFocus, disabled]);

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

  const activeSlotIdx = Math.min(cleanValue.length, SLOT_COUNT - 1);

  return (
    <Pressable
      disabled={disabled}
      onPress={() => hiddenInputRef.current?.focus()}
      accessibilityRole="button"
      accessibilityLabel="Nhập mã xác thực gồm 6 chữ số"
    >
      <Animated.View
        style={[styles.row, { gap, transform: [{ translateX: shakeAnim }] }, disabled && styles.rowDisabled]}
      >
        {slots.map((digit, index) => {
          const isCurrent = focused && index === activeSlotIdx;
          const filled = digit.length === 1;
          return (
            <Fragment key={index}>
              {index === 3 ? (
                <Text style={[styles.separator, { width: sepWidth }]} accessible={false}>
                  ·
                </Text>
              ) : null}
              <View
                style={[
                  styles.box,
                  { width: boxWidth, height: boxHeight },
                  filled && styles.boxFilled,
                  isCurrent && styles.boxFocused,
                  error && styles.boxError,
                ]}
              >
                <Text style={styles.digitText}>{digit}</Text>
              </View>
            </Fragment>
          );
        })}
        <TextInput
          ref={hiddenInputRef}
          value={cleanValue}
          editable={!disabled}
          keyboardType="number-pad"
          returnKeyType="done"
          maxLength={SLOT_COUNT}
          caretHidden
          contextMenuHidden={false}
          textContentType={Platform.OS === 'ios' ? 'oneTimeCode' : undefined}
          autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChangeText={(raw) => { if (!disabled) onChangeText(extractOtpDigits(raw)); }}
          style={styles.hiddenOverlayInput}
        />
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%', paddingVertical: 4, position: 'relative' },
  rowDisabled: { opacity: 0.58 },
  separator: { textAlign: 'center', fontSize: 22, fontWeight: '700', color: '#7a877f' },
  box: {
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: '#cfd8d1',
    backgroundColor: themeTokensV605.bgSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  digitText: { color: '#1c2420', fontSize: 21, fontWeight: '800', textAlign: 'center', fontVariant: ['tabular-nums'] },
  boxFilled: { backgroundColor: themeTokensV605.bgSurface, borderColor: '#5da68a' },
  boxFocused: { borderColor: ACCENT, borderWidth: 2, transform: [{ translateY: -1 }] },
  boxError: { borderColor: '#c0392b', backgroundColor: themeTokensV605.bgSurface },
  hiddenOverlayInput: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, opacity: 0.02, color: 'transparent', backgroundColor: 'transparent' },
});

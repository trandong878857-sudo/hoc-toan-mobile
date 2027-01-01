import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native'; export const ACCENT = '#0B6B4F'; type Props = { title: string;
  onPress: () => void; disabled?: boolean; loading?: boolean; }; export function PrimaryButton({ title, onPress, disabled, loading }: Props) {
  const isDisabled = Boolean(disabled || loading); return (<Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: Boolean(loading) }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, loading ? styles.loading : disabled && styles.disabled, pressed && !isDisabled && styles.pressed,]}
    >
      {loading ? <ActivityIndicator color="#fff" size="small" /> : null}
      <Text style={styles.text}>{title}</Text>
    </Pressable>); }
const styles = StyleSheet.create({ button: { backgroundColor: ACCENT, borderRadius: 10, paddingVertical: 13, paddingHorizontal: 16, alignItems: 'center',
    justifyContent: 'center', flexDirection: 'row', gap: 8, }, disabled: { opacity: 0.45 }, loading: { opacity: 0.85 }, pressed: { opacity: 0.85 },
  text: { color: '#fff', fontSize: 16, fontWeight: '700' }, });

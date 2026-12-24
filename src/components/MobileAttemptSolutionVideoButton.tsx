import { formatInlineTexForNativeText } from './MobileInlineMathTitle';
import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Alert, Linking, Pressable, StyleSheet, Text } from 'react-native';
import { resolveSolutionStreamUrlMobile } from '../lib/todaySyncApi';
import { ACCENT } from './ui';

export function MobileAttemptSolutionVideoButton({
  solutionVideo,
}: {
  solutionVideo?: {
    videoId: number;
    title: string;
    streamUrl: string;
    inheritedFromOriginal?: boolean;
  } | null;
}) {
  if (!solutionVideo) return null;

  const handleOpen = () => {
    if (solutionVideo.videoId > 0) {
      try {
        router.push(`/(app)/video/${solutionVideo.videoId}` as never);
        return;
      } catch {
        // Fallback sang URL ký bảo mật nếu route video chưa khớp
      }
    }
    const resolved = resolveSolutionStreamUrlMobile(solutionVideo.streamUrl);
    if (!resolved) {
      Alert.alert('Chưa mở được video', 'Đường dẫn video đang được cập nhật.');
      return;
    }
    void Linking.openURL(resolved).catch(() =>
      Alert.alert('Không mở được trình phát video', resolved),
    );
  };

  return (
    <Pressable style={styles.btn} onPress={handleOpen}>
      <Ionicons name="play-circle" size={18} color="#fff" />
      <Text style={styles.txt} numberOfLines={1}>
        {solutionVideo.inheritedFromOriginal
          ? `🎬 Video phương pháp câu tương tự: ${formatInlineTexForNativeText(solutionVideo.title)}`
          : `🎬 Xem video thầy chữa câu này`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: ACCENT,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
    marginTop: 6,
    alignSelf: 'flex-start',
  },
  txt: { color: '#fff', fontSize: 13, fontWeight: '700', flexShrink: 1 },
});

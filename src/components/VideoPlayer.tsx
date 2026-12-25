// Trình phát video: MP4/WebM (URL ký hết hạn 3600s) phát bằng expo-video,
// lỗi phát thì xin URL mới đúng 1 lần rồi phát tiếp từ vị trí cũ;
// YouTube/Vimeo nhúng bằng WebView.
import { useVideoPlayer, VideoView } from 'expo-video';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { resolveMediaUrl } from '../lib/api';

export type VideoPlayerHandle = {
  pauseAndGetTime: () => number;
  getCurrentTime: () => number;
};

type Props = {
  url: string | null;
  /** Xin URL ký mới khi URL cũ hết hạn; trả null nếu không lấy được. */
  onRefreshUrl?: () => Promise<string | null>;
  onFirstPlay?: () => void;
  onEnded?: () => void;
  onTimeUpdate?: (sec: number, durationSec?: number) => void;
  seekToSec?: number | null;
  resumeSec?: number;
};

function embedUrl(url: string): string | null {
  const yt = /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/.exec(url);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}?playsinline=1&rel=0`;
  const vm = /vimeo\.com\/(\d+)/.exec(url);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}

export const VideoPlayer = forwardRef<VideoPlayerHandle, Props>(function VideoPlayer(
  { url, onRefreshUrl, onFirstPlay, onEnded, onTimeUpdate, seekToSec, resumeSec },
  ref,
) {
  const resolved = resolveMediaUrl(url);
  const embed = resolved ? embedUrl(resolved) : null;
  const [source, setSource] = useState<string | null>(embed ? null : resolved);
  const refreshedRef = useRef(false);
  const playedRef = useRef(false);
  const resumeAtRef = useRef(0);

  const [prevResolved, setPrevResolved] = useState(resolved);
  if (prevResolved !== resolved) {
    setPrevResolved(resolved);
    setSource(embed ? null : resolved);
  }
  useEffect(() => {
    refreshedRef.current = false;
    playedRef.current = false;
    resumeAtRef.current = typeof resumeSec === 'number' && resumeSec > 0 ? resumeSec : 0;
  }, [resolved, resumeSec]);

  const player = useVideoPlayer(source, (p) => {
    p.timeUpdateEventInterval = 1;
  });

  useEffect(() => {
    if (typeof seekToSec === 'number' && Number.isFinite(seekToSec) && seekToSec >= 0) {
      try {
        player.currentTime = seekToSec;
      } catch {
        // ignore seek before ready
      }
    }
  }, [player, seekToSec]);

  useImperativeHandle(
    ref,
    () => ({
      pauseAndGetTime: () => {
        try {
          player.pause();
        } catch {
          // ignore
        }
        return Math.max(0, Math.floor(player.currentTime || 0));
      },
      getCurrentTime: () => Math.max(0, Math.floor(player.currentTime || 0)),
    }),
    [player],
  );

  useEffect(() => {
    if (!source) return;
    const statusSub = player.addListener('statusChange', ({ status, error }) => {
      if (status === 'readyToPlay' && resumeAtRef.current > 0) {
        player.currentTime = resumeAtRef.current;
        resumeAtRef.current = 0;
        player.play();
      }
      if (status === 'error' && error && !refreshedRef.current && onRefreshUrl) {
        refreshedRef.current = true;
        resumeAtRef.current = player.currentTime || 0;
        void onRefreshUrl().then((fresh) => {
          const next = resolveMediaUrl(fresh);
          if (next) setSource(next);
        });
      }
    });
    const playingSub = player.addListener('playingChange', ({ isPlaying }) => {
      if (isPlaying && !playedRef.current) {
        playedRef.current = true;
        onFirstPlay?.();
      }
    });
    const timeSub = player.addListener('timeUpdate', ({ currentTime }) => {
      const dur = Number.isFinite(player.duration) && player.duration > 0 ? Math.floor(player.duration) : 0;
      onTimeUpdate?.(Math.max(0, Math.floor(currentTime || 0)), dur);
    });
    const endSub = player.addListener('playToEnd', () => onEnded?.());
    return () => {
      statusSub.remove();
      playingSub.remove();
      timeSub.remove();
      endSub.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, source]);

  if (!resolved) {
    return (
      <View style={[styles.box, styles.empty]}>
        <Text style={styles.emptyText}>Chưa có video.</Text>
      </View>
    );
  }
  if (embed) {
    return (
      <View style={styles.box}>
        <WebView
          source={{ uri: embed }}
          allowsFullscreenVideo
          javaScriptEnabled
          style={styles.fill}
          onLoadEnd={() => {
            if (!playedRef.current) {
              playedRef.current = true;
              onFirstPlay?.();
            }
          }}
        />
      </View>
    );
  }
  return (
    <View style={styles.box}>
      <VideoView
        player={player}
        style={styles.fill}
        nativeControls
        contentFit="contain"
        fullscreenOptions={{ enable: true }}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  box: {
    width: '100%',
    aspectRatio: 16 / 9,
    backgroundColor: '#000',
    borderRadius: 12,
    overflow: 'hidden',
  },
  fill: { flex: 1 },
  empty: { backgroundColor: '#e7ece7', alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: '#5a665e', fontSize: 15 },
});

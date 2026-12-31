// Trình phát video: MP4/WebM (URL ký hết hạn 3600s) phát bằng expo-video,
// lỗi phát thì xin URL mới đúng 1 lần rồi phát tiếp từ vị trí cũ;
// YouTube/Vimeo nhúng bằng WebView.
import Ionicons from '@expo/vector-icons/Ionicons';
import { useVideoPlayer, VideoView } from 'expo-video';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { resolveMediaUrl } from '../lib/api';
import {
  enterVideoFullscreenOrientation,
  exitVideoFullscreenOrientation,
} from '../lib/videoFullscreenOrientation';

const PLAYBACK_SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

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
  hideSpeedControl?: boolean;
};

function embedUrl(url: string): string | null {
  const yt = /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/.exec(url);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}?playsinline=1&rel=0`;
  const vm = /vimeo\.com\/(\d+)/.exec(url);
  if (vm) return `https://player.vimeo.com/video/${vm[1]}`;
  return null;
}

export const VideoPlayer = forwardRef<VideoPlayerHandle, Props>(function VideoPlayer(
  { url, onRefreshUrl, onFirstPlay, onEnded, onTimeUpdate, seekToSec, resumeSec, hideSpeedControl = false },
  ref,
) {
  const normalizedRawUrl = (() => {
    const s = String(url ?? '').trim();
    const dm =
      s.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]{20,64})/i) ||
      s.match(/drive\.google\.com\/(?:open|uc)\?[^#]*\bid=([A-Za-z0-9_-]{20,64})/i);
    return dm?.[1] ? `/api/media/drive-mp4/${dm[1]}` : url;
  })();
  const resolved = resolveMediaUrl(normalizedRawUrl);
  const embed = resolved ? embedUrl(resolved) : null;
  const [source, setSource] = useState<string | null>(embed ? null : resolved);
  const [speed, setSpeed] = useState<number>(1);
  const [loadError, setLoadError] = useState<boolean>(false);
  const videoViewRef = useRef<VideoView | null>(null);
  const refreshedRef = useRef(false);
  const playedRef = useRef(false);
  const resumeAtRef = useRef(0);
  const inFullscreenRef = useRef(false);

  useEffect(() => {
    return () => {
      if (inFullscreenRef.current) {
        inFullscreenRef.current = false;
        void exitVideoFullscreenOrientation();
      }
    };
  }, []);

  const [prevResolved, setPrevResolved] = useState(resolved);
  if (prevResolved !== resolved) {
    setPrevResolved(resolved);
    setSource(embed ? null : resolved);
    setLoadError(false);
  }
  useEffect(() => {
    refreshedRef.current = false;
    playedRef.current = false;
    resumeAtRef.current = typeof resumeSec === 'number' && resumeSec > 0 ? resumeSec : 0;
  }, [resolved, resumeSec]);

  const player = useVideoPlayer(source, (p) => {
    p.timeUpdateEventInterval = 1;
    p.preservesPitch = true;
    p.playbackRate = speed;
  });

  useEffect(() => {
    try {
      player.preservesPitch = true;
      player.playbackRate = speed;
    } catch {
      // ignore before player ready
    }
  }, [player, speed]);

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
      if (status === 'readyToPlay') {
        setLoadError(false);
        try {
          player.preservesPitch = true;
          player.playbackRate = speed;
        } catch {
          // ignore
        }
        if (resumeAtRef.current > 0) {
          player.currentTime = resumeAtRef.current;
          resumeAtRef.current = 0;
          player.play();
        }
      }
      if (status === 'error' && error) {
        if (!refreshedRef.current && onRefreshUrl) {
          refreshedRef.current = true;
          resumeAtRef.current = player.currentTime || 0;
          void onRefreshUrl()
            .then((fresh) => {
              const next = resolveMediaUrl(fresh);
              if (next) {
                setSource(next);
              } else {
                setLoadError(true);
              }
            })
            .catch(() => setLoadError(true));
        } else {
          setLoadError(true);
        }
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

  const handleCycleSpeed = () => {
    const idx = PLAYBACK_SPEEDS.indexOf(speed as (typeof PLAYBACK_SPEEDS)[number]);
    const next = PLAYBACK_SPEEDS[(idx + 1) % PLAYBACK_SPEEDS.length] ?? 1;
    setSpeed(next);
  };

  const handleFullscreen = () => {
    inFullscreenRef.current = true;
    void enterVideoFullscreenOrientation();
    void videoViewRef.current?.enterFullscreen().catch(() => {
      inFullscreenRef.current = false;
      void exitVideoFullscreenOrientation();
    });
  };

  const handleFullscreenEnter = () => {
    inFullscreenRef.current = true;
    void enterVideoFullscreenOrientation();
  };

  const handleFullscreenExit = () => {
    inFullscreenRef.current = false;
    void exitVideoFullscreenOrientation();
  };

  const handleRetry = () => {
    setLoadError(false);
    refreshedRef.current = false;
    if (onRefreshUrl) {
      void onRefreshUrl()
        .then((fresh) => {
          const next = resolveMediaUrl(fresh) ?? source;
          if (next) {
            setSource(next);
            void player.replaceAsync(next).catch(() => setLoadError(true));
          }
        })
        .catch(() => {
          if (source) void player.replaceAsync(source).catch(() => setLoadError(true));
        });
    } else if (source) {
      void player.replaceAsync(source).catch(() => setLoadError(true));
    }
  };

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
    <View style={styles.shell}>
      <View style={styles.box}>
        {loadError ? (
          <View style={styles.errorBox}>
            <Ionicons name="cloud-offline-outline" size={26} color="#FCA5A5" />
            <Text style={styles.errorTitle}>Không tải được video lúc này</Text>
            <Text style={styles.errorSub}>Kiểm tra mạng Wi-Fi / 4G rồi bấm thử tải lại.</Text>
            <Pressable style={styles.retryBtn} onPress={handleRetry}>
              <Text style={styles.retryBtnText}>↻ Tải lại video</Text>
            </Pressable>
          </View>
        ) : (
          <VideoView
            ref={videoViewRef}
            player={player}
            style={styles.fill}
            nativeControls
            contentFit="contain"
            fullscreenOptions={{ enable: true, orientation: 'landscape', autoExitOnRotate: false }}
            onFullscreenEnter={handleFullscreenEnter}
            onFullscreenExit={handleFullscreenExit}
          />
        )}
      </View>
      {!hideSpeedControl ? (
        <View style={styles.controlBar}>
          <Pressable
            style={styles.controlChip}
            onPress={handleCycleSpeed}
            accessibilityRole="button"
            accessibilityLabel="Đổi tốc độ phát video"
          >
            <Ionicons name="speedometer-outline" size={14} color="#0B6B4F" />
            <Text style={styles.controlChipText}>Tốc độ {speed}×</Text>
          </Pressable>
          <Pressable
            style={[styles.controlChip, styles.fullscreenChip]}
            onPress={handleFullscreen}
            accessibilityRole="button"
            accessibilityLabel="Xem toàn màn hình"
          >
            <Ionicons name="expand-outline" size={14} color="#FFFFFF" />
            <Text style={styles.fullscreenChipText}>Toàn màn hình</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  shell: {
    width: '100%',
    gap: 8,
  },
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
  controlBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  controlChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#E6F4EC',
    borderWidth: 1,
    borderColor: '#A9D3BC',
  },
  controlChipText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0B6B4F',
  },
  fullscreenChip: {
    backgroundColor: '#0B6B4F',
    borderColor: '#0B6B4F',
  },
  fullscreenChipText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    gap: 6,
    backgroundColor: '#111827',
  },
  errorTitle: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
    textAlign: 'center',
  },
  errorSub: {
    color: '#CBD5E1',
    fontSize: 12,
    textAlign: 'center',
  },
  retryBtn: {
    marginTop: 4,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#0B6B4F',
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
  },
});

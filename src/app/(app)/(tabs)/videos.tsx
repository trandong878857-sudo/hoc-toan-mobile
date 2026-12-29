import Ionicons from '@expo/vector-icons/Ionicons';
import {
  MobileInlineMathTitle,
  formatInlineTexForNativeText,
} from '../../../components/MobileInlineMathTitle';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, useFocusEffect } from 'expo-router';
import { StatusBar as ExpoStatusBar } from 'expo-status-bar';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  Alert,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Share,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { StudentFeedbackButton } from '../../../components/StudentFeedbackButton';
import { StudentPlusModal } from '../../../components/StudentPlusModal';
import TrangNguyenAvatar from '../../../components/TrangNguyenAvatar';
import { ACCENT, LoadingState, errorMessage } from '../../../components/ui';
import {
  deleteVideoComment,
  getStudentVideoFeed,
  listVideoComments,
  postVideoComment,
  resolveMediaUrl,
  toggleStudentFeedVideoMark,
  unlockCasioSkillForToday,
  type FeedVideoItem,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import { highlightCasioKeys, openCasioSheet, type CasioModel } from '../../../lib/casioControl';
import {
  enterVideoFullscreenOrientation,
  exitVideoFullscreenOrientation,
} from '../../../lib/videoFullscreenOrientation';

const PREFERRED_MODEL_KEY = 'ht_preferred_casio_model_v1';
const VIEWABILITY_CONFIG = { itemVisiblePercentThreshold: 65 };

function syncVideoPlayerState(
  player: ReturnType<typeof useVideoPlayer>,
  muted: boolean,
  shouldPlay: boolean,
) {
  player.muted = muted;
  if (shouldPlay) player.play();
  else player.pause();
}

function ytEmbed(url: string): string | null {
  const m = /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/.exec(url);
  return m ? `https://www.youtube.com/embed/${m[1]}?playsinline=1&rel=0&autoplay=1` : null;
}

function ActiveDirectVideo({
  uri,
  active,
  muted,
  paused,
  videoViewRef,
  onTogglePause,
  onFullscreenEnter,
  onFullscreenExit,
}: {
  uri: string;
  active: boolean;
  muted: boolean;
  paused: boolean;
  videoViewRef: RefObject<VideoView | null>;
  onTogglePause: () => void;
  onFullscreenEnter: () => void;
  onFullscreenExit: () => void;
}) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = true;
    p.muted = muted;
  });

  useEffect(() => {
    try {
      syncVideoPlayerState(player, muted, active && !paused);
    } catch {
      // ignore
    }
  }, [player, active, muted, paused]);

  // Chủ động dừng phát khi unmount để không bao giờ rò âm thanh trên máy Android yếu
  useEffect(() => {
    return () => {
      try {
        player.pause();
      } catch {
        // ignore
      }
    };
  }, [player]);

  return (
    <Pressable style={styles.mediaFill} onPress={onTogglePause}>
      <VideoView
        ref={videoViewRef}
        player={player}
        style={styles.mediaFill}
        contentFit="contain"
        nativeControls={false}
        fullscreenOptions={{ enable: true, orientation: 'landscape', autoExitOnRotate: false }}
        onFullscreenEnter={onFullscreenEnter}
        onFullscreenExit={onFullscreenExit}
      />
      {paused ? (
        <View style={styles.pauseOverlay} pointerEvents="none">
          <View style={styles.pauseCircle}>
            <Ionicons name="play" size={32} color="#FFFFFF" />
          </View>
        </View>
      ) : null}
    </Pressable>
  );
}

function VideoFeedSlide({
  item,
  stageHeight,
  isCurrent,
  isFullscreenPinned,
  model,
  muted,
  paused,
  remainingUnlocks,
  unlockPending,
  onTogglePause,
  onToggleMute,
  onSwitchModel,
  onUnlock,
  onOpenPlus,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onShare,
  onRequestFullscreen,
  onRequestFullscreenFailed,
  onFullscreenEnter,
  onFullscreenExit,
}: {
  item: FeedVideoItem;
  stageHeight: number;
  isCurrent: boolean;
  isFullscreenPinned: boolean;
  model: CasioModel;
  muted: boolean;
  paused: boolean;
  remainingUnlocks: number;
  unlockPending: boolean;
  onTogglePause: () => void;
  onToggleMute: () => void;
  onSwitchModel: () => void;
  onUnlock: (slug: string) => void;
  onOpenPlus: () => void;
  onToggleLike: (item: FeedVideoItem) => void;
  onToggleSave: (item: FeedVideoItem) => void;
  onOpenComments: (item: FeedVideoItem) => void;
  onShare: (item: FeedVideoItem) => void;
  onRequestFullscreen: (slideKey: string) => void;
  onRequestFullscreenFailed: (slideKey: string) => void;
  onFullscreenEnter: (slideKey: string) => void;
  onFullscreenExit: (slideKey: string) => void;
}) {
  const videoViewRef = useRef<VideoView | null>(null);
  const rawUrl =
    item.category === 'calculator'
      ? model === '580'
        ? item.video580Url || item.video880Url
        : item.video880Url || item.video580Url
      : item.videoUrl;
  const resolvedUrl = resolveMediaUrl(rawUrl);
  const yt = resolvedUrl ? ytEmbed(resolvedUrl) : null;
  const activeKeys =
    item.category === 'calculator'
      ? model === '580'
        ? item.keys580.length
          ? item.keys580
          : item.keys880
        : item.keys880.length
          ? item.keys880
          : item.keys580
      : [];

  return (
    <View style={[styles.slide, { height: stageHeight }]}>
      {/* Tầng trên: khung phát video sạch, tuyệt đối không có chữ hay nút phủ đè lên nội dung bài giảng */}
      <View style={styles.mediaStage}>
        {item.locked ? (
          <View style={styles.lockedWrap}>
            <Text style={styles.reasonPill}>⚡ Chuyên đề Thực chiến Plus</Text>
            <MobileInlineMathTitle text={item.title} style={styles.lockedTitle} numberOfLines={3} />
            <Text style={styles.lockedSub}>
              {typeof item.subtitle === 'string'
                ? formatInlineTexForNativeText(item.subtitle)
                : item.subtitle}
            </Text>
            {remainingUnlocks > 0 && item.slug ? (
              <Pressable
                style={styles.unlockBtn}
                disabled={unlockPending}
                onPress={() => onUnlock(item.slug)}
              >
                <Text style={styles.unlockBtnText}>
                  {unlockPending
                    ? 'Đang mở…'
                    : `🎁 Mở miễn phí hôm nay (còn ${remainingUnlocks})`}
                </Text>
              </Pressable>
            ) : null}
            <Pressable style={styles.plusBtn} onPress={onOpenPlus}>
              <Text style={styles.plusBtnText}>⚡ Mở khóa với Học Tốt Plus</Text>
            </Pressable>
          </View>
        ) : (!isCurrent && !isFullscreenPinned) || !resolvedUrl ? (
          <View style={styles.placeholderWrap}>
            <Ionicons name="play-circle-outline" size={44} color="#94A3B8" />
            <MobileInlineMathTitle
              text={item.title}
              style={styles.placeholderTitle}
              numberOfLines={2}
            />
          </View>
        ) : yt ? (
          <WebView
            source={{ uri: yt }}
            style={styles.mediaFill}
            allowsInlineMediaPlayback
            allowsFullscreenVideo
            mediaPlaybackRequiresUserAction={false}
          />
        ) : (
          <ActiveDirectVideo
            key={`${item.key}-${resolvedUrl}`}
            uri={resolvedUrl}
            active={isCurrent || isFullscreenPinned}
            muted={muted}
            paused={paused}
            videoViewRef={videoViewRef}
            onTogglePause={onTogglePause}
            onFullscreenEnter={() => onFullscreenEnter(item.key)}
            onFullscreenExit={() => onFullscreenExit(item.key)}
          />
        )}
      </View>

      {/* Tầng chân dưới tách riêng: hàng chip + tiêu đề MobileInlineMathTitle + nút tương tác */}
      <View style={styles.bottomDock}>
        <View style={styles.chipsRow}>
          <Text style={styles.reasonPill}>{item.reasonTag}</Text>
          {item.category === 'calculator' && !item.locked ? (
            <>
              <Pressable style={styles.modelChip} onPress={onSwitchModel}>
                <Text style={styles.modelChipText}>
                  {model === '580' ? 'fx-580VN X ⇄ 880' : 'fx-880BTG ⇄ 580'}
                </Text>
              </Pressable>
              <Pressable
                style={styles.modelChip}
                onPress={() => {
                  if (activeKeys.length > 0) {
                    highlightCasioKeys(activeKeys, { model, label: item.title });
                  } else {
                    openCasioSheet({ model });
                  }
                }}
              >
                <Text style={styles.modelChipText}>🧮 Bấm thử</Text>
              </Pressable>
            </>
          ) : null}
          {!item.locked && resolvedUrl && !yt ? (
            <>
              <Pressable style={styles.modelChip} onPress={onToggleMute}>
                <Text style={styles.modelChipText}>{muted ? '🔇' : '🔊'}</Text>
              </Pressable>
              <Pressable
                style={styles.modelChip}
                onPress={() => {
                  onRequestFullscreen(item.key);
                  void videoViewRef.current
                    ?.enterFullscreen()
                    .catch(() => onRequestFullscreenFailed(item.key));
                }}
              >
                <Text style={styles.modelChipText}>⛶ Toàn màn hình</Text>
              </Pressable>
            </>
          ) : null}
        </View>

        <MobileInlineMathTitle text={item.title} style={styles.slideTitle} numberOfLines={2} />
        {item.subtitle ? (
          <MobileInlineMathTitle text={item.subtitle} style={styles.slideSub} numberOfLines={1} />
        ) : null}

        <View style={styles.actionsRow}>
          <Pressable
            style={[styles.actionPill, item.liked && styles.actionPillLiked]}
            onPress={() => onToggleLike(item)}
          >
            <Ionicons
              name={item.liked ? 'heart' : 'heart-outline'}
              size={17}
              color={item.liked ? '#F87171' : '#FFFFFF'}
            />
            <Text style={styles.actionPillText}>{item.likeCount}</Text>
          </Pressable>

          <Pressable
            style={[styles.actionPill, item.saved && styles.actionPillSaved]}
            onPress={() => onToggleSave(item)}
          >
            <Ionicons
              name={item.saved ? 'bookmark' : 'bookmark-outline'}
              size={16}
              color={item.saved ? '#FBBF24' : '#FFFFFF'}
            />
            <Text style={styles.actionPillText}>{item.saved ? 'Đã lưu' : 'Lưu'}</Text>
          </Pressable>

          <Pressable style={styles.actionPill} onPress={() => onOpenComments(item)}>
            <Ionicons name="chatbubble-ellipses-outline" size={16} color="#FFFFFF" />
            <Text style={styles.actionPillText}>{item.commentCount}</Text>
          </Pressable>

          <Pressable style={styles.actionPill} onPress={() => onShare(item)}>
            <Ionicons name="arrow-redo-outline" size={16} color="#FFFFFF" />
            <Text style={styles.actionPillText}>Chia sẻ</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function CommentsSheetModal({
  item,
  token,
  onClose,
  onCountDelta,
}: {
  item: FeedVideoItem | null;
  token: string;
  onClose: () => void;
  onCountDelta: (delta: number) => void;
}) {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const targetKind: 'casio_skill' | 'solution_video' =
    item?.targetKind === 'casio_skill' ? 'casio_skill' : 'solution_video';
  const targetId = item?.targetId ?? 0;

  const commentsQuery = useQuery({
    queryKey: ['mobile-video-comments', targetKind, targetId],
    queryFn: ({ signal }) =>
      listVideoComments({ sessionToken: token, targetKind, targetId, limit: 80 }, signal),
    enabled: Boolean(item && targetId > 0 && token),
  });

  const postMut = useMutation({
    mutationFn: () =>
      postVideoComment({
        sessionToken: token,
        targetKind,
        targetId,
        content: text.trim(),
      }),
    onSuccess: async () => {
      setText('');
      onCountDelta(1);
      await queryClient.invalidateQueries({ queryKey: ['mobile-video-comments', targetKind, targetId] });
    },
    onError: (err) => Alert.alert('Chưa gửi được', errorMessage(err)),
  });

  const delMut = useMutation({
    mutationFn: (commentId: number) => deleteVideoComment({ sessionToken: token, commentId }),
    onSuccess: async () => {
      onCountDelta(-1);
      await queryClient.invalidateQueries({ queryKey: ['mobile-video-comments', targetKind, targetId] });
    },
    onError: (err) => Alert.alert('Chưa xóa được', errorMessage(err)),
  });

  const comments = commentsQuery.data?.comments ?? [];

  return (
    <Modal visible={Boolean(item)} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.sheetBackdrop}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.sheetCard}
        >
          <View style={styles.sheetHeader}>
            <View style={{ flex: 1 }}>
              <Text style={styles.sheetTitle}>💬 Bình luận &amp; Hỏi đáp ({comments.length})</Text>
              <Text style={styles.sheetSub} numberOfLines={1}>
                {typeof item?.title === 'string' ? formatInlineTexForNativeText(item?.title) : item?.title}
              </Text>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {item ? (
                <StudentFeedbackButton
                  targetKind={targetKind}
                  targetId={targetId}
                  defaultCategory="video_issue"
                  label="🚩 Báo lỗi"
                  compact
                />
              ) : null}
              <Pressable onPress={onClose} hitSlop={10}>
                <Ionicons name="close" size={22} color="#141917" />
              </Pressable>
            </View>
          </View>

          <FlatList
            data={comments}
            keyExtractor={(c) => String(c.id)}
            contentContainerStyle={styles.commentsList}
            ListEmptyComponent={
              <Text style={styles.commentsEmpty}>
                {commentsQuery.isPending
                  ? 'Đang tải bình luận…'
                  : 'Chưa có bình luận nào — em có thể hỏi chỗ chưa hiểu hoặc góp ý ngay bên dưới!'}
              </Text>
            }
            renderItem={({ item: c }) => (
              <View style={[styles.commentBox, c.authorRole !== 'student' && styles.commentBoxStaff]}>
                <View style={styles.commentHead}>
                  <Text style={styles.commentAuthor}>
                    {c.authorName}
                    {c.authorRole === 'admin' ? ' · Admin' : c.authorRole === 'teacher' ? ' · GV' : ''}
                  </Text>
                  {c.canDelete ? (
                    <Pressable onPress={() => delMut.mutate(c.id)} hitSlop={8}>
                      <Text style={styles.commentDel}>Xóa</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Text style={styles.commentBody}>{c.content}</Text>
              </View>
            )}
          />

          <View style={styles.composerRow}>
            <TextInput
              style={styles.composerInput}
              value={text}
              onChangeText={setText}
              placeholder="Hỏi chỗ chưa hiểu hoặc góp ý…"
              placeholderTextColor="#8B9691"
              maxLength={1200}
            />
            <Pressable
              style={[styles.composerSend, (!text.trim() || postMut.isPending) && { opacity: 0.5 }]}
              disabled={!text.trim() || postMut.isPending}
              onPress={() => postMut.mutate()}
            >
              <Text style={styles.composerSendText}>{postMut.isPending ? '…' : 'Gửi'}</Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

export default function VideosScreen() {
  const { token } = useAuth();
  const [isFocused, setIsFocused] = useState(true);
  const queryClient = useQueryClient();

  const [category, setCategory] = useState<'calculator' | 'lesson'>('calculator');
  const [savedOnly, setSavedOnly] = useState(false);
  const [model, setModelState] = useState<CasioModel>('580');
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [appActive, setAppActive] = useState(true);
  const [stageHeight, setStageHeight] = useState(560);
  const [activeIndex, setActiveIndex] = useState(0);
  const [fullscreenKey, setFullscreenKey] = useState<string | null>(null);
  const [commentItem, setCommentItem] = useState<FeedVideoItem | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const [plusReason, setPlusReason] = useState<string | undefined>(undefined);
  const [localPatch, setLocalPatch] = useState<
    Record<string, Partial<Pick<FeedVideoItem, 'liked' | 'saved' | 'likeCount' | 'commentCount'>>>
  >({});

  const listRef = useRef<FlatList<FeedVideoItem> | null>(null);
  const watchedKeysRef = useRef<Set<string>>(new Set());
  const fullscreenKeyRef = useRef<string | null>(null);
  const activeIndexRef = useRef<number>(0);
  const stageHeightRef = useRef<number>(560);
  const freezeViewabilityUntilRef = useRef<number>(0);

  useEffect(() => {
    activeIndexRef.current = activeIndex;
  }, [activeIndex]);

  useEffect(() => {
    stageHeightRef.current = stageHeight;
  }, [stageHeight]);

  useFocusEffect(
    useCallback(() => {
      setIsFocused(true);
      const legacyBar = RNStatusBar as typeof RNStatusBar & {
        setBackgroundColor?: (color: string, animated?: boolean) => void;
        setTranslucent?: (translucent: boolean) => void;
      };
      RNStatusBar.setBarStyle('light-content', true);
      if (Platform.OS === 'android') {
        try {
          legacyBar.setBackgroundColor?.('#000000', true);
          legacyBar.setTranslucent?.(false);
        } catch {
          // Ignore on Android 15+ edge-to-edge where backgroundColor is managed by system bar
        }
      }
      return () => {
        setIsFocused(false);
        if (fullscreenKeyRef.current) {
          fullscreenKeyRef.current = null;
          setFullscreenKey(null);
          void exitVideoFullscreenOrientation();
        }
        RNStatusBar.setBarStyle('dark-content', true);
        if (Platform.OS === 'android') {
          try {
            legacyBar.setBackgroundColor?.('#F4F5F3', true);
          } catch {
            // ignore
          }
        }
      };
    }, []),
  );

  // Tự tạm dừng ngay khi học sinh ẩn app / khóa màn hình (chống rò tiếng ngầm)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      setAppActive(state === 'active');
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    void AsyncStorage.getItem(PREFERRED_MODEL_KEY)
      .then((val) => {
        if (val === '580' || val === '880') setModelState(val);
      })
      .catch(() => {});
  }, []);

  const setModel = (next: CasioModel) => {
    setModelState(next);
    void AsyncStorage.setItem(PREFERRED_MODEL_KEY, next).catch(() => {});
  };

  const feedQuery = useInfiniteQuery({
    queryKey: ['mobile-student-video-feed', category, savedOnly, token ?? ''],
    queryFn: ({ pageParam, signal }) =>
      getStudentVideoFeed(
        {
          sessionToken: token ?? undefined,
          category,
          savedOnly,
          cursor: pageParam,
          limit: 10,
        },
        signal,
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(token),
  });

  const rawItems = useMemo(
    () => feedQuery.data?.pages.flatMap((p) => p.items) ?? [],
    [feedQuery.data],
  );
  const items = useMemo(
    () =>
      rawItems.map((it) => {
        const p = localPatch[it.key];
        return p ? { ...it, ...p } : it;
      }),
    [rawItems, localPatch],
  );
  const remainingUnlocks = feedQuery.data?.pages[0]?.remainingFreeUnlocksToday ?? 0;

  const markMut = useMutation({
    mutationFn: (vars: {
      item: FeedVideoItem;
      liked?: boolean;
      saved?: boolean;
      markWatched?: boolean;
    }) =>
      toggleStudentFeedVideoMark({
        sessionToken: token ?? undefined,
        targetKind: vars.item.targetKind,
        targetId: vars.item.targetId,
        liked: vars.liked,
        saved: vars.saved,
        markWatched: vars.markWatched,
      }),
    onSuccess: (res, vars) => {
      setLocalPatch((prev) => ({
        ...prev,
        [vars.item.key]: {
          ...prev[vars.item.key],
          liked: res.liked,
          saved: res.saved,
          likeCount: res.likeCount,
        },
      }));
    },
  });
  const markVideo = markMut.mutate;

  // Đánh dấu đã xem sau 3 giây dừng ở clip để feed cá nhân hóa chính xác hơn
  useEffect(() => {
    const currentItem = items[activeIndex];
    if (!isFocused || !appActive || !currentItem || currentItem.locked) return;
    if (watchedKeysRef.current.has(currentItem.key)) return;
    const timer = setTimeout(() => {
      watchedKeysRef.current.add(currentItem.key);
      markVideo({ item: currentItem, markWatched: true });
    }, 3000);
    return () => clearTimeout(timer);
  }, [activeIndex, appActive, isFocused, items, markVideo]);

  const unlockMut = useMutation({
    mutationFn: (code: string) =>
      unlockCasioSkillForToday({ sessionToken: token ?? undefined, code }),
    onSuccess: (res) => {
      if (res.unlocked) {
        Alert.alert('Đã mở bài hôm nay!', 'Em có thể xem trọn video và bấm thử ngay bây giờ.');
        void queryClient.invalidateQueries({ queryKey: ['mobile-student-video-feed'] });
      } else {
        setPlusReason('Hôm nay em đã dùng hết lượt mở thử miễn phí.');
        setPlusOpen(true);
      }
    },
    onError: (err) => {
      const msg = errorMessage(err);
      if (/Plus|hết/i.test(msg)) {
        setPlusReason(msg);
        setPlusOpen(true);
      } else {
        Alert.alert('Chưa mở khóa được', msg);
      }
    },
  });

  const resetFeedPosition = useCallback(() => {
    setActiveIndex(0);
    setPaused(false);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  const handleRequestFullscreen = (slideKey: string) => {
    fullscreenKeyRef.current = slideKey;
    setFullscreenKey(slideKey);
    void enterVideoFullscreenOrientation();
  };

  const handleRequestFullscreenFailed = (slideKey: string) => {
    if (fullscreenKeyRef.current === slideKey) {
      fullscreenKeyRef.current = null;
      setFullscreenKey(null);
      void exitVideoFullscreenOrientation();
    }
  };

  const handleFullscreenEnter = (slideKey: string) => {
    fullscreenKeyRef.current = slideKey;
    setFullscreenKey(slideKey);
    void enterVideoFullscreenOrientation();
  };

  const handleFullscreenExit = (slideKey: string) => {
    if (fullscreenKeyRef.current === slideKey || fullscreenKeyRef.current !== null) {
      fullscreenKeyRef.current = null;
      setFullscreenKey(null);
    }
    freezeViewabilityUntilRef.current = Date.now() + 450;
    void exitVideoFullscreenOrientation();
    setTimeout(() => {
      if (fullscreenKeyRef.current) return;
      const idx = activeIndexRef.current;
      const h = stageHeightRef.current;
      if (idx >= 0 && h > 200) {
        try {
          listRef.current?.scrollToOffset({ offset: h * idx, animated: false });
        } catch {
          // ignore
        }
      }
    }, 120);
  };

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: { isViewable?: boolean | null; index?: number | null }[] }) => {
      if (fullscreenKeyRef.current) return;
      if (Date.now() < freezeViewabilityUntilRef.current) return;
      const first = viewableItems.find((v) => v.isViewable && typeof v.index === 'number');
      if (first && typeof first.index === 'number') {
        const nextIdx = first.index;
        setActiveIndex((prev) => {
          if (prev !== nextIdx) setPaused(false);
          return nextIdx;
        });
      }
    },
    [],
  );

  const onStageLayout = (e: LayoutChangeEvent) => {
    if (fullscreenKeyRef.current) return;
    const h = Math.floor(e.nativeEvent.layout.height);
    if (h > 200 && Math.abs(h - stageHeight) > 4) {
      freezeViewabilityUntilRef.current = Date.now() + 350;
      setStageHeight(h);
      stageHeightRef.current = h;
      const idx = activeIndexRef.current;
      if (idx > 0) {
        requestAnimationFrame(() => {
          try {
            listRef.current?.scrollToOffset({ offset: h * idx, animated: false });
          } catch {
            // ignore
          }
        });
      }
    }
  };

  const handleToggleLike = (item: FeedVideoItem) => {
    const nextLiked = !item.liked;
    setLocalPatch((prev) => ({
      ...prev,
      [item.key]: {
        ...prev[item.key],
        liked: nextLiked,
        likeCount: Math.max(0, item.likeCount + (nextLiked ? 1 : -1)),
      },
    }));
    markMut.mutate({ item, liked: nextLiked });
  };

  const handleToggleSave = (item: FeedVideoItem) => {
    const nextSaved = !item.saved;
    setLocalPatch((prev) => ({
      ...prev,
      [item.key]: { ...prev[item.key], saved: nextSaved },
    }));
    markMut.mutate({ item, saved: nextSaved });
  };

  const handleShareItem = async (item: FeedVideoItem) => {
    const url =
      item.targetKind === 'casio_skill' && item.slug
        ? `https://hocgihocdi.online/s/casio/${encodeURIComponent(item.slug)}?calc=${model}`
        : `https://hocgihocdi.online${item.sharePath}`;
    try {
      await Share.share(Platform.OS === 'ios' ? { url } : { message: url });
    } catch {
      // ignore
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      {isFocused ? <ExpoStatusBar style="light" /> : null}
      {/* Thanh chuyển nhanh tối giản ở mép trên (vừa khít 1 hàng 360px) */}
      <View style={styles.topBar}>
        <View style={styles.catTabs}>
          <Pressable
            onPress={() => {
              setCategory('calculator');
              resetFeedPosition();
            }}
            style={[styles.catTab, category === 'calculator' && styles.catTabActive]}
          >
            <Text
              numberOfLines={1}
              style={[styles.catTabText, category === 'calculator' && styles.catTabTextActive]}
            >
              Máy tính
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setCategory('lesson');
              resetFeedPosition();
            }}
            style={[styles.catTab, category === 'lesson' && styles.catTabActive]}
          >
            <Text
              numberOfLines={1}
              style={[styles.catTabText, category === 'lesson' && styles.catTabTextActive]}
            >
              Bài giảng
            </Text>
          </Pressable>
        </View>
        <View style={styles.topRightGroup}>
          <Pressable
            onPress={() => {
              setSavedOnly((v) => !v);
              resetFeedPosition();
            }}
            style={[styles.savedChip, savedOnly && styles.savedChipActive]}
          >
            <Text
              numberOfLines={1}
              style={[styles.savedChipText, savedOnly && styles.savedChipTextActive]}
            >
              🔖 {savedOnly ? 'Đã lưu' : 'Lưu'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/(app)/student-account')}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Hồ sơ và Cài đặt"
            style={styles.topAvatarBtn}
          >
            <TrangNguyenAvatar size={26} />
          </Pressable>
        </View>
      </View>

      <View style={styles.stageContainer} onLayout={onStageLayout}>
        {feedQuery.isPending ? (
          <View style={styles.emptyWrap}>
            <LoadingState />
          </View>
        ) : items.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={styles.emptyTitle}>
              {savedOnly ? 'Em chưa lưu video nào ở mục này.' : 'Chưa có video nào ở mục này.'}
            </Text>
            <Text style={styles.emptySub}>
              {savedOnly
                ? 'Bấm nút Lưu bên dưới video để xem lại nhanh tại đây.'
                : 'Chuyển sang tab bên cạnh để xem thêm video học tập.'}
            </Text>
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={items}
            keyExtractor={(it) => it.key}
            getItemLayout={(_, index) => ({
              length: stageHeight,
              offset: stageHeight * index,
              index,
            })}
            pagingEnabled
            disableIntervalMomentum
            showsVerticalScrollIndicator={false}
            decelerationRate="fast"
            snapToInterval={stageHeight}
            snapToAlignment="start"
            onViewableItemsChanged={onViewableItemsChanged}
            viewabilityConfig={VIEWABILITY_CONFIG}
            onEndReached={() => {
              if (feedQuery.hasNextPage && !feedQuery.isFetchingNextPage) {
                void feedQuery.fetchNextPage();
              }
            }}
            onEndReachedThreshold={0.4}
            removeClippedSubviews={fullscreenKey === null}
            initialNumToRender={1}
            windowSize={3}
            maxToRenderPerBatch={2}
            updateCellsBatchingPeriod={60}
            renderItem={({ item, index }) => (
              <VideoFeedSlide
                item={item}
                stageHeight={stageHeight}
                isCurrent={
                  isFocused && appActive && index === activeIndex && !commentItem && !fullscreenKey
                }
                isFullscreenPinned={fullscreenKey === item.key}
                model={model}
                muted={muted}
                paused={paused}
                remainingUnlocks={remainingUnlocks}
                unlockPending={unlockMut.isPending}
                onTogglePause={() => setPaused((p) => !p)}
                onToggleMute={() => setMuted((m) => !m)}
                onSwitchModel={() => setModel(model === '580' ? '880' : '580')}
                onUnlock={(slug) => unlockMut.mutate(slug)}
                onOpenPlus={() => {
                  setPlusReason(
                    'Nâng cấp Học Tốt Plus để xem trọn bộ video hướng dẫn 2 đời máy 580 & 880.',
                  );
                  setPlusOpen(true);
                }}
                onToggleLike={handleToggleLike}
                onToggleSave={handleToggleSave}
                onOpenComments={setCommentItem}
                onShare={(it) => void handleShareItem(it)}
                onRequestFullscreen={handleRequestFullscreen}
                onRequestFullscreenFailed={handleRequestFullscreenFailed}
                onFullscreenEnter={handleFullscreenEnter}
                onFullscreenExit={handleFullscreenExit}
              />
            )}
          />
        )}
      </View>

      <CommentsSheetModal
        item={commentItem}
        token={token ?? ''}
        onClose={() => setCommentItem(null)}
        onCountDelta={(delta) => {
          if (!commentItem) return;
          setLocalPatch((prev) => ({
            ...prev,
            [commentItem.key]: {
              ...prev[commentItem.key],
              commentCount: Math.max(
                0,
                (prev[commentItem.key]?.commentCount ?? commentItem.commentCount) + delta,
              ),
            },
          }));
        }}
      />

      <StudentPlusModal
        visible={plusOpen}
        reason={plusReason}
        onClose={() => setPlusOpen(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#0B0F14',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 7,
    gap: 6,
    backgroundColor: '#0B0F14',
  },
  catTabs: {
    flexDirection: 'row',
    flexShrink: 1,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: 999,
    padding: 2.5,
    gap: 2,
  },
  catTab: {
    paddingHorizontal: 8,
    paddingVertical: 5.5,
    borderRadius: 999,
    flexShrink: 1,
  },
  catTabActive: {
    backgroundColor: '#FFFFFF',
  },
  catTabText: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 11.5,
    fontWeight: '700',
  },
  catTabTextActive: {
    color: '#0F172A',
  },
  topRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  topAvatarBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.35)',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  savedChip: {
    paddingHorizontal: 8,
    paddingVertical: 5.5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.12)',
    flexShrink: 0,
  },
  savedChipActive: {
    backgroundColor: '#F59E0B',
  },
  savedChipText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  savedChipTextActive: {
    color: '#0F172A',
  },
  stageContainer: {
    flex: 1,
  },
  slide: {
    width: '100%',
    flexDirection: 'column',
    backgroundColor: '#000000',
  },
  mediaStage: {
    flex: 1,
    width: '100%',
    backgroundColor: '#000000',
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mediaFill: {
    width: '100%',
    height: '100%',
    backgroundColor: '#000000',
  },
  pauseOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  pauseCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: 'rgba(15,23,42,0.72)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingLeft: 4,
  },
  placeholderWrap: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 10,
    backgroundColor: '#0F172A',
  },
  placeholderTitle: {
    color: '#E2E8F0',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  lockedWrap: {
    flex: 1,
    width: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 10,
    backgroundColor: '#111827',
  },
  lockedTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
    textAlign: 'center',
  },
  lockedSub: {
    color: '#CBD5E1',
    fontSize: 13,
    textAlign: 'center',
  },
  unlockBtn: {
    backgroundColor: ACCENT,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 12,
    marginTop: 6,
  },
  unlockBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13.5,
  },
  plusBtn: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  plusBtnText: {
    color: '#FDE68A',
    fontWeight: '700',
    fontSize: 13,
  },
  bottomDock: {
    flexShrink: 0,
    width: '100%',
    backgroundColor: '#0B0F14',
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
    gap: 7,
  },
  chipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    alignItems: 'center',
  },
  reasonPill: {
    overflow: 'hidden',
    backgroundColor: 'rgba(16,185,129,0.28)',
    color: '#A7F3D0',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    fontSize: 11,
    fontWeight: '800',
  },
  modelChip: {
    backgroundColor: 'rgba(30,41,59,0.9)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.24)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  modelChipText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  slideTitle: {
    color: '#FFFFFF',
    fontSize: 14.5,
    fontWeight: '800',
    lineHeight: 20,
  },
  slideSub: {
    color: '#CBD5E1',
    fontSize: 12,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 2,
  },
  actionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  actionPillLiked: {
    backgroundColor: 'rgba(239,68,68,0.24)',
    borderColor: 'rgba(248,113,113,0.55)',
  },
  actionPillSaved: {
    backgroundColor: 'rgba(245,158,11,0.24)',
    borderColor: 'rgba(251,191,36,0.55)',
  },
  actionPillText: {
    color: '#F8FAFC',
    fontSize: 11.5,
    fontWeight: '700',
  },
  emptyWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 8,
  },
  emptyTitle: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptySub: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15,23,42,0.58)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    maxHeight: '78%',
    padding: 14,
    gap: 10,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 10,
  },
  sheetTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#141917',
  },
  sheetSub: {
    fontSize: 12,
    color: '#5B6661',
  },
  commentsList: {
    gap: 8,
    paddingVertical: 4,
  },
  commentsEmpty: {
    textAlign: 'center',
    color: '#64748B',
    fontSize: 13,
    paddingVertical: 20,
  },
  commentBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 4,
  },
  commentBoxStaff: {
    backgroundColor: '#ECFDF5',
    borderColor: '#6EE7B7',
  },
  commentHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  commentAuthor: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#141917',
  },
  commentDel: {
    fontSize: 12,
    color: '#DC2626',
    fontWeight: '600',
  },
  commentBody: {
    fontSize: 13.5,
    color: '#1E293B',
    lineHeight: 19,
  },
  composerRow: {
    flexDirection: 'row',
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#E2E8F0',
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 16 : 4,
  },
  composerInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13.5,
    color: '#141917',
  },
  composerSend: {
    backgroundColor: ACCENT,
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  composerSendText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13.5,
  },
});

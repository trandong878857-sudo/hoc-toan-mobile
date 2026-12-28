/* MOBILE_UX_R2_QUICK_ASK */
import { buildMobileGradeAwareStarters, type MobileQuickAskMode } from '../../../lib/todaySyncApi';
import { formatInlineTexForNativeText } from '../../../components/MobileInlineMathTitle';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioPlayerStatus,
  useAudioRecorder,
} from 'expo-audio';
import * as ImageManipulator from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CasioGuideButton, CasioHeaderButton } from '../../../components/CasioBottomSheet';
import { MathContent, normalizeFormulaSummaryTex } from '../../../components/MathContent';
import { StudentPlusModal } from '../../../components/StudentPlusModal';
import { extractCasioKeysFromText, useCasioSheetInset } from '../../../lib/casioControl';
import { ACCENT, CARD_BORDER, ErrorState, LoadingState, errorMessage } from '../../../components/ui';
import {
  askQuickMathTutor,
  deleteQuickAskThread,
  getQuickAskState,
  resolveMediaUrl,
  type QuickAskMessage,
} from '../../../lib/api';
import { useAuth } from '../../../lib/auth';
import {
  consumePendingQuickAskContext,
  subscribeQuickAskContext,
  type QuickAskMobileContext,
} from '../../../lib/quickAskContext';

const MAX_AUDIO_SECONDS = 30;

const STARTER_PROMPTS = buildMobileGradeAwareStarters(undefined).map((s) => s.prompt);

async function uriToBase64(uri: string): Promise<string> {
  const response = await fetch(uri);
  const blob = await response.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const str = typeof reader.result === 'string' ? reader.result : '';
      const idx = str.indexOf(',');
      resolve(idx >= 0 ? str.slice(idx + 1) : str);
    };
    reader.onerror = () => reject(new Error('Không đọc được tệp ghi âm.'));
    reader.readAsDataURL(blob);
  });
}

function AudioPreviewChip({
  uri,
  durationSec,
  onClear,
}: {
  uri: string;
  durationSec: number;
  onClear: () => void;
}) {
  const player = useAudioPlayer({ uri });
  const status = useAudioPlayerStatus(player);

  return (
    <View style={styles.audioPreviewChip}>
      <Pressable
        onPress={() => {
          if (status.playing) {
            player.pause();
          } else {
            void player.seekTo(0).then(() => player.play());
          }
        }}
        style={styles.audioPlayBtn}
      >
        <Ionicons name={status.playing ? 'pause' : 'play'} size={16} color="#fff" />
      </Pressable>
      <Text style={styles.audioPreviewText}>🎤 Ghi âm {durationSec}s</Text>
      <Pressable onPress={onClear} hitSlop={8}>
        <Text style={styles.audioClearText}>Hủy</Text>
      </Pressable>
    </View>
  );
}

function MessageBubble({ msg }: { msg: QuickAskMessage }) {
  const isStudent = msg.role === 'student';
  const imageUri = msg.imageUrl ? resolveMediaUrl(msg.imageUrl) : null;
  const combinedTutorTex =
    !isStudent && msg.formulaSummaryTex
      ? `${msg.textContent}\n\n**📌 Công thức trọng tâm**\n${normalizeFormulaSummaryTex(msg.formulaSummaryTex)}`
      : msg.textContent;
  const studentNeedsMath =
    isStudent &&
    (/[$\\^_=]/.test(msg.textContent) || msg.textContent.length > 140);

  return (
    <View
      style={[
        styles.bubble,
        isStudent ? styles.bubbleStudent : styles.bubbleTutor,
        !msg.isMathTopic && styles.bubbleOffTopic,
      ]}
    >
      <View style={styles.bubbleHead}>
        <Text style={styles.bubbleAuthor}>{isStudent ? 'Em' : '🤖 Gia sư Toán AI'}</Text>
        {msg.hasAudio ? (
          <View style={styles.miniBadgeBlue}>
            <Text style={styles.miniBadgeBlueText}>
              🎤 {msg.audioDurationSec ? `${msg.audioDurationSec}s` : 'Giọng nói'}
            </Text>
          </View>
        ) : null}
        {msg.multiProblemNoted ? (
          <View style={styles.miniBadgeAmber}>
            <Text style={styles.miniBadgeAmberText}>✂️ Hướng dẫn câu đầu tiên</Text>
          </View>
        ) : null}
      </View>

      {imageUri ? (
        <Image source={{ uri: imageUri }} style={styles.msgImage} resizeMode="contain" />
      ) : null}

      {isStudent && !studentNeedsMath ? (
        <Text style={styles.studentPlainText}>{msg.textContent}</Text>
      ) : (
        <MathContent tex={combinedTutorTex} autoHeight />
      )}
      {!isStudent ? (() => {
        const casioKeys = extractCasioKeysFromText(
          `${msg.textContent}\n${msg.formulaSummaryTex ?? ''}`,
        );
        if (casioKeys.length === 0) return null;
        return (
          <View style={{ marginTop: 4 }}>
            <CasioGuideButton keys={casioKeys} guideTitle="Hướng dẫn Hỏi liền" />
          </View>
        );
      })() : null}
    </View>
  );
}

export default function QuickAskScreen() {
  const [askMode] = useState<MobileQuickAskMode>('step_by_step');
  const { token, student } = useAuth();
  const queryClient = useQueryClient();
  const casioInset = useCasioSheetInset();
  const insets = useSafeAreaInsets();

  const [selectedThreadId, setSelectedThreadId] = useState<number | undefined>(undefined);
  const [draftThreadActive, setDraftThreadActive] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  const [text, setText] = useState('');
  const [contextMeta, setContextMeta] = useState<Omit<QuickAskMobileContext, 'promptText'> | null>(
    null,
  );
  const [attachedImage, setAttachedImage] = useState<{
    previewUri: string;
    base64: string;
    mimeType: 'image/jpeg';
  } | null>(null);

  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [attachedAudio, setAttachedAudio] = useState<{
    uri: string;
    base64: string;
    mimeType: 'audio/mp4' | 'audio/webm';
    durationSec: number;
  } | null>(null);

  const [plusOpen, setPlusOpen] = useState(false);
  const [plusReason, setPlusReason] = useState('');

  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordSecRef = useRef(0);
  const stoppingRef = useRef(false);

  const recorder = useAudioRecorder(RecordingPresets.LOW_QUALITY);

  const applyIncomingContext = useCallback((ctx: QuickAskMobileContext) => {
    setDraftThreadActive(true);
    setSelectedThreadId(undefined);
    setHistoryOpen(false);
    setText(ctx.promptText);
    setContextMeta({
      contextKind: ctx.contextKind,
      contextId: ctx.contextId,
      contextLabel: ctx.contextLabel,
    });
  }, []);

  useFocusEffect(
    useCallback(() => {
      const pending = consumePendingQuickAskContext();
      if (pending) applyIncomingContext(pending);
    }, [applyIncomingContext]),
  );

  useEffect(() => {
    return subscribeQuickAskContext((ctx) => {
      consumePendingQuickAskContext();
      applyIncomingContext(ctx);
    });
  }, [applyIncomingContext]);

  const stateQuery = useQuery({
    queryKey: ['studentQuickAsk', student?.id, selectedThreadId ?? 'latest'],
    queryFn: () =>
      getQuickAskState({
        sessionToken: token ?? undefined,
        threadId: selectedThreadId,
      }),
    enabled: Boolean(token),
  });

  const stopRecordingAndAttach = useCallback(async () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    try {
      await recorder.stop();
      setRecording(false);
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true }).catch(
        () => undefined,
      );
      const uri = recorder.uri;
      const durationSec = Math.max(1, Math.min(MAX_AUDIO_SECONDS, recordSecRef.current || 1));
      if (!uri) return;
      const base64 = await uriToBase64(uri);
      if (base64.length < 64) {
        Alert.alert('Đoạn ghi âm quá ngắn', 'Em giữ ghi âm lâu hơn một chút rồi nói rõ câu hỏi nhé.');
        return;
      }
      const mimeType: 'audio/mp4' | 'audio/webm' = uri.toLowerCase().endsWith('.webm')
        ? 'audio/webm'
        : 'audio/mp4';
      setAttachedAudio({ uri, base64, mimeType, durationSec });
    } catch (err) {
      setRecording(false);
      Alert.alert('Chưa lưu được ghi âm', errorMessage(err));
    } finally {
      stoppingRef.current = false;
    }
  }, [recorder]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  const toggleRecording = async () => {
    if (recording) {
      await stopRecordingAndAttach();
      return;
    }
    try {
      const perm = await requestRecordingPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Cần quyền Micro',
          'Hãy cấp quyền Micro trong Cài đặt để ghi âm câu hỏi Toán nhé.',
        );
        return;
      }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      setAttachedAudio(null);
      recordSecRef.current = 0;
      setRecordSec(0);
      recorder.record();
      setRecording(true);
      timerRef.current = setInterval(() => {
        recordSecRef.current += 1;
        setRecordSec(recordSecRef.current);
        if (recordSecRef.current >= MAX_AUDIO_SECONDS) {
          void stopRecordingAndAttach();
        }
      }, 1000);
    } catch (err) {
      setRecording(false);
      Alert.alert('Không bật được ghi âm', errorMessage(err));
    }
  };

  const pickCroppedImage = async (source: 'camera' | 'library') => {
    try {
      const perm =
        source === 'camera'
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Cần quyền truy cập',
          source === 'camera'
            ? 'Hãy cấp quyền Camera trong Cài đặt để chụp ảnh bài tập.'
            : 'Hãy cấp quyền Thư viện ảnh trong Cài đặt để chọn ảnh bài tập.',
        );
        return;
      }
      // Bật allowsEditing: true để học sinh CẮT ĐÚNG 1 CÂU HỎI ngay sau khi chụp/chọn!
      const picked =
        source === 'camera'
          ? await ImagePicker.launchCameraAsync({
              allowsEditing: true,
              quality: 0.9,
            })
          : await ImagePicker.launchImageLibraryAsync({
              mediaTypes: ['images'],
              allowsEditing: true,
              quality: 0.9,
            });
      if (picked.canceled || !picked.assets?.[0]?.uri) return;
      const manip = await ImageManipulator.manipulateAsync(
        picked.assets[0].uri,
        [{ resize: { width: 1400 } }],
        { compress: 0.76, format: ImageManipulator.SaveFormat.JPEG, base64: true },
      );
      if (!manip.base64) throw new Error('Không nén được ảnh bài tập.');
      setAttachedImage({
        previewUri: manip.uri,
        base64: manip.base64,
        mimeType: 'image/jpeg',
      });
    } catch (err) {
      Alert.alert('Chưa chọn được ảnh', errorMessage(err));
    }
  };

  const openPhotoPicker = () => {
    Alert.alert('📷 Gửi ảnh bài Toán', 'Sau khi chụp/chọn, hãy kéo khung cắt gọn đúng 1 câu cần hỏi nhé.', [
      { text: '📷 Chụp ảnh (có cắt)', onPress: () => void pickCroppedImage('camera') },
      { text: '🖼 Chọn từ thư viện (có cắt)', onPress: () => void pickCroppedImage('library') },
      { text: 'Hủy', style: 'cancel' },
    ]);
  };

  const activeThreadId = draftThreadActive
    ? undefined
    : (selectedThreadId ?? stateQuery.data?.activeThreadId ?? undefined);
  const messages = draftThreadActive ? [] : (stateQuery.data?.messages ?? []);
  const threads = stateQuery.data?.threads ?? [];
  const quota = stateQuery.data?.quota;

  const askMut = useMutation({
    mutationFn: () =>
      askQuickMathTutor({ askMode, 
        sessionToken: token ?? undefined,
        threadId: activeThreadId,
        text: text.trim(),
        imageBase64: attachedImage?.base64,
        imageMimeType: attachedImage?.mimeType,
        audioBase64: attachedAudio?.base64,
        audioMimeType: attachedAudio?.mimeType,
        audioDurationSec: attachedAudio?.durationSec,
        contextKind: contextMeta?.contextKind,
        contextId: contextMeta?.contextId,
        contextLabel: contextMeta?.contextLabel,
      }),
    onSuccess: async (res) => {
      if (res.needPlusUpgrade) {
        setPlusReason(res.replyTex);
        setPlusOpen(true);
        await queryClient.invalidateQueries({ queryKey: ['studentQuickAsk'] });
        return;
      }
      if (!res.ok) {
        Alert.alert('Tạm dừng Hỏi liền', res.replyTex);
        await queryClient.invalidateQueries({ queryKey: ['studentQuickAsk'] });
        return;
      }
      setText('');
      setAttachedImage(null);
      setAttachedAudio(null);
      setContextMeta(null);
      setDraftThreadActive(false);
      if (res.threadId) setSelectedThreadId(res.threadId);
      await queryClient.invalidateQueries({ queryKey: ['studentQuickAsk'] });
      await queryClient.invalidateQueries({ queryKey: ['studentPlusStatus'] });
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 140);
    },
    onError: (err) => {
      Alert.alert('Chưa gửi được câu hỏi', `${errorMessage(err)}\n(Lượt hôm nay không bị trừ.)`);
    },
  });

  const deleteThreadMut = useMutation({
    mutationFn: (threadId: number) =>
      deleteQuickAskThread({ sessionToken: token ?? undefined, threadId }),
    onSuccess: async (_res, deletedId) => {
      if (selectedThreadId === deletedId) setSelectedThreadId(undefined);
      await queryClient.invalidateQueries({ queryKey: ['studentQuickAsk'] });
    },
    onError: (err) => Alert.alert('Không xóa được cuộc hỏi', errorMessage(err)),
  });

  const isLocked = quota?.reason === 'LOCKED_OFF_TOPIC';
  const isFreeExhausted = quota?.reason === 'NEED_PLUS_UPGRADE';
  const isPlusCap = quota?.reason === 'PLUS_DAILY_CAP';
  const canSend =
    !askMut.isPending &&
    !recording &&
    !isLocked &&
    !isPlusCap &&
    Boolean(text.trim() || attachedImage || attachedAudio);

  // K4-2: Lắng nghe chiều cao bàn phím thực (Keyboard events + safe area inset) để co khung tin nhắn & không che ô gõ trên Android/iOS
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [androidKeyboardPad, setAndroidKeyboardPad] = useState(0);
  const unfoldedHeightRef = useRef(0);
  const layoutHeightRef = useRef(0);
  const tabBarHeight = 58 + (Platform.OS === 'android' ? Math.max(insets.bottom, 10) : insets.bottom);

  const scrollToBottom = useCallback((animated = true) => {
    setTimeout(() => {
      scrollRef.current?.scrollToEnd({ animated });
    }, 80);
  }, []);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    let settleTimer: ReturnType<typeof setTimeout> | null = null;

    const showSub = Keyboard.addListener(showEvent, (e) => {
      const kbH = Math.max(0, Math.round(e.endCoordinates?.height ?? 0));
      setKeyboardHeight(kbH);
      if (Platform.OS === 'android') {
        const computeAndroidLift = () => {
          const osAlreadyResized =
            unfoldedHeightRef.current > 0 &&
            layoutHeightRef.current > 0 &&
            unfoldedHeightRef.current - layoutHeightRef.current > kbH * 0.45;
          setAndroidKeyboardPad(osAlreadyResized ? 0 : Math.max(0, kbH - tabBarHeight + 8));
        };
        computeAndroidLift();
        if (settleTimer) clearTimeout(settleTimer);
        settleTimer = setTimeout(() => {
          computeAndroidLift();
          scrollRef.current?.scrollToEnd({ animated: true });
        }, 70);
      } else {
        scrollToBottom(true);
      }
    });

    const hideSub = Keyboard.addListener(hideEvent, () => {
      if (settleTimer) {
        clearTimeout(settleTimer);
        settleTimer = null;
      }
      setKeyboardHeight(0);
      setAndroidKeyboardPad(0);
    });

    return () => {
      if (settleTimer) clearTimeout(settleTimer);
      showSub.remove();
      hideSub.remove();
    };
  }, [tabBarHeight, scrollToBottom]);

  const handleSend = () => {
    if (!canSend) return;
    if (isFreeExhausted) {
      setPlusReason(
        `Hôm nay em đã dùng hết ${quota?.limit ?? 3} lượt Hỏi liền miễn phí. Nâng cấp Học Tốt Plus để hỏi bài thoải mái hơn mỗi ngày nhé!`,
      );
      setPlusOpen(true);
      return;
    }
    askMut.mutate();
  };

  return (
    <SafeAreaView
      style={styles.root}
      edges={['left', 'right']}
      onLayout={(ev) => {
        const h = ev.nativeEvent.layout.height;
        layoutHeightRef.current = h;
        if (keyboardHeight === 0 && h > 0) {
          unfoldedHeightRef.current = h;
        }
      }}
    >
      <KeyboardAvoidingView
        style={[
          styles.root,
          Platform.OS === 'android' && androidKeyboardPad > 0
            ? { paddingBottom: androidKeyboardPad }
            : null,
        ]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top + 44 : 0}
      >
        {/* Thanh trạng thái trên cùng: 1 hàng ngang gọn cho màn 360px–390px */}
        <View style={styles.topBar}>
          <View style={styles.topLeft}>
            {quota ? (
              <View
                style={[
                  styles.quotaBadge,
                  quota.remaining === 0 && styles.quotaBadgeEmpty,
                  quota.isPlus && quota.remaining > 0 && styles.quotaBadgePlus,
                ]}
              >
                <Text
                  numberOfLines={1}
                  style={[
                    styles.quotaBadgeText,
                    quota.remaining === 0 && styles.quotaBadgeTextEmpty,
                    quota.isPlus && quota.remaining > 0 && styles.quotaBadgeTextPlus,
                  ]}
                >
                  {quota.isPlus ? '✨ ' : ''}Còn {quota.remaining}/{quota.limit}
                </Text>
              </View>
            ) : null}
          </View>
          <View style={styles.topActions}>
            <CasioHeaderButton compact label="Máy tính" />
            {threads.length > 0 ? (
              <Pressable
                onPress={() => setHistoryOpen((v) => !v)}
                style={styles.topBtnSecondary}
              >
                <Text style={styles.topBtnSecondaryText} numberOfLines={1}>
                  Lịch sử ({threads.length})
                </Text>
              </Pressable>
            ) : null}
            {messages.length > 0 ? (
              <Pressable
                onPress={() => {
                  setDraftThreadActive(true);
                  setSelectedThreadId(undefined);
                  setContextMeta(null);
                  setHistoryOpen(false);
                }}
                style={styles.topBtnPrimary}
              >
                <Text style={styles.topBtnPrimaryText} numberOfLines={1}>
                  + Mới
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

      {historyOpen && threads.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.historyStrip}
          contentContainerStyle={styles.historyStripContent}
        >
          {threads.map((t) => {
            const active = !draftThreadActive && activeThreadId === t.id;
            return (
              <View key={t.id} style={[styles.threadChip, active && styles.threadChipActive]}>
                <Pressable
                  onPress={() => {
                    setDraftThreadActive(false);
                    setSelectedThreadId(t.id);
                    setHistoryOpen(false);
                  }}
                  style={styles.threadChipBtn}
                >
                  <Text style={styles.threadChipTitle} numberOfLines={1}>
                    {typeof t.title === 'string' ? formatInlineTexForNativeText(t.title) : t.title}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => deleteThreadMut.mutate(t.id)}
                  hitSlop={6}
                  style={styles.threadChipDel}
                >
                  <Text style={styles.threadChipDelText}>×</Text>
                </Pressable>
              </View>
            );
          })}
        </ScrollView>
      ) : null}

      {isLocked ? (
        <View style={styles.warnBanner}>
          <Text style={styles.warnTitle}>
            ⏳ Tạm khóa Hỏi liền ({Math.max(1, Math.ceil((quota?.lockRemainingSec ?? 60) / 60))} phút)
          </Text>
          <Text style={styles.warnText}>
            Em đã hỏi ngoài môn Toán quá 5 lần hôm nay. Mục này sẽ mở lại sau ít phút nhé!
          </Text>
        </View>
      ) : isFreeExhausted ? (
        <View style={styles.plusBanner}>
          <Text style={styles.plusBannerTitle}>
            ⚡ Đã hết {quota?.limit} lượt Hỏi liền miễn phí hôm nay
          </Text>
          <Text style={styles.plusBannerText}>
            Nâng cấp Học Tốt Plus để hỏi bài bằng ảnh/giọng nói nhiều hơn mỗi ngày, hoặc quay lại ngày mai nhé!
          </Text>
          <Pressable
            onPress={() => {
              setPlusReason(
                `Hôm nay em đã dùng hết ${quota?.limit ?? 3} lượt Hỏi liền miễn phí. Nâng cấp Học Tốt Plus để mở rộng lượt hỏi mỗi ngày!`,
              );
              setPlusOpen(true);
            }}
            style={styles.plusBannerBtn}
          >
            <Text style={styles.plusBannerBtnText}>⚡ Nâng cấp Học Tốt Plus</Text>
          </Pressable>
        </View>
      ) : isPlusCap ? (
        <View style={styles.warnBanner}>
          <Text style={styles.warnTitle}>
            Đã đạt trần {quota?.limit} lượt Hỏi liền gói Plus hôm nay
          </Text>
          <Text style={styles.warnText}>Em ôn lại các bài vừa hỏi và quay lại ngày mai nhé!</Text>
        </View>
      ) : null}

      {/* Luồng tin nhắn */}
      {stateQuery.isPending && !draftThreadActive ? (
        <View style={styles.centerState}>
          <LoadingState />
        </View>
      ) : stateQuery.isError ? (
        <View style={styles.centerState}>
          <ErrorState
            message={errorMessage(stateQuery.error)}
            onRetry={() => void stateQuery.refetch()}
          />
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          style={styles.feed}
          contentContainerStyle={[
            styles.feedContent,
            casioInset > 0 && { paddingBottom: 16 + casioInset },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          onContentSizeChange={() => {
            if (keyboardHeight > 0) {
              scrollRef.current?.scrollToEnd({ animated: true });
            }
          }}
          bounces={false}
          alwaysBounceVertical={false}
          overScrollMode="never"
        >
          {messages.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>💬 Em đang vướng câu Toán nào?</Text>
              <Text style={styles.emptyDesc}>
                Nhập chữ, bấm 📷 chụp (cắt gọn 1 câu) hoặc bấm 🎤 nói tối đa 30 giây.
              </Text>
              <View style={styles.starters}>
                {STARTER_PROMPTS.map((sample) => (
                  <Pressable
                    key={sample}
                    onPress={() => setText(sample)}
                    style={styles.starterChip}
                  >
                    <Text style={styles.starterText} numberOfLines={2}>
                      {sample.replace(/\$/g, '')}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            messages.map((msg) => <MessageBubble key={msg.id} msg={msg} />)
          )}
          {askMut.isPending ? (
            <View style={[styles.bubble, styles.bubbleTutor]}>
              <View style={styles.thinkingRow}>
                <ActivityIndicator size="small" color={ACCENT} />
                <Text style={styles.thinkingText}>Gia sư đang đọc đề và phân tích từng bước…</Text>
              </View>
            </View>
          ) : null}
        </ScrollView>
      )}

      {/* Thanh soạn thảo 3 phương thức: Chữ + Ảnh (có cắt) + Ghi âm 30s */}
      <View style={styles.composer}>
        {contextMeta?.contextLabel ? (
          <View style={styles.contextStrip}>
            <Text style={styles.contextStripText} numberOfLines={1}>
              📎 {contextMeta.contextLabel}
            </Text>
            <Pressable onPress={() => setContextMeta(null)} hitSlop={8}>
              <Text style={styles.contextClose}>×</Text>
            </Pressable>
          </View>
        ) : null}

        {attachedImage || recording || attachedAudio ? (
          <View style={styles.attachRow}>
            {attachedImage ? (
              <View style={styles.attachImgWrap}>
                <Image source={{ uri: attachedImage.previewUri }} style={styles.attachImg} />
                <Pressable
                  onPress={() => setAttachedImage(null)}
                  style={styles.attachImgRemove}
                  hitSlop={6}
                >
                  <Text style={styles.attachImgRemoveText}>×</Text>
                </Pressable>
              </View>
            ) : null}

            {recording ? (
              <View style={styles.recordingBar}>
                <View style={styles.recDot} />
                <Text style={styles.recordingText}>
                  Đang ghi… 00:{String(recordSec).padStart(2, '0')} / 00:{MAX_AUDIO_SECONDS}
                </Text>
                <Pressable
                  onPress={() => void stopRecordingAndAttach()}
                  style={styles.stopRecBtn}
                >
                  <Text style={styles.stopRecBtnText}>⏹ Dừng</Text>
                </Pressable>
              </View>
            ) : attachedAudio ? (
              <AudioPreviewChip
                uri={attachedAudio.uri}
                durationSec={attachedAudio.durationSec}
                onClear={() => setAttachedAudio(null)}
              />
            ) : null}
          </View>
        ) : null}

        <View style={styles.inputRow}>
          <Pressable
            onPress={openPhotoPicker}
            disabled={askMut.isPending || recording || isLocked}
            style={[styles.iconToolBtn, (askMut.isPending || recording || isLocked) && styles.disabled]}
            accessibilityLabel="Chụp hoặc chọn ảnh bài tập có cắt 1 câu"
          >
            <Ionicons name="camera-outline" size={21} color={ACCENT} />
          </Pressable>
          <Pressable
            onPress={() => void toggleRecording()}
            disabled={askMut.isPending || isLocked}
            style={[
              styles.iconToolBtn,
              recording && styles.iconToolBtnRecording,
              (askMut.isPending || isLocked) && styles.disabled,
            ]}
            accessibilityLabel={recording ? 'Dừng ghi âm' : 'Ghi âm câu hỏi Toán tối đa 30 giây'}
          >
            <Ionicons
              name={recording ? 'stop-circle' : 'mic-outline'}
              size={21}
              color={recording ? '#fff' : ACCENT}
            />
          </Pressable>
          <TextInput
            style={styles.textInput}
            value={text}
            onChangeText={setText}
            onFocus={() => scrollToBottom(true)}
            placeholder="Nhập đề Toán hoặc chỗ em đang vướng…"
            placeholderTextColor="#8B968F"
            multiline
            maxLength={3000}
            editable={!askMut.isPending && !isLocked}
          />
          <Pressable
            onPress={handleSend}
            disabled={!canSend}
            style={[styles.sendBtn, !canSend && styles.disabled]}
            accessibilityLabel="Gửi câu hỏi cho Gia sư"
          >
            <Ionicons name="send" size={18} color="#fff" />
          </Pressable>
        </View>
      </View>

      <StudentPlusModal
        visible={plusOpen}
        reason={plusReason}
        onClose={() => setPlusOpen(false)}
        onUpgraded={() => {
          setPlusOpen(false);
          void queryClient.invalidateQueries({ queryKey: ['studentQuickAsk'] });
        }}
      />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F4F5F3' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'nowrap',
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E3E8E4',
    gap: 6,
  },
  topLeft: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, minWidth: 0 },
  quotaBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: '#E3EFE9',
  },
  quotaBadgePlus: { backgroundColor: '#FEF3C7' },
  quotaBadgeEmpty: { backgroundColor: '#FEE2E2' },
  quotaBadgeText: { fontSize: 11.5, fontWeight: '800', color: ACCENT },
  quotaBadgeTextPlus: { color: '#B45309' },
  quotaBadgeTextEmpty: { color: '#B91C1C' },
  topActions: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    flexShrink: 0,
    gap: 5,
  },
  topBtnSecondary: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#CBD6CF',
    backgroundColor: '#F7FAF8',
  },
  topBtnSecondaryText: { fontSize: 11.5, fontWeight: '700', color: '#2B3A32' },
  topBtnPrimary: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: ACCENT,
  },
  topBtnPrimaryText: { fontSize: 11.5, fontWeight: '800', color: '#FFFFFF' },

  historyStrip: {
    flexGrow: 0,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E3E8E4',
  },
  historyStripContent: { paddingHorizontal: 12, paddingVertical: 8, gap: 8 },
  threadChip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D4DDD7',
    backgroundColor: '#F7FAF8',
    maxWidth: 210,
  },
  threadChipActive: { borderColor: ACCENT, backgroundColor: '#E7F3EC' },
  threadChipBtn: { paddingLeft: 10, paddingVertical: 6, flexShrink: 1 },
  threadChipTitle: { fontSize: 12.5, fontWeight: '700', color: '#1C2420' },
  threadChipDel: { paddingHorizontal: 8, paddingVertical: 6 },
  threadChipDelText: { fontSize: 15, fontWeight: '700', color: '#6A7870' },

  warnBanner: {
    marginHorizontal: 12,
    marginTop: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    gap: 2,
  },
  warnTitle: { fontSize: 13, fontWeight: '800', color: '#B91C1C' },
  warnText: { fontSize: 12.5, color: '#7F1D1D', lineHeight: 18 },

  plusBanner: {
    marginHorizontal: 12,
    marginTop: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FCD34D',
    gap: 6,
  },
  plusBannerTitle: { fontSize: 13.5, fontWeight: '800', color: '#92400E' },
  plusBannerText: { fontSize: 12.5, color: '#78350F', lineHeight: 18 },
  plusBannerBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: '#D97706',
  },
  plusBannerBtnText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },

  centerState: { flex: 1, justifyContent: 'center', padding: 14 },
  feed: { flex: 1 },
  feedContent: { padding: 10, gap: 8, paddingBottom: 12 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: CARD_BORDER,
    padding: 12,
    gap: 6,
    alignItems: 'center',
  },
  emptyTitle: { fontSize: 15.5, fontWeight: '800', color: '#141917', textAlign: 'center' },
  emptyDesc: { fontSize: 12.5, color: '#56645C', textAlign: 'center', lineHeight: 18 },
  starters: { width: '100%', gap: 6, marginTop: 2 },
  starterChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#F5F8F6',
    borderWidth: 1,
    borderColor: '#D6E0D9',
  },
  starterText: { fontSize: 12.5, color: '#1F2D26', lineHeight: 17.5 },

  bubble: {
    width: '94%',
    borderRadius: 14,
    padding: 11,
    gap: 6,
    overflow: 'hidden',
  },
  bubbleStudent: {
    alignSelf: 'flex-end',
    backgroundColor: '#E7F3EC',
    borderWidth: 1,
    borderColor: '#C5DFD0',
  },
  bubbleTutor: {
    alignSelf: 'flex-start',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: CARD_BORDER,
  },
  bubbleOffTopic: {
    backgroundColor: '#FFFBEB',
    borderColor: '#FCD34D',
  },
  bubbleHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  bubbleAuthor: { fontSize: 12, fontWeight: '800', color: '#45544B' },
  miniBadgeBlue: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#E0F2FE',
  },
  miniBadgeBlueText: { fontSize: 11, fontWeight: '700', color: '#0369A1' },
  miniBadgeAmber: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: '#FEF3C7',
  },
  miniBadgeAmberText: { fontSize: 11, fontWeight: '700', color: '#B45309' },
  msgImage: {
    width: '100%',
    height: 180,
    borderRadius: 10,
    backgroundColor: '#EEF2EF',
  },
  studentPlainText: { fontSize: 15, color: '#141917', lineHeight: 22 },
  thinkingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  thinkingText: { fontSize: 13.5, color: '#56645C', fontStyle: 'italic' },

  composer: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#DDE4DF',
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  contextStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#E7F3EC',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 8,
  },
  contextStripText: { fontSize: 12.5, fontWeight: '700', color: ACCENT, flex: 1 },
  contextClose: { fontSize: 17, fontWeight: '800', color: ACCENT },
  attachRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  attachImgWrap: {
    width: 68,
    height: 68,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    borderWidth: 1,
    borderColor: '#C8D4CC',
  },
  attachImg: { width: '100%', height: '100%' },
  attachImgRemove: {
    position: 'absolute',
    top: 2,
    right: 2,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'rgba(15,23,42,0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  attachImgRemoveText: { color: '#fff', fontSize: 13, fontWeight: '800' },

  recordingBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    gap: 8,
  },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: '#DC2626' },
  recordingText: { flex: 1, fontSize: 13, fontWeight: '700', color: '#B91C1C' },
  stopRecBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#DC2626',
  },
  stopRecBtnText: { fontSize: 12.5, fontWeight: '800', color: '#fff' },

  audioPreviewChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: '#F0F7F3',
    borderWidth: 1,
    borderColor: '#C5DDD1',
  },
  audioPlayBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  audioPreviewText: { fontSize: 13, fontWeight: '700', color: '#1C2420' },
  audioClearText: { fontSize: 12.5, fontWeight: '700', color: '#C0392B' },

  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  iconToolBtn: {
    width: 40,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CFD9D2',
    backgroundColor: '#F6FAF7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconToolBtnRecording: {
    backgroundColor: '#DC2626',
    borderColor: '#DC2626',
  },
  textInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 110,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: '#CFD9D2',
    backgroundColor: '#F9FBFA',
    paddingHorizontal: 11,
    paddingVertical: 9,
    fontSize: 15,
    color: '#141917',
  },
  sendBtn: {
    width: 42,
    height: 40,
    borderRadius: 10,
    backgroundColor: ACCENT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.45 },
});

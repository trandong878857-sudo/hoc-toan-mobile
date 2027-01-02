import React, { useCallback, useMemo } from "react";
import { BackHandler } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { LessonStudyPlayerMobile, type MobileLessonStudyApi } from "../../../../components/LessonStudyPlayerMobile";
import { MathContent } from "../../../../components/MathContent";
import { VideoPlayer } from "../../../../components/VideoPlayer";
import { openQuickAskWithContext } from "../../../../lib/quickAskContext";
import {
  getLessonStudyRoom,
  getLessonTwinExercise,
  recordLessonStudyMedia,
  submitLessonExerciseAttempt,
  submitLessonQuickCheck,
} from "../../../../lib/api";
import { useAuth } from "../../../../lib/auth";
import { useUnifiedMobileBackGuardV605 } from "../../../../lib/mobileNavigationGuardV605";
import { useMobileThemeTokensV605 } from "../../../../lib/themeTokensV605";

export default function CourseLessonStudyScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const theme = useMobileThemeTokensV605();
  const params = useLocalSearchParams<{
    courseId?: string;
    lessonId?: string;
    bankLessonId?: string;
    sessionToken?: string;
    accessCode?: string;
  }>();
  const courseId = Number(params.courseId ?? 0);
  const initialLessonId = params.lessonId ? Number(params.lessonId) : undefined;
  const bankLessonId = params.bankLessonId ? Number(params.bankLessonId) : undefined;
  const resolvedSessionToken = params.sessionToken ? String(params.sessionToken) : (token ?? undefined);

  const handleExitToLobby = useCallback(() => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace("/(app)/(tabs)/courses");
    }
  }, [router]);

  void BackHandler;
  useUnifiedMobileBackGuardV605({
    onHardwareBack: () => {
      handleExitToLobby();
      return true;
    },
  });

  const studyApi = useMemo<MobileLessonStudyApi>(
    () => ({
      getLessonStudyRoom,
      recordLessonStudyMedia,
      submitLessonQuickCheck,
      submitLessonExerciseAttempt,
      getLessonTwinExercise,
    }),
    [],
  );

  return (
    <SafeAreaView edges={["top", "bottom", "left", "right"]} style={{ flex: 1, backgroundColor: theme.bgSubtle }}>
      <LessonStudyPlayerMobile
        courseId={courseId}
        initialLessonId={initialLessonId}
        bankLessonId={bankLessonId}
        sessionToken={resolvedSessionToken}
        accessCode={params.accessCode ? String(params.accessCode) : undefined}
        freeTrialFirstLesson={String((params as any).freeTrialFirstLesson ?? "") === "1"}
        api={studyApi}
        renderMath={(tex) => <MathContent tex={tex} autoHeight />}
        renderVideoPlayer={({ videoUrl, seekToSec, resumeSec, paused, onProgressSec, onRefreshVideoUrl }) => (
          <VideoPlayer
            key={videoUrl}
            url={videoUrl}
            paused={paused}
            hideSpeedControl
            onRefreshUrl={onRefreshVideoUrl}
            seekToSec={seekToSec}
            resumeSec={resumeSec}
            onTimeUpdate={(sec, dur) => onProgressSec(sec, dur ?? 0)}
          />
        )}
        onOpenQuickAsk={(prefill) => {
          openQuickAskWithContext({
            promptText: prefill.promptText,
            contextKind: prefill.contextKind === "bank_question" ? "bank" : "lesson",
            contextId: prefill.contextId,
            contextLabel: prefill.contextLabel,
          });
        }}
        onBack={handleExitToLobby}
      />
    </SafeAreaView>
  );
}

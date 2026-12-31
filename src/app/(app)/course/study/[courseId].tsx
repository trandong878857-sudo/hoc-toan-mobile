// HOCGIHOCDI_LESSON_PLAYER_4STEPS_MOBILE_V1
import React, { useMemo } from "react";
import { SafeAreaView } from "react-native";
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

export default function CourseLessonStudyScreen() {
  const router = useRouter();
  const { token } = useAuth();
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
    <SafeAreaView style={{ flex: 1, backgroundColor: "#F8FAFC" }}>
      <LessonStudyPlayerMobile
        courseId={courseId}
        initialLessonId={initialLessonId}
        bankLessonId={bankLessonId}
        sessionToken={resolvedSessionToken}
        accessCode={params.accessCode ? String(params.accessCode) : undefined}
        freeTrialFirstLesson={String((params as any).freeTrialFirstLesson ?? '') === '1'}
        api={studyApi}
        renderMath={(tex) => <MathContent tex={tex} autoHeight />}
        renderVideoPlayer={({ videoUrl, seekToSec, resumeSec, onProgressSec, onRefreshVideoUrl }) => (
          <VideoPlayer
            key={videoUrl}
            url={videoUrl}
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
        onBack={() => {
          if (router.canGoBack()) {
            router.back();
          } else {
            router.replace('/(app)/(tabs)/courses');
          }
        }}
      />
    </SafeAreaView>
  );
}

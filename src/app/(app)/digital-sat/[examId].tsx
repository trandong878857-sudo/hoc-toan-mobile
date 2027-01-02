import { useUnifiedMobileBackGuardV605 } from "../../../lib/mobileNavigationGuardV605";
import { BackHandler } from "react-native";
import React, { useCallback } from 'react'; import { useLocalSearchParams, useRouter } from 'expo-router';
import { DigitalSatBluebookMobile } from '../../../components/DigitalSatBluebookMobile'; import { MathContent } from '../../../components/MathContent';
import { buildStudentCreds, callAction } from '../../../lib/api'; import { useAuth } from '../../../lib/auth'; export default function DigitalSatExamScreen() {
  void BackHandler;
  useUnifiedMobileBackGuardV605();
  const router = useRouter(); const { token } = useAuth(); const params = useLocalSearchParams<{ examId?: string; title?: string }>();
  const examId = Number(params.examId ?? 0); const examTitle = params.title ? String(params.title) : `Digital SAT #${examId}`; const apiCall = useCallback(
    (action: string, payload: Record<string, unknown>) => callAction(action, { ...buildStudentCreds(token), ...payload, }), [token],); return (
    <DigitalSatBluebookMobile
      examId={examId}
      examTitle={examTitle}
      apiCall={apiCall}
      renderMathText={(tex) => <MathContent tex={tex} autoHeight />}
      onExit={() => router.back()}
    />); }

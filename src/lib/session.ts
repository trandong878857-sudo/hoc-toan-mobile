import { safeParseJsonV605 } from "./runtimeSafetyV605";
import * as SecureStore from 'expo-secure-store'; import type { StudentSummary, TeacherSummary } from './api'; const SESSION_KEY = 'ht-student-session';
const LEGACY_PROFILE_KEY = 'ht-student-profile'; type SavedSession = { token: string; student: StudentSummary };
export async function saveSession(token: string, student: StudentSummary): Promise<void> { const payload: SavedSession = { token, student };
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(payload), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY, });
  await SecureStore.deleteItemAsync(LEGACY_PROFILE_KEY).catch(() => undefined); }
export async function loadSession(): Promise<SavedSession | null> { const raw = await SecureStore.getItemAsync(SESSION_KEY); if (!raw) return null; try {
    const parsed = safeParseJsonV605(raw) as Partial<SavedSession>; if (typeof parsed.token !== 'string' || !parsed.student) return null;
    return { token: parsed.token, student: parsed.student }; } catch { return null; } }
export async function clearSession(): Promise<void> { await SecureStore.deleteItemAsync(SESSION_KEY);
  await SecureStore.deleteItemAsync(LEGACY_PROFILE_KEY).catch(() => undefined); }
const TEACHER_SESSION_KEY = 'ht-teacher-session'; export type SavedTeacherSession = { kind: 'teacher' | 'owner'; token: string; teacher: TeacherSummary | null;
}; export async function saveTeacherSession(session: SavedTeacherSession): Promise<void> {
  await SecureStore.setItemAsync(TEACHER_SESSION_KEY, JSON.stringify(session), { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY, }); }
export async function loadTeacherSession(): Promise<SavedTeacherSession | null> { const raw = await SecureStore.getItemAsync(TEACHER_SESSION_KEY);
  if (!raw) return null; try { const parsed = safeParseJsonV605(raw) as Partial<SavedTeacherSession>;
    if (typeof parsed.token !== 'string' || (parsed.kind !== 'teacher' && parsed.kind !== 'owner')) { return null; }
    return { kind: parsed.kind, token: parsed.token, teacher: parsed.teacher ?? null }; } catch { return null; } }
export async function clearTeacherSession(): Promise<void> { await SecureStore.deleteItemAsync(TEACHER_SESSION_KEY); }

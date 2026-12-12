// Phiên đăng nhập học sinh: lưu vào SecureStore (Keychain/Keystore),
// KHÔNG lưu vào AsyncStorage thường. Token + hồ sơ gộp trong MỘT khóa JSON
// để tránh ghi dở dang (token mồ côi khi ghi khóa thứ hai lỗi).
import * as SecureStore from 'expo-secure-store';
import type { StudentSummary, TeacherSummary } from './api';

const SESSION_KEY = 'ht-student-session';
// Khóa hồ sơ của bản GĐ0 đầu tiên (đã gộp vào SESSION_KEY) — dọn khi ghi/xóa.
const LEGACY_PROFILE_KEY = 'ht-student-profile';

type SavedSession = { token: string; student: StudentSummary };

export async function saveSession(token: string, student: StudentSummary): Promise<void> {
  const payload: SavedSession = { token, student };
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(payload), {
    // Phiên chỉ dùng trên máy này, không đồng bộ qua iCloud Keychain.
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
  await SecureStore.deleteItemAsync(LEGACY_PROFILE_KEY).catch(() => undefined);
}

export async function loadSession(): Promise<SavedSession | null> {
  const raw = await SecureStore.getItemAsync(SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedSession>;
    if (typeof parsed.token !== 'string' || !parsed.student) return null;
    return { token: parsed.token, student: parsed.student };
  } catch {
    // Dữ liệu cũ/hỏng (vd bản GĐ0 đầu lưu token trần): coi như chưa đăng nhập.
    return null;
  }
}

export async function clearSession(): Promise<void> {
  await SecureStore.deleteItemAsync(SESSION_KEY);
  await SecureStore.deleteItemAsync(LEGACY_PROFILE_KEY).catch(() => undefined);
}

// Phiên giáo viên: GV ngoài giữ teacherToken, chủ sở hữu giữ token cookie.
// Lưu riêng khóa với phiên học sinh; một máy chỉ đăng nhập một vai tại một lúc
// (auth.tsx xóa phiên vai kia khi đăng nhập).

const TEACHER_SESSION_KEY = 'ht-teacher-session';

export type SavedTeacherSession = {
  kind: 'teacher' | 'owner';
  token: string;
  teacher: TeacherSummary | null;
};

export async function saveTeacherSession(session: SavedTeacherSession): Promise<void> {
  await SecureStore.setItemAsync(TEACHER_SESSION_KEY, JSON.stringify(session), {
    keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
  });
}

export async function loadTeacherSession(): Promise<SavedTeacherSession | null> {
  const raw = await SecureStore.getItemAsync(TEACHER_SESSION_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SavedTeacherSession>;
    if (typeof parsed.token !== 'string' || (parsed.kind !== 'teacher' && parsed.kind !== 'owner')) {
      return null;
    }
    return { kind: parsed.kind, token: parsed.token, teacher: parsed.teacher ?? null };
  } catch {
    return null;
  }
}

export async function clearTeacherSession(): Promise<void> {
  await SecureStore.deleteItemAsync(TEACHER_SESSION_KEY);
}

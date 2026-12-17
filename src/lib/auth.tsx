import { useQueryClient } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Dimensions, Platform } from 'react-native';
import {
  ApiError,
  getOwnerLoginEmail,
  getStudentDashboardBySession,
  getTeacherSession,
  logStudentLogin,
  loginStudentWithPassword,
  loginTeacherWithPassword,
  ownerLogin,
  ownerLogout,
  setOwnerCookieToken,
  studentLogout,
  teacherLogout,
  verifyEmailLoginCode,
  verifyTeacherLoginCode,
  type LoginMethod,
  type StudentSummary,
  type TeacherCreds,
  type TeacherSummary,
} from './api';
import {
  clearSession,
  clearTeacherSession,
  loadSession,
  loadTeacherSession,
  saveSession,
  saveTeacherSession,
  type SavedTeacherSession,
} from './session';

export type TeacherAuth = {
  kind: 'teacher' | 'owner';
  token: string;
  teacher: TeacherSummary | null;
  creds: TeacherCreds;
};

type AuthState = {
  loading: boolean;
  role: 'student' | 'teacher' | null;
  teacherAuth: TeacherAuth | null;
  loginTeacherWithPassword: (email: string, password: string) => Promise<void>;
  loginTeacherWithCode: (email: string, code: string) => Promise<void>;
  syncTeacher: (next: TeacherSummary) => void;
  logoutTeacher: () => Promise<void>;
  token: string | null;
  student: StudentSummary | null;
  adoptSession: (token: string, student: StudentSummary, method?: LoginMethod) => Promise<void>;
  /** Cập nhật hồ sơ từ dashboard (vd className sau quên mật khẩu) vào state + SecureStore. */
  syncStudent: (next: StudentSummary) => void;
  loginWithPassword: (email: string, password: string) => Promise<void>;
  loginWithCode: (email: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
};

function deviceInfo() {
  const { width, height } = Dimensions.get('window');
  const isTablet = Math.min(width, height) >= 600;
  return {
    deviceType: isTablet ? ('tablet' as const) : ('phone' as const),
    deviceLabel: `${Platform.OS === 'ios' ? 'iOS' : 'Android'} ${Platform.Version}`,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? '',
  };
}

const AuthContext = createContext<AuthState | null>(null);

// SecureStore/Keychain trên iOS có thể treo lâu khi app ký lại bằng AltServer;
// quá 4 giây coi như chưa có phiên để app không kẹt màn trắng khởi động.
function withSessionTimeout<T>(promise: Promise<T>): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
  ]);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(true);
  const [token, setToken] = useState<string | null>(null);
  const [student, setStudent] = useState<StudentSummary | null>(null);
  const [teacherSession, setTeacherSession] = useState<SavedTeacherSession | null>(null);
  // Token hiện tại dạng ref để request nền kiểm tra mình còn đúng phiên cũ
  // hay người dùng đã đăng xuất/đăng nhập tài khoản khác trong lúc chờ.
  const tokenRef = useRef<string | null>(null);
  const applyToken = useCallback((next: string | null) => {
    tokenRef.current = next;
    setToken(next);
  }, []);

  useEffect(() => {
    (async () => {
      let saved: Awaited<ReturnType<typeof loadSession>> = null;
      try {
        saved = await withSessionTimeout(loadSession());
      } catch {
        // SecureStore lỗi (dữ liệu khôi phục hỏng khóa...): coi như chưa đăng nhập.
        saved = null;
      }
      const savedTeacher = await withSessionTimeout(loadTeacherSession()).catch(() => null);
      if (savedTeacher) {
        if (savedTeacher.kind === 'owner') setOwnerCookieToken(savedTeacher.token);
        setTeacherSession(savedTeacher);
        setLoading(false);
        if (savedTeacher.kind === 'teacher') {
          try {
            const res = await getTeacherSession(savedTeacher.token);
            if (!res.teacher) throw new ApiError('Phiên hết hạn', { status: 401 });
            const next = { ...savedTeacher, teacher: res.teacher };
            setTeacherSession(next);
            void saveTeacherSession(next).catch(() => undefined);
          } catch (err) {
            if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
              await clearTeacherSession().catch(() => undefined);
              queryClient.clear();
              setTeacherSession(null);
            }
          }
        }
        return;
      }
      if (!saved) {
        setLoading(false);
        return;
      }
      // Vào app ngay bằng hồ sơ cục bộ; xác minh phiên ở nền để mạng chập
      // chờn không giữ học sinh ở màn hình chờ.
      applyToken(saved.token);
      setStudent(saved.student);
      setLoading(false);
      try {
        await getStudentDashboardBySession(saved.token);
      } catch (err) {
        // Chỉ xóa phiên khi server xác nhận phiên hết hạn/không hợp lệ.
        // Mất mạng hoặc lỗi máy chủ tạm thời thì GIỮ phiên cục bộ để học sinh
        // không bị đăng xuất oan khi mở app lúc mạng chập chờn.
        if (
          err instanceof ApiError &&
          (err.status === 401 || err.status === 403) &&
          tokenRef.current === saved.token
        ) {
          await clearSession().catch(() => undefined);
          queryClient.clear();
          applyToken(null);
          setStudent(null);
        }
      }
    })();
  }, [applyToken, queryClient]);

  const adoptSession = useCallback(
    async (nextToken: string, nextStudent: StudentSummary, method?: LoginMethod) => {
      await clearTeacherSession().catch(() => undefined);
      setOwnerCookieToken(null);
      setTeacherSession(null);
      await saveSession(nextToken, nextStudent);
      applyToken(nextToken);
      setStudent(nextStudent);
      if (method) {
        // Ghi nhận đăng nhập cho thống kê nhiệm vụ; lỗi không ảnh hưởng đăng nhập.
        void logStudentLogin(nextToken, method, deviceInfo()).catch(() => undefined);
      }
    },
    [applyToken],
  );

  const syncStudent = useCallback(
    (next: StudentSummary) => {
      const currentToken = tokenRef.current;
      if (!currentToken) return;
      setStudent((prev) => {
        if (
          prev &&
          prev.id === next.id &&
          prev.name === next.name &&
          prev.className === next.className &&
          prev.email === next.email &&
          prev.hasPassword === next.hasPassword
        ) {
          return prev;
        }
        void saveSession(currentToken, next).catch(() => undefined);
        return next;
      });
    },
    [],
  );

  const loginWithPassword = useCallback(
    async (email: string, password: string) => {
      const res = await loginStudentWithPassword(email, password);
      await adoptSession(res.sessionToken, res.student, 'password');
    },
    [adoptSession],
  );

  const loginWithCode = useCallback(
    async (email: string, code: string) => {
      const res = await verifyEmailLoginCode(email, code);
      await adoptSession(res.sessionToken, res.student, 'email_code');
    },
    [adoptSession],
  );

  const logout = useCallback(async () => {
    const currentToken = token;
    // Xóa phiên cục bộ + cache TRƯỚC để giao diện phản hồi ngay cả khi mất
    // mạng, và người dùng sau trên cùng máy không thấy dữ liệu của người trước.
    applyToken(null);
    setStudent(null);
    queryClient.clear();
    await clearSession().catch(() => undefined);
    if (currentToken) {
      // Báo server hủy phiên dạng fire-and-forget, không chặn giao diện.
      void studentLogout(currentToken).catch(() => undefined);
    }
  }, [token, queryClient, applyToken]);

  const adoptTeacherSession = useCallback(async (session: SavedTeacherSession) => {
    await clearSession().catch(() => undefined);
    applyToken(null);
    setStudent(null);
    queryClient.clear();
    await saveTeacherSession(session);
    setOwnerCookieToken(session.kind === 'owner' ? session.token : null);
    setTeacherSession(session);
  }, [applyToken, queryClient]);

  const loginTeacherWithPasswordCb = useCallback(
    async (email: string, password: string) => {
      const owner = await getOwnerLoginEmail().catch(() => ({ email: null }));
      if (owner.email && email.trim().toLowerCase() === owner.email) {
        const ownerToken = await ownerLogin(password);
        await adoptTeacherSession({ kind: 'owner', token: ownerToken, teacher: null });
        return;
      }
      const res = await loginTeacherWithPassword(email.trim(), password);
      await adoptTeacherSession({ kind: 'teacher', token: res.sessionToken, teacher: res.teacher });
    },
    [adoptTeacherSession],
  );

  const loginTeacherWithCodeCb = useCallback(
    async (email: string, code: string) => {
      const res = await verifyTeacherLoginCode(email.trim(), code);
      await adoptTeacherSession({ kind: 'teacher', token: res.sessionToken, teacher: res.teacher });
    },
    [adoptTeacherSession],
  );

  const syncTeacher = useCallback((next: TeacherSummary) => {
    setTeacherSession((prev) => {
      if (!prev || prev.kind !== 'teacher') return prev;
      const updated: SavedTeacherSession = { ...prev, teacher: next };
      void saveTeacherSession(updated).catch(() => undefined);
      return updated;
    });
  }, []);

  const logoutTeacher = useCallback(async () => {
    const current = teacherSession;
    setTeacherSession(null);
    queryClient.clear();
    await clearTeacherSession().catch(() => undefined);
    if (current?.kind === 'owner') {
      await ownerLogout().catch(() => undefined);
      setOwnerCookieToken(null);
    } else if (current) {
      void teacherLogout(current.token).catch(() => undefined);
    }
  }, [teacherSession, queryClient]);

  const teacherAuth = useMemo<TeacherAuth | null>(() => {
    if (!teacherSession) return null;
    return {
      kind: teacherSession.kind,
      token: teacherSession.token,
      teacher: teacherSession.teacher,
      creds: teacherSession.kind === 'teacher' ? { teacherToken: teacherSession.token } : {},
    };
  }, [teacherSession]);

  const value = useMemo<AuthState>(
    () => ({
      loading,
      role: teacherSession ? 'teacher' : token ? 'student' : null,
      teacherAuth,
      loginTeacherWithPassword: loginTeacherWithPasswordCb,
      loginTeacherWithCode: loginTeacherWithCodeCb,
      syncTeacher,
      logoutTeacher,
      token,
      student,
      adoptSession,
      syncStudent,
      loginWithPassword,
      loginWithCode,
      logout,
    }),
    [
      loading,
      teacherSession,
      teacherAuth,
      loginTeacherWithPasswordCb,
      loginTeacherWithCodeCb,
      syncTeacher,
      logoutTeacher,
      token,
      student,
      adoptSession,
      syncStudent,
      loginWithPassword,
      loginWithCode,
      logout,
    ],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải dùng trong AuthProvider');
  return ctx;
}

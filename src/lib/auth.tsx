import AsyncStorage from '@react-native-async-storage/async-storage';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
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
  isAccountFrozenV99Error,
  isHostSealedWaitingKeysError,
  isSessionExpiredError,
  logStudentLogin,
  loginStudentWithPassword,
  loginTeacherWithPassword,
  ownerLogin,
  ownerLogout,
  registerSessionExpiredHandler,
  registerStudent,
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
  registerStudentAccount: (input: {
    name: string;
    email: string;
    password: string;
    grade: '10' | '11' | '12';
    province?: string;
    schoolName?: string;
  }) => Promise<void>;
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
function withSessionTimeout<T>(promise: Promise<T>, ms = 4000): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}

async function clearStaleAsyncStorageAuth(): Promise<void> {
  await AsyncStorage.multiRemove([
    'ht-student-session',
    'ht-student-token',
    'ht-teacher-token',
    'ht-onboarding-skipped',
  ]).catch(() => undefined);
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
  const teacherSessionRef = useRef<SavedTeacherSession | null>(null);
  const expiringRef = useRef(false);
  const applyToken = useCallback((next: string | null) => {
    tokenRef.current = next;
    setToken(next);
  }, []);
  const applyTeacherSession = useCallback((next: SavedTeacherSession | null) => {
    teacherSessionRef.current = next;
    setTeacherSession(next);
  }, []);

  const forceClearExpiredSession = useCallback(async () => {
    if (expiringRef.current) return;
    expiringRef.current = true;
    try {
      applyToken(null);
      setStudent(null);
      applyTeacherSession(null);
      setOwnerCookieToken(null);
      queryClient.clear();
      await Promise.all([
        clearSession().catch(() => undefined),
        clearTeacherSession().catch(() => undefined),
        clearStaleAsyncStorageAuth(),
      ]);
      try {
        router.replace('/login');
      } catch {
        // Navigator sẽ tự chuyển sang /login qua Stack.Protected khi role === null.
      }
    } finally {
      expiringRef.current = false;
    }
  }, [applyToken, applyTeacherSession, queryClient]);

  // Đăng ký callback toàn cục vào tầng API: hễ gặp 401 hoặc thông điệp hết hạn phiên,
  // tự động xóa sạch token chết, xóa cache React Query và đưa thẳng về /login.
  useEffect(() => {
    registerSessionExpiredHandler(() => {
      if (tokenRef.current || teacherSessionRef.current) {
        void forceClearExpiredSession();
      }
    });
    return () => {
      registerSessionExpiredHandler(null);
    };
  }, [forceClearExpiredSession]);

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
        applyTeacherSession(savedTeacher);
        setLoading(false);
        if (savedTeacher.kind === 'teacher') {
          try {
            const res = await getTeacherSession(savedTeacher.token);
            if (!res.teacher) throw new ApiError('Phiên giáo viên đã hết hạn', { status: 401 });
            const next = { ...savedTeacher, teacher: res.teacher };
            applyTeacherSession(next);
            void saveTeacherSession(next).catch(() => undefined);
          } catch (err) {
            if (!isHostSealedWaitingKeysError(err) && (isSessionExpiredError(err) || isAccountFrozenV99Error(err))) {
              await forceClearExpiredSession();
            }
          }
        }
        return;
      }
      if (!saved) {
        setLoading(false);
        return;
      }
      // Kiểm tra phiên học sinh với máy chủ ngay lúc khởi động (giới hạn 5 giây để mạng chậm
      // không treo splash): nếu phiên đã hết hạn -> xóa sạch và mở thẳng màn Đăng nhập /login
      // thay vì rơi vào tab Hôm nay báo lỗi lặp vô hạn!
      try {
        const verified = await withSessionTimeout(getStudentDashboardBySession(saved.token), 5000);
        if (verified && verified.student) {
          const freshStudent: StudentSummary = {
            ...saved.student,
            id: verified.student.id,
            name: verified.student.name,
            className: verified.student.className ?? saved.student.className,
            email: verified.student.email ?? saved.student.email,
            hasPassword: verified.student.hasPassword,
            grade: verified.profile?.grade || saved.student.grade || null,
            province: verified.profile?.province || verified.student.province || saved.student.province || null,
            schoolName: verified.student.schoolName || saved.student.schoolName || null,
          };
          applyToken(saved.token);
          setStudent(freshStudent);
          void saveSession(saved.token, freshStudent).catch(() => undefined);
        } else {
          // Quá thời gian chờ (mạng chập chờn): tạm dùng phiên cục bộ để không đăng xuất oan.
          applyToken(saved.token);
          setStudent(saved.student);
        }
      } catch (err) {
        if (!isHostSealedWaitingKeysError(err) && (isSessionExpiredError(err) || isAccountFrozenV99Error(err))) {
          await clearSession().catch(() => undefined);
          await clearStaleAsyncStorageAuth();
          queryClient.clear();
          applyToken(null);
          setStudent(null);
        } else {
          // Mất mạng / lỗi máy chủ tạm thời -> giữ phiên cục bộ.
          applyToken(saved.token);
          setStudent(saved.student);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [applyToken, applyTeacherSession, forceClearExpiredSession, queryClient]);

  const adoptSession = useCallback(
    async (nextToken: string, nextStudent: StudentSummary, method?: LoginMethod) => {
      await clearTeacherSession().catch(() => undefined);
      setOwnerCookieToken(null);
      applyTeacherSession(null);
      await saveSession(nextToken, nextStudent);
      applyToken(nextToken);
      setStudent(nextStudent);
      if (method) {
        // Ghi nhận đăng nhập cho thống kê nhiệm vụ; lỗi không ảnh hưởng đăng nhập.
        void logStudentLogin(nextToken, method, deviceInfo()).catch(() => undefined);
      }
    },
    [applyToken, applyTeacherSession],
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
          prev.hasPassword === next.hasPassword &&
          prev.grade === next.grade &&
          prev.province === next.province &&
          prev.schoolName === next.schoolName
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

  const registerStudentAccount = useCallback(
    async (input: {
      name: string;
      email: string;
      password: string;
      grade: '10' | '11' | '12';
      province?: string;
      schoolName?: string;
    }) => {
      const res = await registerStudent(input);
      const mergedStudent: StudentSummary = {
        ...res.student,
        grade: res.student.grade || input.grade,
        province: res.student.province || input.province?.trim() || '',
        schoolName: res.student.schoolName || input.schoolName?.trim() || '',
      };
      await adoptSession(res.sessionToken, mergedStudent, 'password');
      try {
        router.replace('/(app)/onboarding');
      } catch {
        // Stack.Protected sẽ đưa học sinh vào không gian học & Cổng cam kết
      }
    },
    [adoptSession],
  );

  const logout = useCallback(async () => {
    const currentToken = tokenRef.current;
    // Xóa phiên cục bộ + cache TRƯỚC để giao diện phản hồi ngay cả khi mất
    // mạng, và người dùng sau trên cùng máy không thấy dữ liệu của người trước.
    applyToken(null);
    setStudent(null);
    queryClient.clear();
    await Promise.all([
      clearSession().catch(() => undefined),
      clearStaleAsyncStorageAuth(),
    ]);
    try {
      router.replace('/login');
    } catch {
      // ignore
    }
    if (currentToken) {
      // Báo server hủy phiên dạng fire-and-forget, không chặn giao diện.
      void studentLogout(currentToken).catch(() => undefined);
    }
  }, [queryClient, applyToken]);

  const adoptTeacherSession = useCallback(async (session: SavedTeacherSession) => {
    await clearSession().catch(() => undefined);
    applyToken(null);
    setStudent(null);
    queryClient.clear();
    await saveTeacherSession(session);
    setOwnerCookieToken(session.kind === 'owner' ? session.token : null);
    applyTeacherSession(session);
  }, [applyToken, applyTeacherSession, queryClient]);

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
      teacherSessionRef.current = updated;
      void saveTeacherSession(updated).catch(() => undefined);
      return updated;
    });
  }, []);

  const logoutTeacher = useCallback(async () => {
    const current = teacherSessionRef.current;
    applyTeacherSession(null);
    queryClient.clear();
    await Promise.all([
      clearTeacherSession().catch(() => undefined),
      clearStaleAsyncStorageAuth(),
    ]);
    try {
      router.replace('/login');
    } catch {
      // ignore
    }
    if (current?.kind === 'owner') {
      await ownerLogout().catch(() => undefined);
      setOwnerCookieToken(null);
    } else if (current) {
      void teacherLogout(current.token).catch(() => undefined);
    }
  }, [applyTeacherSession, queryClient]);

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
      registerStudentAccount,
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
      registerStudentAccount,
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

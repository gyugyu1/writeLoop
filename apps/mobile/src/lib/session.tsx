import * as SecureStore from "expo-secure-store";
import {
  createContext,
  type PropsWithChildren,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { getCurrentUser, login, loginWithApple, loginWithSocial, logout } from "./api";
import { currentAuthGeneration, onAuthSessionExpired } from "./auth-expiry";
import { invalidateHomeReads, setHomeReadUser } from "./api/home-read-cache";
import { clearIncompleteLoop } from "./incomplete-loop";
import { forgetRememberedVillages } from "./lobby3d/village-storage";
import { forgetRememberedLayouts } from "./lobby3d/layout-storage";
import { forgetRememberedHouses } from "./house-upgrade-storage";
import { clearPracticeFeedbackState } from "./practice-feedback-state";
import { ReflectionArrivalProvider } from "./now-in-english/reflection-arrival";
import { cancelReflectionNotice } from "./now-in-english/reflection-notifications";
import { WeeklyLetterProvider } from "./weekly-letter-arrival";
import { cancelWeeklyNotices } from "./weekly-letter-notifications";
import { getSessionStorageOwner, releaseSessionStorageOwner, setActiveStorageOwnerScope } from "./storage-owner";
import type { AppleLoginRequest, AuthUser, LoginRequest, SocialLoginResult, SocialProvider } from "./types";

type SessionContextValue = {
  currentUser: AuthUser | null | undefined;
  isHydrating: boolean;
  refreshSession: () => Promise<AuthUser | null>;
  setSessionUser: (user: AuthUser | null) => void;
  signIn: (request: LoginRequest) => Promise<AuthUser>;
  signInWithApple: (request: AppleLoginRequest) => Promise<AuthUser>;
  signInWithSocial: (provider: SocialProvider) => Promise<SocialLoginResult>;
  signOut: () => Promise<void>;
};

const SessionContext = createContext<SessionContextValue | null>(null);
const SESSION_USER_CACHE_KEY = "writeloop_session_user";

function cancelAccountNotices(id: number) {
  return Promise.all([cancelReflectionNotice(id), cancelWeeklyNotices(id)]);
}

async function readCachedSessionUser(): Promise<AuthUser | null> {
  const rawValue = await SecureStore.getItemAsync(SESSION_USER_CACHE_KEY);
  if (!rawValue) {
    return null;
  }

  try {
    return JSON.parse(rawValue) as AuthUser;
  } catch {
    await SecureStore.deleteItemAsync(SESSION_USER_CACHE_KEY);
    return null;
  }
}

async function writeCachedSessionUser(user: AuthUser) {
  await SecureStore.setItemAsync(SESSION_USER_CACHE_KEY, JSON.stringify(user));
}

async function clearCachedSessionUser() {
  await SecureStore.deleteItemAsync(SESSION_USER_CACHE_KEY);
}

export function SessionProvider({ children }: PropsWithChildren) {
  const [currentUser, setCurrentUser] = useState<AuthUser | null | undefined>(undefined);
  const [isHydrating, setIsHydrating] = useState(true);
  const currentUserRef = useRef<AuthUser | null | undefined>(undefined);
  const refreshRequestIdRef = useRef(0);
  const pendingSignOut = useRef<Promise<void> | null>(null);

  const [confirmedOwner, setConfirmedOwner] = useState<ReturnType<typeof getSessionStorageOwner>>(null);
  const applySessionUser = useCallback((user: AuthUser | null, confirmed = true) => {
    if (user && pendingSignOut.current) return;
    if (!user && currentUserRef.current) {
      void forgetRememberedVillages();
      void forgetRememberedHouses();
    }
    const previous = currentUserRef.current;
    if (previous && previous.id !== user?.id) void cancelAccountNotices(previous.id);
    setActiveStorageOwnerScope(user?.id);
    if (confirmed) setConfirmedOwner(getSessionStorageOwner(user?.id));
    setHomeReadUser(user?.id ?? null);
    currentUserRef.current = user;
    setCurrentUser(user);
    setIsHydrating(false);

    if (user) {
      return writeCachedSessionUser(user);
    } else {
      return clearCachedSessionUser();
    }
  }, []);

  const invalidateRefreshRequests = useCallback(() => {
    refreshRequestIdRef.current += 1;
  }, []);

  const refreshSession = useCallback(async () => {
    if (pendingSignOut.current) return null;
    const requestId = refreshRequestIdRef.current + 1;
    refreshRequestIdRef.current = requestId;

    try {
      const user = await getCurrentUser();
      if (refreshRequestIdRef.current === requestId) {
        applySessionUser(user);
      }
      return user;
    } catch {
      if (refreshRequestIdRef.current === requestId) invalidateHomeReads();
      const fallbackUser =
        currentUserRef.current !== undefined ? currentUserRef.current : await readCachedSessionUser();
      if (refreshRequestIdRef.current === requestId) {
        applySessionUser(fallbackUser ?? null, false);
      }
      return fallbackUser ?? null;
    }
  }, [applySessionUser]);

  const setSessionUser = useCallback(
    (user: AuthUser | null) => {
      invalidateRefreshRequests();
      applySessionUser(user);
    },
    [applySessionUser, invalidateRefreshRequests]
  );

  const signIn = useCallback(
    async (request: LoginRequest) => {
      if (pendingSignOut.current) await pendingSignOut.current;
      const user = await login(request);
      invalidateRefreshRequests();
      applySessionUser(user);
      return user;
    },
    [applySessionUser, invalidateRefreshRequests]
  );

  const signInWithSocial = useCallback(
    async (provider: SocialProvider) => {
      if (pendingSignOut.current) await pendingSignOut.current;
      const result = await loginWithSocial(provider);
      if (result.status === "logged_in") {
        invalidateRefreshRequests();
        applySessionUser(result.user);
      }
      return result;
    },
    [applySessionUser, invalidateRefreshRequests]
  );

  const signInWithApple = useCallback(
    async (request: AppleLoginRequest) => {
      if (pendingSignOut.current) await pendingSignOut.current;
      const user = await loginWithApple(request);
      invalidateRefreshRequests();
      applySessionUser(user);
      return user;
    },
    [applySessionUser, invalidateRefreshRequests]
  );

  const signOut = useCallback(() => {
    if (pendingSignOut.current) return pendingSignOut.current;
    invalidateRefreshRequests();
    // 홈을 떠난 뒤 도착한 주문 응답도 첫 await부터 이전 계정의 것으로 판별한다.
    const noticeCleanup = currentUserRef.current ? cancelAccountNotices(currentUserRef.current.id) : undefined;
    setConfirmedOwner(null);
    setActiveStorageOwnerScope(null);
    setHomeReadUser(null);
    currentUserRef.current = null;
    setCurrentUser(null);
    const clearVillages = forgetRememberedVillages();
    const clearHouses = forgetRememberedHouses();
    pendingSignOut.current = logout()
      .finally(async () => {
        try {
          await clearIncompleteLoop();
        } finally {
          await Promise.all([forgetRememberedLayouts(), clearVillages, clearHouses, noticeCleanup]);
          clearPracticeFeedbackState();
          await applySessionUser(null);
        }
      })
      .finally(() => {
        pendingSignOut.current = null;
      });
    return pendingSignOut.current;
  }, [applySessionUser, invalidateRefreshRequests]);

  useEffect(
    () =>
      // 로그인이 끝나면(토큰 갱신 거절 등, lib/api.ts) 사용자를 비워 쓰기 화면이 로그인 화면으로 보내게 한다.
      // 서버 로그아웃과 기기 정리(이어 쓰기 상태·로비 배치)는 하지 않는다. 같은 계정으로 다시 로그인하면 쓰던 것을 이어 간다.
      // 기기 저장소의 주인 범위는 그 계정으로 둔다. 화면을 떠나며 저장하는 초안(도장 카드·영어일기)이 그 계정 것으로 남아
      // 다시 로그인하면 보이고, 다른 계정이 로그인하면 주인이 바뀌어 보이지 않는다.
      onAuthSessionExpired((generation) => {
        // 만료로 넘어간 세대가 지금 세대일 때만 적용한다. 그사이 다른 계정이 로그인했으면 그 계정을 비우지 않는다
        if (generation !== currentAuthGeneration()) {
          return;
        }
        // 이미 로그아웃(또는 아직 사용자를 모름)이면 할 일이 없다. 진행 중인 세션 확인도 무효로 하지 않는다
        // (첫 실행에서 무효로 하면 그 확인이 결과를 반영하지 못해 불러오는 중에 멈췄다)
        if (!currentUserRef.current) {
          return;
        }
        invalidateRefreshRequests();
        void cancelAccountNotices(currentUserRef.current.id);
        setConfirmedOwner(null);
        releaseSessionStorageOwner();
        setHomeReadUser(null);
        void forgetRememberedVillages();
        void forgetRememberedHouses();
        currentUserRef.current = null;
        setCurrentUser(null);
        setIsHydrating(false);
        void clearCachedSessionUser();
      }),
    [invalidateRefreshRequests]
  );

  useEffect(() => {
    let cancelled = false;

    const hydrateSession = async () => {
      const requestId = refreshRequestIdRef.current;
      const cachedUser = await readCachedSessionUser();
      if (cancelled || requestId !== refreshRequestIdRef.current) {
        return;
      }

      if (cachedUser) {
        applySessionUser(cachedUser, false);
      }

      await refreshSession();
    };

    void hydrateSession();

    return () => {
      cancelled = true;
      invalidateRefreshRequests();
      setHomeReadUser(null);
    };
  }, [applySessionUser, invalidateRefreshRequests, refreshSession]);

  const value = useMemo(
    () => ({
      currentUser,
      isHydrating,
      refreshSession,
      setSessionUser,
      signIn,
      signInWithApple,
      signInWithSocial,
      signOut
    }),
    [currentUser, isHydrating, refreshSession, setSessionUser, signIn, signInWithApple, signInWithSocial, signOut]
  );

  return (
    <SessionContext.Provider value={value}>
      <WeeklyLetterProvider owner={confirmedOwner}>
        <ReflectionArrivalProvider owner={confirmedOwner}>{children}</ReflectionArrivalProvider>
      </WeeklyLetterProvider>
    </SessionContext.Provider>
  );
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error("useSession must be used within SessionProvider");
  }

  return context;
}

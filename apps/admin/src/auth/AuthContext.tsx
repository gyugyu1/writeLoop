import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { onUnauthorized } from "../api/client";
import type { AuthUser } from "../api/types";
import { errorMessage } from "../lib/format";

type Status = "loading" | "anonymous" | "authenticated" | "unreachable";

interface AuthState {
  status: Status;
  user: AuthUser | null;
  /** 관리자 권한이 없어 로그아웃시킨 계정 */
  deniedEmail: string | null;
  error: string;
  login: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const value = useContext(AuthContext);
  if (!value) throw new Error("AuthProvider 밖에서 useAuth를 불렀어요.");
  return value;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [deniedEmail, setDeniedEmail] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  const signOutLocally = useCallback(() => {
    setUser(null);
    setStatus("anonymous");
  }, []);

  /** 관리자만 들여보낸다. 관리자가 아니면 세션을 바로 끊는다. */
  const accept = useCallback(
    async (next: AuthUser) => {
      if (next.admin === true) {
        setDeniedEmail(null);
        setUser(next);
        setStatus("authenticated");
        return;
      }
      await api.logout().catch(() => undefined);
      setDeniedEmail(next.email);
      signOutLocally();
    },
    [signOutLocally]
  );

  useEffect(() => onUnauthorized(signOutLocally), [signOutLocally]);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    api.me().then(
      (next) => {
        if (cancelled) return;
        if (next) void accept(next);
        else signOutLocally();
      },
      (cause: { status?: number }) => {
        if (cancelled) return;
        if (cause?.status === 401) {
          signOutLocally();
        } else {
          setError(errorMessage(cause));
          setStatus("unreachable");
        }
      }
    );
    return () => {
      cancelled = true;
    };
  }, [attempt, accept, signOutLocally]);

  const value = useMemo<AuthState>(
    () => ({
      status,
      user,
      deniedEmail,
      error,
      login: async (email, password, rememberMe) => {
        setDeniedEmail(null);
        await accept(await api.login(email, password, rememberMe));
      },
      logout: async () => {
        await api.logout();
        signOutLocally();
      },
      retry: () => setAttempt((current) => current + 1)
    }),
    [status, user, deniedEmail, error, accept, signOutLocally]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

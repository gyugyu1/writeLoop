import { BarChart3, ClipboardCheck, Lightbulb, LogOut, MessageSquare, Settings } from "lucide-react";
import { createContext, useContext, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { api } from "../api";
import { useAuth } from "../auth/AuthContext";
import { errorMessage } from "../lib/format";
import { useIsDesktop } from "../lib/useMediaQuery";
import { useResource } from "../lib/useResource";

const SECTIONS = [
  { to: "/", label: "대시보드", short: "대시보드", icon: BarChart3 },
  { to: "/reviews", label: "피드백 검수", short: "검수", icon: ClipboardCheck },
  { to: "/inbox", label: "의견·버그 제보함", short: "제보함", icon: MessageSquare },
  { to: "/prompts", label: "프롬프트·힌트", short: "프롬프트", icon: Lightbulb },
  { to: "/settings", label: "운영 설정", short: "설정", icon: Settings }
];

const InboxBadgeContext = createContext<() => void>(() => {});

/** 제보 상태를 바꾼 뒤 내비게이션의 미처리 건수를 다시 읽는다. */
export const useRefreshInboxBadge = () => useContext(InboxBadgeContext);

export function AppShell() {
  const { user, logout } = useAuth();
  const { pathname } = useLocation();
  const desktop = useIsDesktop();
  const [logoutError, setLogoutError] = useState("");
  const counts = useResource(`inbox-badge:${pathname}`, () => api.userFeedback({ size: 1 }));
  const unprocessed = counts.data?.counts.newCount ?? 0;

  const signOut = async () => {
    setLogoutError("");
    try {
      await logout();
    } catch (cause) {
      setLogoutError(errorMessage(cause, "로그아웃하지 못했어요."));
    }
  };

  const nav = (
    <nav className={desktop ? "side-nav" : "bottom-nav"} aria-label="주 메뉴">
      {SECTIONS.map(({ to, label, short, icon: Icon }) => (
        <NavLink key={to} to={to} end={to === "/"} className="nav-link">
          <Icon size={desktop ? 18 : 22} aria-hidden />
          <span>{desktop ? label : short}</span>
          {to === "/inbox" && unprocessed > 0 ? (
            <span className="nav-badge" aria-label={`미처리 제보 ${unprocessed}건`}>
              {unprocessed > 99 ? "99+" : unprocessed}
            </span>
          ) : null}
        </NavLink>
      ))}
    </nav>
  );

  const account = (
    <div className="account">
      <span className="account-email">{user?.email}</span>
      <button type="button" className="button ghost" onClick={() => void signOut()}>
        <LogOut size={16} aria-hidden />
        로그아웃
      </button>
      {logoutError ? (
        <span className="field-error" role="alert">
          {logoutError}
        </span>
      ) : null}
    </div>
  );

  const brand = (
    <div className="brand">
      <img src="/icon.svg" alt="" width={28} height={28} />
      <strong>WriteLoop Admin</strong>
    </div>
  );

  return (
    <InboxBadgeContext.Provider value={() => void counts.reload()}>
      <div className={desktop ? "shell shell-desktop" : "shell shell-mobile"}>
        {desktop ? (
          <aside className="sidebar">
            {brand}
            {nav}
            {account}
          </aside>
        ) : (
          <header className="top-bar">
            {brand}
            {account}
          </header>
        )}
        <main className="content">
          <Outlet />
        </main>
        {desktop ? null : nav}
      </div>
    </InboxBadgeContext.Provider>
  );
}

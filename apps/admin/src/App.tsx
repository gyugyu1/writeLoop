import { type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AuthProvider, useAuth } from "./auth/AuthContext";
import { LoginPage } from "./auth/LoginPage";
import { ErrorNotice, Loading } from "./components/ui";
import { DashboardPage } from "./pages/dashboard/DashboardPage";
import { InboxPage } from "./pages/InboxPage";
import { PromptsPage } from "./pages/prompts/PromptsPage";
import { ReviewsPage } from "./pages/reviews/ReviewsPage";
import { SessionDetailPage } from "./pages/reviews/SessionDetailPage";
import { SettingsPage } from "./pages/settings/SettingsPage";
import { AppShell } from "./shell/AppShell";

function RequireAdmin({ children }: { children: ReactNode }) {
  const { status, error, retry } = useAuth();
  const location = useLocation();

  if (status === "loading") return <Loading label="로그인 상태를 확인하고 있어요." />;
  if (status === "unreachable") return <ErrorNotice message={`서버에 연결하지 못했어요. ${error}`} onRetry={retry} />;
  if (status !== "authenticated") {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  }
  return children;
}

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          element={
            <RequireAdmin>
              <AppShell />
            </RequireAdmin>
          }
        >
          <Route path="/" element={<DashboardPage />} />
          <Route path="/reviews" element={<ReviewsPage />} />
          <Route path="/reviews/sessions/:sessionId" element={<SessionDetailPage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="/prompts" element={<PromptsPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}

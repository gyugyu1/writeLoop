import { ShieldAlert } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { ErrorNotice, Field, Loading } from "../components/ui";
import { errorMessage } from "../lib/format";
import { useAuth } from "./AuthContext";

export function LoginPage() {
  const { status, deniedEmail, login } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  if (status === "authenticated") {
    const from = (location.state as { from?: string } | null)?.from ?? "/";
    return <Navigate to={from} replace />;
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError("");
    try {
      await login(email.trim(), password, rememberMe);
    } catch (cause) {
      setError(errorMessage(cause, "로그인하지 못했어요."));
    } finally {
      setPending(false);
    }
  };

  return (
    <main className="login">
      <form className="card login-card" onSubmit={submit}>
        <div className="brand">
          <img src="/icon.svg" alt="" width={40} height={40} />
          <h1>WriteLoop Admin</h1>
        </div>
        {status === "loading" ? <Loading label="로그인 상태를 확인하고 있어요." /> : null}
        {deniedEmail ? (
          <div className="notice notice-error" role="alert">
            <ShieldAlert size={20} aria-hidden />
            <span>
              <strong>접근 권한이 없어요.</strong> {deniedEmail} 계정은 관리자가 아니어서 로그아웃했어요.
            </span>
          </div>
        ) : null}
        <Field label="이메일">
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="비밀번호">
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <label className="check">
          <input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} />
          로그인 상태 유지
        </label>
        {error ? <ErrorNotice message={error} /> : null}
        <button type="submit" className="button primary" disabled={pending}>
          {pending ? "로그인 중..." : "로그인"}
        </button>
        <p className="muted">관리자 계정으로만 들어올 수 있어요.</p>
      </form>
    </main>
  );
}

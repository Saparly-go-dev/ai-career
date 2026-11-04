import { useState } from "react";
import type { FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { ApiError, api } from "../api";
import type { User } from "../api";
import { useAuth } from "../auth";
import { PathScene } from "../components/Illustrations";
import { errorMessage, useI18n } from "../i18n";

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { t } = useI18n();
  const { user, signIn } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isRegister = mode === "register";
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  if (user) return <Navigate to={from} replace />;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const body = isRegister ? { email, password, full_name: fullName, consent } : { email, password };
      const result = await api<{ access_token: string; user: User }>(`/auth/${mode}`, {
        method: "POST",
        body,
      });
      signIn(result.access_token, result.user);
    } catch (caught) {
      setError(errorMessage(t, caught instanceof ApiError ? caught.code : undefined));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page auth-layout">
      <div className="auth-form">
        <h1>{t(isRegister ? "auth.register.title" : "auth.login.title")}</h1>
        <form className="form" onSubmit={submit}>
          {isRegister && (
            <label>
              {t("auth.name")}
              <input required maxLength={120} autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </label>
          )}
          <label>
            {t("auth.email")}
            <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label>
            {t("auth.password")}
            <input
              required
              type="password"
              minLength={isRegister ? 8 : undefined}
              autoComplete={isRegister ? "new-password" : "current-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            {isRegister && <small className="muted">{t("auth.passwordHint")}</small>}
          </label>
          {isRegister && (
            <label className="inline consent-check">
              <input required type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>
                {t("consent.check")}{" "}
                <Link to="/privacy" target="_blank">
                  {t("consent.more")}
                </Link>
              </span>
            </label>
          )}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button primary" disabled={busy}>
            {t(isRegister ? "auth.register.submit" : "auth.login.submit")}
          </button>
        </form>
        <p className="auth-links">
          <Link to={isRegister ? "/login" : "/register"} state={location.state}>
            {t(isRegister ? "auth.toLogin" : "auth.toRegister")}
          </Link>
          {!isRegister && <Link to="/forgot-password">{t("auth.forgot")}</Link>}
        </p>
      </div>
      <PathScene />
    </div>
  );
}

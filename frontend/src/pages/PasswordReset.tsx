import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ApiError, api } from "../api";
import { useAuth } from "../auth";
import { errorMessage, useI18n } from "../i18n";

export function ForgotPassword() {
  const { t, lang } = useI18n();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/forgot-password", { method: "POST", body: { email, language: lang } });
      setSent(true);
    } catch (caught) {
      setError(errorMessage(t, caught instanceof ApiError ? caught.code : undefined));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page narrow">
      <h1>{t("reset.forgotTitle")}</h1>
      {sent ? (
        <p className="success" role="status">{t("reset.sent")}</p>
      ) : (
        <form className="form" onSubmit={submit}>
          <p className="muted">{t("reset.forgotHint")}</p>
          <label>
            {t("auth.email")}
            <input required type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button primary" disabled={busy}>
            {t("reset.send")}
          </button>
        </form>
      )}
      <p>
        <Link to="/login">{t("reset.toLogin")}</Link>
      </p>
    </div>
  );
}

export function ResetPassword() {
  const { t } = useI18n();
  const { signOut } = useAuth();
  const [params] = useSearchParams();
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const token = params.get("token") ?? "";

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/reset-password", { method: "POST", body: { token, password } });
      // Старые сессии после смены пароля больше не действуют.
      signOut();
      setDone(true);
    } catch (caught) {
      setError(errorMessage(t, caught instanceof ApiError ? caught.code : undefined));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page narrow">
      <h1>{t("reset.title")}</h1>
      {done ? (
        <p className="success" role="status">{t("reset.done")}</p>
      ) : !token ? (
        <p className="error" role="alert">{t("error.invalid_reset_token")}</p>
      ) : (
        <form className="form" onSubmit={submit}>
          <label>
            {t("reset.newPassword")}
            <input
              required
              type="password"
              minLength={8}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <small className="muted">{t("auth.passwordHint")}</small>
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button primary" disabled={busy}>
            {t("reset.submit")}
          </button>
        </form>
      )}
      <p>
        <Link to={error || !token ? "/forgot-password" : "/login"}>
          {t(error || !token ? "reset.again" : "reset.toLogin")}
        </Link>
      </p>
    </div>
  );
}

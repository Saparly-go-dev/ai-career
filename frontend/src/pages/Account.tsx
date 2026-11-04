import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ApiError, api } from "../api";
import type { User } from "../api";
import { useAuth } from "../auth";
import { errorMessage, useI18n } from "../i18n";

export function Account() {
  const { t, lang } = useI18n();
  const { user, updateUser, signOut } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consentError, setConsentError] = useState(false);
  const [busy, setBusy] = useState(false);

  if (!user) return null;
  const locale = lang === "tk" ? "tk-TM" : lang;

  async function toggleConsent() {
    setConsentError(false);
    try {
      updateUser(
        await api<User>("/auth/consent", { method: "PUT", body: { accepted: !user!.consent_at } }),
      );
    } catch {
      setConsentError(true);
    }
  }

  async function deleteAccount(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/auth/me", { method: "DELETE", body: { password } });
      signOut();
      navigate("/");
    } catch (caught) {
      setError(errorMessage(t, caught instanceof ApiError ? caught.code : undefined));
      setBusy(false);
    }
  }

  return (
    <div className="page narrow-wide">
      <h1>{t("account.title")}</h1>

      <section className="card">
        <dl className="pairs">
          <dt>{t("auth.name")}</dt>
          <dd>{user.full_name}</dd>
          <dt>{t("auth.email")}</dt>
          <dd>{user.email}</dd>
          <dt>{t("admin.created")}</dt>
          <dd>{new Date(user.created_at).toLocaleDateString(locale)}</dd>
        </dl>
      </section>

      <section className="card">
        <h2>{t("account.consent")}</h2>
        <p>{t("consent.text")}</p>
        <p className={user.consent_at ? "status-on" : "status-off"}>
          {user.consent_at
            ? t("account.consentGiven", { date: new Date(user.consent_at).toLocaleDateString(locale) })
            : t("account.consentMissing")}
        </p>
        {consentError && <p className="error" role="alert">{t("common.error")}</p>}
        <div className="actions">
          <button type="button" className="button" onClick={toggleConsent}>
            {t(user.consent_at ? "account.withdraw" : "consent.accept")}
          </button>
          <Link className="button" to="/privacy">
            {t("consent.more")}
          </Link>
        </div>
      </section>

      <section className="card danger-zone">
        <h2>{t("account.delete")}</h2>
        <p>{t("account.deleteText")}</p>
        {confirming ? (
          <form className="form" onSubmit={deleteAccount}>
            <label>
              {t("account.deletePassword")}
              <input
                required
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {error && <p className="error" role="alert">{error}</p>}
            <div className="actions">
              <button className="button danger" disabled={busy}>
                {t("account.deleteConfirm")}
              </button>
              <button type="button" className="button" onClick={() => setConfirming(false)}>
                {t("admin.cancel")}
              </button>
            </div>
          </form>
        ) : (
          <button type="button" className="button danger" onClick={() => setConfirming(true)}>
            {t("account.delete")}
          </button>
        )}
      </section>
    </div>
  );
}

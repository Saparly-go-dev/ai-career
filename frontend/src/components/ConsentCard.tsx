import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import type { User } from "../api";
import { useAuth } from "../auth";
import { useI18n } from "../i18n";

/** Без согласия данные не уходят во внешний сервис ИИ: сервер тоже это проверяет. */
export function ConsentCard() {
  const { t } = useI18n();
  const { updateUser } = useAuth();
  const [failed, setFailed] = useState(false);

  async function accept() {
    setFailed(false);
    try {
      updateUser(await api<User>("/auth/consent", { method: "PUT", body: { accepted: true } }));
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="consent-card card">
      <h3>{t("consent.title")}</h3>
      <p>{t("consent.text")}</p>
      {failed && <p className="error" role="alert">{t("common.error")}</p>}
      <div className="actions">
        <button type="button" className="button primary" onClick={accept}>
          {t("consent.accept")}
        </button>
        <Link className="button" to="/privacy">
          {t("consent.more")}
        </Link>
      </div>
    </div>
  );
}

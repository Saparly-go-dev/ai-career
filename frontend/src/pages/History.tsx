import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import type { Assessment, Career } from "../api";
import { useI18n } from "../i18n";

export function History() {
  const { t, lang } = useI18n();
  const [items, setItems] = useState<Assessment[] | null>(null);
  const [careers, setCareers] = useState<Career[]>([]);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api<Assessment[]>("/assessments").then(setItems).catch(() => setFailed(true));
    api<Career[]>("/careers").then(setCareers).catch(() => undefined);
  }, []);

  if (failed) return <p className="page error">{t("common.error")}</p>;
  if (!items) return <p className="page muted">{t("common.loading")}</p>;

  const titleOf = (slug: string) => careers.find((c) => c.slug === slug)?.i18n[lang].title ?? slug;

  return (
    <div className="page">
      <div className="section-head">
        <h1>{t("history.title")}</h1>
        <Link className="button primary" to="/assessment">
          {t("history.new")}
        </Link>
      </div>
      {items.length === 0 && <p className="muted">{t("history.empty")}</p>}
      <ul className="history">
        {items.map((item) => {
          const recommendation =
            item.recommendations.find((r) => r.language === lang) ?? item.recommendations[0];
          const top = recommendation?.result.recommendations.slice(0, 3) ?? [];
          return (
            <li key={item.id} className="card">
              <div>
                <p className="muted small">{new Date(item.created_at).toLocaleDateString(lang === "tk" ? "tk-TM" : lang)}</p>
                <h3>
                  <span className="code-chip">{item.profile.code}</span>
                  {top.length ? top.map((r) => titleOf(r.career_slug)).join(", ") : t("history.noRecs")}
                </h3>
              </div>
              <Link className="button" to={`/results/${item.id}`}>
                {t("history.open")}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

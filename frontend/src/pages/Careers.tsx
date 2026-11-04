import { useEffect, useMemo, useState } from "react";
import { api } from "../api";
import type { Career } from "../api";
import { TypeIcon } from "../components/Illustrations";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n";

const LETTERS = ["R", "I", "A", "S", "E", "C"];

export function Careers() {
  const { t, lang } = useI18n();
  const [careers, setCareers] = useState<Career[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [letter, setLetter] = useState("");

  useEffect(() => {
    api<Career[]>("/careers").then(setCareers).catch(() => setFailed(true));
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return (careers ?? [])
      .filter((career) => !letter || career.riasec[0] === letter)
      .filter((career) => {
        const text = career.i18n[lang];
        return `${text.title} ${text.description}`.toLocaleLowerCase().includes(needle);
      })
      .sort((a, b) => a.i18n[lang].title.localeCompare(b.i18n[lang].title, lang));
  }, [careers, query, letter, lang]);

  if (failed) return <p className="page error">{t("common.error")}</p>;
  if (!careers) return <p className="page muted">{t("common.loading")}</p>;

  return (
    <div className="page">
      <h1>{t("careers.title")}</h1>
      <div className="filters">
        <input
          type="search"
          aria-label={t("careers.search")}
          placeholder={t("careers.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select aria-label={t("careers.all")} value={letter} onChange={(event) => setLetter(event.target.value)}>
          <option value="">{t("careers.all")}</option>
          {LETTERS.map((item) => (
            <option key={item} value={item}>
              {item}: {t(`dim.${item}` as StringKey)}
            </option>
          ))}
        </select>
      </div>
      {visible.length === 0 && <p className="muted">{t("careers.empty")}</p>}
      <ul className="career-grid">
        {visible.map((career) => (
          <li key={career.slug} className="card">
            <div className="career-card-head">
              <span className="type-badge">
                <TypeIcon letter={career.riasec[0]} />
              </span>
              <span className="code-chip">{career.riasec}</span>
            </div>
            <h3>{career.i18n[lang].title}</h3>
            <p>{career.i18n[lang].description}</p>
            <p className="muted small">
              {t("careers.keySkills")}:{" "}
              {career.skills.map((skill) => t(`skillName.${skill}` as StringKey)).join(", ")}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}

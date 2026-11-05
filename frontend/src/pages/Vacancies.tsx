import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api";
import type { Vacancy } from "../api";
import { TypeIcon } from "../components/Illustrations";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n";

const CITIES = ["ashgabat", "turkmenabat", "dashoguz", "mary", "balkanabat"];
const EMPLOYMENT = ["full_time", "part_time", "internship"];
const EXPERIENCE = ["none", "1_3", "3_plus"];

export function Vacancies() {
  const { t, lang } = useI18n();
  const [params, setParams] = useSearchParams();
  const [vacancies, setVacancies] = useState<Vacancy[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("");
  const [employment, setEmployment] = useState("");
  const [experience, setExperience] = useState("");
  const careerSlug = params.get("career");

  useEffect(() => {
    api<Vacancy[]>("/vacancies").then(setVacancies).catch(() => setFailed(true));
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return (vacancies ?? [])
      .filter((vacancy) => !careerSlug || vacancy.career.slug === careerSlug)
      .filter((vacancy) => !city || vacancy.city === city)
      .filter((vacancy) => !employment || vacancy.employment === employment)
      .filter((vacancy) => !experience || vacancy.experience === experience)
      .filter((vacancy) => {
        const text = vacancy.career.i18n[lang];
        return `${text.title} ${text.description} ${vacancy.company}`.toLocaleLowerCase().includes(needle);
      })
      .sort((a, b) => a.career.i18n[lang].title.localeCompare(b.career.i18n[lang].title, lang));
  }, [vacancies, careerSlug, city, employment, experience, query, lang]);

  if (failed) return <p className="page error">{t("common.error")}</p>;
  if (!vacancies) return <p className="page muted">{t("common.loading")}</p>;

  const selected = vacancies.find((vacancy) => vacancy.career.slug === careerSlug);

  return (
    <div className="page">
      <h1>{t("vacancies.title")}</h1>
      <p className="data-notice">{t("vacancies.demo")}</p>

      <div className="filters">
        <input
          type="search"
          aria-label={t("vacancies.search")}
          placeholder={t("vacancies.search")}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select aria-label={t("vacancies.allCities")} value={city} onChange={(event) => setCity(event.target.value)}>
          <option value="">{t("vacancies.allCities")}</option>
          {CITIES.map((item) => (
            <option key={item} value={item}>
              {t(`city.${item}` as StringKey)}
            </option>
          ))}
        </select>
        <select
          aria-label={t("vacancies.allEmployment")}
          value={employment}
          onChange={(event) => setEmployment(event.target.value)}
        >
          <option value="">{t("vacancies.allEmployment")}</option>
          {EMPLOYMENT.map((item) => (
            <option key={item} value={item}>
              {t(`employment.${item}` as StringKey)}
            </option>
          ))}
        </select>
        <select
          aria-label={t("vacancies.allExperience")}
          value={experience}
          onChange={(event) => setExperience(event.target.value)}
        >
          <option value="">{t("vacancies.allExperience")}</option>
          {EXPERIENCE.map((item) => (
            <option key={item} value={item}>
              {t(`experience.${item}` as StringKey)}
            </option>
          ))}
        </select>
      </div>

      {careerSlug && (
        <p className="career-filter">
          <span>{selected?.career.i18n[lang].title ?? careerSlug}</span>
          <button type="button" className="link-button" onClick={() => setParams({})}>
            {t("vacancies.showAll")}
          </button>
        </p>
      )}

      {visible.length === 0 && <p className="muted">{t("vacancies.empty")}</p>}

      <ul className="career-grid">
        {visible.map((vacancy) => {
          const text = vacancy.career.i18n[lang];
          return (
            <li key={vacancy.id} className="card vacancy-card">
              <div className="career-card-head">
                <span className="type-badge">
                  <TypeIcon letter={vacancy.career.riasec[0]} />
                </span>
                <span className="code-chip">{t("vacancies.demoChip")}</span>
              </div>
              <h3>{text.title}</h3>
              <p className="vacancy-company">
                {vacancy.company} · {t(`city.${vacancy.city}` as StringKey)}
              </p>
              <p>{text.description}</p>
              <ul className="vacancy-tags">
                <li>{t(`employment.${vacancy.employment}` as StringKey)}</li>
                <li>{t(`experience.${vacancy.experience}` as StringKey)}</li>
              </ul>
              <p className="muted small">
                {t("careers.keySkills")}:{" "}
                {vacancy.career.skills.map((skill) => t(`skillName.${skill}` as StringKey)).join(", ")}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

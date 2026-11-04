import { Link } from "react-router-dom";
import { HeroScene, LETTERS, Reveal, TypeIcon } from "../components/Illustrations";
import { useI18n } from "../i18n";
import type { StringKey } from "../i18n";

export function Home() {
  const { t } = useI18n();
  const steps = [1, 2, 3, 4] as const;
  return (
    <div className="page home">
      <section className="hero">
        <div className="hero-copy">
          <h1>{t("home.title")}</h1>
          <p className="lead">{t("home.lead")}</p>
          <div className="actions">
            <Link className="button primary" to="/assessment">
              {t("home.cta")}
            </Link>
            <Link className="button" to="/careers">
              {t("home.browse")}
            </Link>
          </div>
          <p className="muted small">{t("home.duration")}</p>
        </div>
        <HeroScene />
      </section>

      <section>
        <h2>{t("home.types")}</h2>
        <p className="muted">{t("home.typesLead")}</p>
        <div className="type-grid">
          {LETTERS.map((letter, index) => (
            <Reveal key={letter} delay={index * 60} className="type-card">
              <span className="type-badge">
                <TypeIcon letter={letter} />
              </span>
              <div>
                <h3>{t(`dim.${letter}` as StringKey)}</h3>
                <p className="muted small">{t(`dimHint.${letter}` as StringKey)}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </section>

      <section>
        <h2>{t("home.how")}</h2>
        <ol className="steps">
          {steps.map((step, index) => (
            <li key={step}>
              <Reveal delay={index * 80}>
                <h3>{t(`home.step${step}.title`)}</h3>
                <p>{t(`home.step${step}.text`)}</p>
              </Reveal>
            </li>
          ))}
        </ol>
        <p className="muted small">{t("home.note")}</p>
      </section>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError, api } from "../api";
import type { Assessment, Career, Recommendation } from "../api";
import { useAuth } from "../auth";
import { ConsentCard } from "../components/ConsentCard";
import { Hexagon } from "../components/Hexagon";
import { TypeIcon } from "../components/Illustrations";
import { errorMessage, useI18n } from "../i18n";
import type { Lang, StringKey } from "../i18n";

function humanize(slug: string) {
  return slug.replace(/-/g, " ");
}

function RatingControl({ recommendation, onRated }: { recommendation: Recommendation; onRated: (r: Recommendation) => void }) {
  const { t } = useI18n();
  const rate = async (rating: number) => {
    const updated = await api<Recommendation>(`/recommendations/${recommendation.id}/rating`, {
      method: "PUT",
      body: { rating },
    });
    onRated(updated);
  };
  return (
    <div className="rating">
      <span>{recommendation.rating ? t("results.rated") : t("results.rate")}</span>
      <div role="group" aria-label={t("results.rate")}>
        {[1, 2, 3, 4, 5].map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={recommendation.rating === value}
            className={recommendation.rating === value ? "selected" : undefined}
            onClick={() => rate(value).catch(() => undefined)}
          >
            {value}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Results() {
  const { id } = useParams();
  const { t, lang } = useI18n();
  const { user } = useAuth();
  const [assessment, setAssessment] = useState<Assessment | null>(null);
  const [careers, setCareers] = useState<Career[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Запрос к LLM платный, поэтому повторный эффект в StrictMode не должен отправлять его снова.
  const autoStarted = useRef(false);

  const generate = useCallback(
    async (assessmentId: number, language: Lang) => {
      setGenerating(true);
      setError(null);
      try {
        const recommendation = await api<Recommendation>(`/assessments/${assessmentId}/recommendations`, {
          method: "POST",
          body: { language },
        });
        setAssessment((current) =>
          current && {
            ...current,
            recommendations: [...current.recommendations.filter((r) => r.language !== language), recommendation],
          },
        );
      } catch (caught) {
        setError(errorMessage(t, caught instanceof ApiError ? caught.code : undefined));
      } finally {
        setGenerating(false);
      }
    },
    [t],
  );

  useEffect(() => {
    api<Career[]>("/careers").then(setCareers).catch(() => undefined);
    api<Assessment>(`/assessments/${id}`)
      .then((loaded) => {
        setAssessment(loaded);
        if (loaded.recommendations.length === 0 && !autoStarted.current && user?.consent_at) {
          autoStarted.current = true;
          void generate(loaded.id, lang);
        }
      })
      .catch(() => setLoadError(true));
    // Загружаем один раз для каждого теста: смена языка не должна запускать генерацию сама.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loadError) return <p className="page muted">{t("notFound")}</p>;
  if (!assessment) return <p className="page muted">{t("common.loading")}</p>;

  const { profile } = assessment;
  const recommendation = assessment.recommendations.find((r) => r.language === lang);
  const careerBySlug = new Map(careers.map((career) => [career.slug, career]));
  const skills = Object.entries(profile.skills);

  const updateRecommendation = (updated: Recommendation) =>
    setAssessment({
      ...assessment,
      recommendations: assessment.recommendations.map((r) => (r.id === updated.id ? updated : r)),
    });

  return (
    <div className="page">
      <h1>{t("results.title")}</h1>

      <section className="card">
        <div className="section-head">
          <h2>{t("results.profile")}</h2>
          <p className="holland-code">
            <small>{t("results.code")}</small>
            <strong>{profile.code}</strong>
          </p>
        </div>
        <Hexagon scores={profile.riasec} />
        {skills.length > 0 && (
          <>
            <h3>{t("results.skills")}</h3>
            <ul className="skill-list">
              {skills.map(([key, value]) => (
                <li key={key}>
                  {t(`skillName.${key}` as StringKey)} <b>{value}/5</b>
                </li>
              ))}
            </ul>
          </>
        )}
        {assessment.free_text && (
          <>
            <h3>{t("results.note")}</h3>
            <p className="note">{assessment.free_text}</p>
          </>
        )}
      </section>

      <section>
        <h2>{t("results.careers")}</h2>

        {generating && (
          <p className="generating" role="status">
            <span className="spinner" aria-hidden="true" />
            {t("results.generating")}
          </p>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {!recommendation && !generating && !user?.consent_at && <ConsentCard />}
        {!recommendation && !generating && user?.consent_at && (
          <div className="empty-state">
            {assessment.recommendations.length > 0 && <p className="muted">{t("results.noLang")}</p>}
            <button type="button" className="button primary" onClick={() => generate(assessment.id, lang)}>
              {error
                ? t("results.retry")
                : t(assessment.recommendations.length > 0 ? "results.generateLang" : "results.generate")}
            </button>
          </div>
        )}

        {recommendation && (
          <>
            <p className="lead">{recommendation.result.summary}</p>
            <ol className="career-results">
              {recommendation.result.recommendations.map((item, index) => {
                const career = careerBySlug.get(item.career_slug);
                return (
                  <li
                    key={item.career_slug}
                    className="card career-result"
                    style={{ animationDelay: `${index * 90}ms` }}
                  >
                    <div className="career-head">
                      {career && (
                        <span className="type-badge">
                          <TypeIcon letter={career.riasec[0]} />
                        </span>
                      )}
                      <div className="career-title">
                        <h3>{career?.i18n[lang].title ?? humanize(item.career_slug)}</h3>
                        {career && <p className="muted">{career.i18n[lang].description}</p>}
                      </div>
                      <p className="match">
                        <strong>{item.match_percent}%</strong>
                        <small>{t("results.match")}</small>
                      </p>
                    </div>
                    <div className="match-bar" aria-hidden="true">
                      <span style={{ width: `${item.match_percent}%`, animationDelay: `${index * 90 + 150}ms` }} />
                    </div>
                    <div className="career-columns">
                      <div>
                        <h4>{t("results.why")}</h4>
                        <ul>{item.reasons.map((text) => <li key={text}>{text}</li>)}</ul>
                      </div>
                      {item.skill_gaps.length > 0 && (
                        <div>
                          <h4>{t("results.gaps")}</h4>
                          <ul>{item.skill_gaps.map((text) => <li key={text}>{text}</li>)}</ul>
                        </div>
                      )}
                      <div>
                        <h4>{t("results.path")}</h4>
                        <ol>{item.learning_path.map((text) => <li key={text}>{text}</li>)}</ol>
                      </div>
                    </div>
                    <p className="vacancy-link">
                      <Link to={`/vacancies?career=${item.career_slug}`}>{t("results.vacancies")}</Link>
                    </p>
                  </li>
                );
              })}
            </ol>
            <p className="muted small">{t("results.disclaimer")}</p>
            <RatingControl recommendation={recommendation} onRated={updateRecommendation} />
            <div className="actions">
              <Link className="button primary" to="/chat">
                {t("results.discuss")}
              </Link>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

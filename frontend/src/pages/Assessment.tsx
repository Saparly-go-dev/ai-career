import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api } from "../api";
import type { Assessment, Question } from "../api";
import { errorMessage, useI18n } from "../i18n";
import type { StringKey } from "../i18n";
import { storage } from "../storage";

const DRAFT_KEY = "assessment-draft";
const PAGE_SIZE = 6;
const SCALE = [1, 2, 3, 4, 5];

interface Draft {
  answers: Record<number, number>;
  freeText: string;
}

function loadDraft(): Draft {
  try {
    const saved = JSON.parse(storage.get(DRAFT_KEY) ?? "null");
    if (saved?.answers) return { answers: saved.answers, freeText: saved.freeText ?? "" };
  } catch {
    // Повреждённый черновик просто игнорируем.
  }
  return { answers: {}, freeText: "" };
}

function ScaleInput({
  question,
  value,
  onChange,
}: {
  question: Question;
  value: number | undefined;
  onChange: (value: number) => void;
}) {
  const { t, lang } = useI18n();
  const isSkill = question.kind === "skill";
  return (
    <fieldset className="question">
      <legend>{question.i18n[lang]}</legend>
      <div className="scale">
        {SCALE.map((option) => (
          <label key={option} className={value === option ? "selected" : undefined}>
            <input
              type="radio"
              name={`q${question.id}`}
              checked={value === option}
              onChange={() => onChange(option)}
            />
            <span>{isSkill ? option : t(`likert.${option}` as StringKey)}</span>
          </label>
        ))}
      </div>
      {isSkill && (
        <div className="scale-ends muted small">
          <span>{t("skill.low")}</span>
          <span>{t("skill.high")}</span>
        </div>
      )}
    </fieldset>
  );
}

export function AssessmentPage() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [questions, setQuestions] = useState<Question[] | null>(null);
  const [draft, setDraft] = useState<Draft>(loadDraft);
  const [page, setPage] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Question[]>("/questions")
      .then(setQuestions)
      .catch(() => setError(t("common.error")));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    storage.set(DRAFT_KEY, JSON.stringify(draft));
  }, [draft]);

  const pages = useMemo(() => {
    const interests = (questions ?? []).filter((q) => q.kind === "riasec");
    const skills = (questions ?? []).filter((q) => q.kind === "skill");
    const result: { title: StringKey; hint: StringKey; items: Question[] }[] = [];
    for (let i = 0; i < interests.length; i += PAGE_SIZE) {
      result.push({
        title: "assessment.interests",
        hint: "assessment.interestsHint",
        items: interests.slice(i, i + PAGE_SIZE),
      });
    }
    if (skills.length) {
      result.push({ title: "assessment.skills", hint: "assessment.skillsHint", items: skills });
    }
    result.push({ title: "assessment.goals", hint: "assessment.goalsHint", items: [] });
    return result;
  }, [questions]);

  if (!questions) {
    return <p className="page muted">{error ?? t("common.loading")}</p>;
  }

  const current = pages[page];
  const isLast = page === pages.length - 1;
  const answered = questions.filter((q) => draft.answers[q.id]).length;

  function goNext() {
    if (current.items.some((q) => !draft.answers[q.id])) {
      setError(t("assessment.answerAll"));
      return;
    }
    setError(null);
    setPage(page + 1);
    window.scrollTo(0, 0);
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const active = Object.fromEntries(questions!.map((q) => [q.id, draft.answers[q.id]]));
      const created = await api<Assessment>("/assessments", {
        method: "POST",
        body: { answers: active, free_text: draft.freeText },
      });
      storage.remove(DRAFT_KEY);
      navigate(`/results/${created.id}`);
    } catch (caught) {
      setError(errorMessage(t, caught instanceof ApiError ? caught.code : undefined));
      setBusy(false);
    }
  }

  return (
    <div className="page narrow-wide">
      <h1>{t("assessment.title")}</h1>
      <div
        className="progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={questions.length}
        aria-valuenow={answered}
      >
        <span style={{ width: `${(answered / questions.length) * 100}%` }} />
      </div>
      <p className="muted small">{t("assessment.answered", { done: answered, total: questions.length })}</p>

      <div key={page} className="step-in">
        <h2>{t(current.title)}</h2>
        <p className="muted">{t(current.hint)}</p>

        {current.items.map((question) => (
          <ScaleInput
            key={question.id}
            question={question}
            value={draft.answers[question.id]}
            onChange={(value) => {
              setError(null);
              setDraft({ ...draft, answers: { ...draft.answers, [question.id]: value } });
            }}
          />
        ))}
      </div>

      {isLast && (
        <>
          <textarea
            className="goals"
            rows={5}
            maxLength={2000}
            aria-label={t("assessment.goals")}
            placeholder={t("assessment.goalsPlaceholder")}
            value={draft.freeText}
            onChange={(event) => setDraft({ ...draft, freeText: event.target.value })}
          />
          <p className="data-notice small">{t("assessment.noteWarning")}</p>
        </>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      <div className="actions spread">
        <button
          type="button"
          className="button"
          disabled={page === 0}
          onClick={() => {
            setError(null);
            setPage(page - 1);
          }}
        >
          {t("assessment.back")}
        </button>
        {isLast ? (
          <button type="button" className="button primary" disabled={busy} onClick={submit}>
            {t("assessment.submit")}
          </button>
        ) : (
          <button type="button" className="button primary" onClick={goNext}>
            {t("assessment.next")}
          </button>
        )}
      </div>
    </div>
  );
}

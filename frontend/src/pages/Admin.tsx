import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { ApiError, api } from "../api";
import type { Career, EvalSummary, Metrics, Question, User } from "../api";
import { useAuth } from "../auth";
import { LANGS, errorMessage, useI18n } from "../i18n";
import type { Lang, StringKey } from "../i18n";

const SKILLS = [
  "analytical",
  "programming",
  "math",
  "communication",
  "leadership",
  "creativity",
  "technical",
  "languages",
  "organization",
  "empathy",
];
const LETTERS = ["R", "I", "A", "S", "E", "C"];
const EVAL_METRICS: [string, string][] = [
  ["hit_at_1", "Hit@1"],
  ["hit_at_3", "Hit@3"],
  ["hit_at_5", "Hit@5"],
  ["precision_at_5", "Precision@5"],
  ["mrr", "MRR"],
];
type Tab = "metrics" | "careers" | "questions" | "users";

const useErrorText = () => {
  const { t } = useI18n();
  return (caught: unknown) => errorMessage(t, caught instanceof ApiError ? caught.code : undefined);
};

function Stat({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
      {hint && <small>{hint}</small>}
    </div>
  );
}

function BarList({ rows }: { rows: [string, number][] }) {
  const max = Math.max(1, ...rows.map(([, value]) => value));
  return (
    <table className="bar-list">
      <tbody>
        {rows.map(([label, value]) => (
          <tr key={label} title={`${label}: ${value}`}>
            <th scope="row">{label}</th>
            <td className="score-bar" aria-hidden="true">
              <span style={{ width: `${(value / max) * 100}%` }} />
            </td>
            <td className="score-value">{value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const seconds = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(1)} s`);

function evalCell(summary: EvalSummary | undefined, metric: string, notRun: string) {
  const entry = summary?.metrics[metric];
  if (!entry || entry.mean === null) return notRun;
  const interval = entry.ci95 ? ` [${entry.ci95[0].toFixed(2)}–${entry.ci95[1].toFixed(2)}]` : "";
  return `${entry.mean.toFixed(2)}${interval}`;
}

function MetricsTab() {
  const { t } = useI18n();
  const [data, setData] = useState<Metrics | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    api<Metrics>("/admin/metrics").then(setData).catch(() => setFailed(true));
  }, []);

  if (failed) return <p className="error">{t("common.error")}</p>;
  if (!data) return <p className="muted">{t("common.loading")}</p>;

  const notRun = t("admin.evalNotRun");
  const { baseline, anthropic, openai, gemini } = data.evaluation ?? {};
  const providers: [string, EvalSummary | undefined][] = [
    ["Claude", anthropic],
    ["OpenAI", openai],
    ["Gemini", gemini],
  ];
  const ratingRows = ["5", "4", "3", "2", "1"].map(
    (value) => [value, data.rating.distribution[value] ?? 0] as [string, number],
  );

  return (
    <div className="admin-metrics">
      <div className="stats">
        <Stat label={t("admin.totalUsers")} value={data.totals.users} />
        <Stat label={t("admin.totalAssessments")} value={data.totals.assessments} />
        <Stat label={t("admin.totalRecs")} value={data.totals.recommendations} />
        <Stat label={t("admin.totalChats")} value={data.totals.chat_replies} />
        <Stat
          label={t("admin.avgRating")}
          value={data.rating.average === null ? "—" : `${data.rating.average} / 5`}
          hint={t("admin.ratingCount", { n: data.rating.count })}
        />
        <Stat label={t("admin.cost")} value={`$${data.usage.estimated_cost_usd.toFixed(2)}`} />
      </div>

      <section className="card">
        <h2>{t("admin.eval")}</h2>
        {!data.evaluation ? (
          <p className="muted">{t("admin.evalNone")}</p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("admin.evalMetric")}</th>
                  <th>{t("admin.evalBaseline")}</th>
                  {providers.map(([name]) => (
                    <th key={name}>{name}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {EVAL_METRICS.map(([metric, label]) => (
                  <tr key={metric}>
                    <th scope="row">{label}</th>
                    <td>{evalCell(baseline, metric, notRun)}</td>
                    {providers.map(([name, summary]) => (
                      <td key={name}>{evalCell(summary, metric, notRun)}</td>
                    ))}
                  </tr>
                ))}
                <tr>
                  <th scope="row">{t("admin.evalJaccard")}</th>
                  <td>—</td>
                  {providers.map(([name, summary]) => (
                    <td key={name}>{summary?.cross_language_jaccard?.toFixed(2) ?? notRun}</td>
                  ))}
                </tr>
                <tr>
                  <th scope="row">{t("admin.evalRuns")}</th>
                  <td>{baseline ? `${baseline.runs} (${baseline.errors})` : notRun}</td>
                  {providers.map(([name, summary]) => (
                    <td key={name}>{summary ? `${summary.runs} (${summary.errors})` : notRun}</td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="admin-columns">
        <section className="card">
          <h2>{t("admin.ratingDist")}</h2>
          {data.rating.count ? <BarList rows={ratingRows} /> : <p className="muted">{t("admin.noData")}</p>}
        </section>
        <section className="card">
          <h2>{t("admin.latency")}</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th />
                  <th>{t("admin.median")}</th>
                  <th>P95</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{t("admin.recLatency")}</th>
                  <td>{seconds(data.latency_ms.recommendation_median)}</td>
                  <td>{seconds(data.latency_ms.recommendation_p95)}</td>
                </tr>
                <tr>
                  <th scope="row">{t("admin.chatLatency")}</th>
                  <td>{seconds(data.latency_ms.chat_median)}</td>
                  <td>{seconds(data.latency_ms.chat_p95)}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <section className="card">
          <h2>{t("admin.usage")}</h2>
          <dl className="pairs">
            <dt>{t("admin.inputTokens")}</dt>
            <dd>{data.usage.input_tokens.toLocaleString()}</dd>
            <dt>{t("admin.outputTokens")}</dt>
            <dd>{data.usage.output_tokens.toLocaleString()}</dd>
            <dt>{t("admin.cachedTokens")}</dt>
            <dd>{data.usage.cache_read_input_tokens.toLocaleString()}</dd>
          </dl>
        </section>
        <section className="card">
          <h2>{t("admin.topCareers")}</h2>
          {data.top_careers.length ? <BarList rows={data.top_careers} /> : <p className="muted">{t("admin.noData")}</p>}
        </section>
        <section className="card">
          <h2>{t("admin.topCodes")}</h2>
          {data.top_codes.length ? <BarList rows={data.top_codes} /> : <p className="muted">{t("admin.noData")}</p>}
        </section>
        <section className="card">
          <h2>{t("admin.languages")}</h2>
          {Object.keys(data.languages).length ? (
            <BarList rows={Object.entries(data.languages)} />
          ) : (
            <p className="muted">{t("admin.noData")}</p>
          )}
        </section>
      </div>
    </div>
  );
}

// --- Профессии ---

function emptyCareer(): Omit<Career, "id"> {
  const blank = { title: "", description: "" };
  return { slug: "", riasec: "", skills: [], active: true, i18n: { ru: { ...blank }, en: { ...blank }, tk: { ...blank } } };
}

function CareerForm({
  initial,
  onDone,
}: {
  initial: (Omit<Career, "id"> & { id?: number }) | null;
  onDone: (saved: boolean) => void;
}) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [form, setForm] = useState(initial ?? emptyCareer());
  const [error, setError] = useState<string | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const { id, ...body } = form as Career;
    try {
      await api(id ? `/admin/careers/${id}` : "/admin/careers", { method: id ? "PUT" : "POST", body });
      onDone(true);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  const setText = (lang: Lang, field: "title" | "description", value: string) =>
    setForm({ ...form, i18n: { ...form.i18n, [lang]: { ...form.i18n[lang], [field]: value } } });

  return (
    <form className="form card" onSubmit={submit}>
      <div className="form-row">
        <label>
          {t("admin.slug")}
          <input required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value })} />
        </label>
        <label>
          {t("admin.riasec")}
          <input required maxLength={3} value={form.riasec} onChange={(e) => setForm({ ...form, riasec: e.target.value.toUpperCase() })} />
        </label>
      </div>
      <fieldset className="check-group">
        <legend>{t("careers.keySkills")}</legend>
        {SKILLS.map((skill) => (
          <label key={skill}>
            <input
              type="checkbox"
              checked={form.skills.includes(skill)}
              onChange={(e) =>
                setForm({
                  ...form,
                  skills: e.target.checked ? [...form.skills, skill] : form.skills.filter((item) => item !== skill),
                })
              }
            />
            {t(`skillName.${skill}` as StringKey)}
          </label>
        ))}
      </fieldset>
      {LANGS.map(({ code, label }) => (
        <fieldset key={code} className="lang-group">
          <legend>{label}</legend>
          <label>
            {t("admin.title_")}
            <input required maxLength={120} value={form.i18n[code].title} onChange={(e) => setText(code, "title", e.target.value)} />
          </label>
          <label>
            {t("admin.description")}
            <textarea required rows={2} maxLength={1000} value={form.i18n[code].description} onChange={(e) => setText(code, "description", e.target.value)} />
          </label>
        </fieldset>
      ))}
      <label className="inline">
        <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
        {t("admin.active")}
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="button primary">{t("admin.save")}</button>
        <button type="button" className="button" onClick={() => onDone(false)}>
          {t("admin.cancel")}
        </button>
      </div>
    </form>
  );
}

function CareersTab() {
  const { t, lang } = useI18n();
  const [items, setItems] = useState<Career[] | null>(null);
  const [editing, setEditing] = useState<Career | "new" | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    api<Career[]>("/admin/careers").then(setItems).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (failed) return <p className="error">{t("common.error")}</p>;
  if (!items) return <p className="muted">{t("common.loading")}</p>;
  if (editing) {
    return (
      <CareerForm
        initial={editing === "new" ? null : editing}
        onDone={(saved) => {
          setEditing(null);
          if (saved) load();
        }}
      />
    );
  }

  return (
    <>
      <div className="actions">
        <button type="button" className="button primary" onClick={() => setEditing("new")}>
          {t("admin.add")}
        </button>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("admin.title_")}</th>
              <th>RIASEC</th>
              <th>{t("admin.active")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((career) => (
              <tr key={career.id} className={career.active ? undefined : "disabled"}>
                <th scope="row">{career.i18n[lang].title}</th>
                <td>{career.riasec}</td>
                <td>{career.active ? t("admin.active") : t("admin.inactive")}</td>
                <td>
                  <button type="button" className="link-button" onClick={() => setEditing(career)}>
                    {t("admin.edit")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// --- Вопросы ---

function emptyQuestion(): Omit<Question, "id"> {
  return { kind: "riasec", dimension: "R", position: 0, active: true, i18n: { ru: "", en: "", tk: "" } };
}

function QuestionForm({
  initial,
  onDone,
}: {
  initial: Question | null;
  onDone: (saved: boolean) => void;
}) {
  const { t } = useI18n();
  const errorText = useErrorText();
  const [form, setForm] = useState<Omit<Question, "id"> & { id?: number }>(initial ?? emptyQuestion());
  const [error, setError] = useState<string | null>(null);
  const dimensions = form.kind === "riasec" ? LETTERS : SKILLS;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const { id, ...body } = form;
    try {
      await api(id ? `/admin/questions/${id}` : "/admin/questions", { method: id ? "PUT" : "POST", body });
      onDone(true);
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  return (
    <form className="form card" onSubmit={submit}>
      <div className="form-row">
        <label>
          {t("admin.kind")}
          <select
            value={form.kind}
            onChange={(e) => {
              const kind = e.target.value as Question["kind"];
              setForm({ ...form, kind, dimension: kind === "riasec" ? "R" : "analytical" });
            }}
          >
            <option value="riasec">{t("admin.kindRiasec")}</option>
            <option value="skill">{t("admin.kindSkill")}</option>
          </select>
        </label>
        <label>
          {t("admin.dimension")}
          <select value={form.dimension} onChange={(e) => setForm({ ...form, dimension: e.target.value })}>
            {dimensions.map((dimension) => (
              <option key={dimension} value={dimension}>
                {t((form.kind === "riasec" ? `dim.${dimension}` : `skillName.${dimension}`) as StringKey)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t("admin.position")}
          <input type="number" min={0} value={form.position} onChange={(e) => setForm({ ...form, position: Number(e.target.value) })} />
        </label>
      </div>
      {LANGS.map(({ code, label }) => (
        <label key={code}>
          {t("admin.text")} ({label})
          <textarea
            required
            rows={2}
            maxLength={300}
            value={form.i18n[code]}
            onChange={(e) => setForm({ ...form, i18n: { ...form.i18n, [code]: e.target.value } })}
          />
        </label>
      ))}
      <label className="inline">
        <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
        {t("admin.active")}
      </label>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="button primary">{t("admin.save")}</button>
        <button type="button" className="button" onClick={() => onDone(false)}>
          {t("admin.cancel")}
        </button>
      </div>
    </form>
  );
}

function QuestionsTab() {
  const { t, lang } = useI18n();
  const [items, setItems] = useState<Question[] | null>(null);
  const [editing, setEditing] = useState<Question | "new" | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    api<Question[]>("/admin/questions").then(setItems).catch(() => setFailed(true));
  }, []);
  useEffect(load, [load]);

  if (failed) return <p className="error">{t("common.error")}</p>;
  if (!items) return <p className="muted">{t("common.loading")}</p>;
  if (editing) {
    return (
      <QuestionForm
        initial={editing === "new" ? null : editing}
        onDone={(saved) => {
          setEditing(null);
          if (saved) load();
        }}
      />
    );
  }

  return (
    <>
      <div className="actions">
        <button type="button" className="button primary" onClick={() => setEditing("new")}>
          {t("admin.add")}
        </button>
      </div>
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("admin.text")}</th>
              <th>{t("admin.dimension")}</th>
              <th>{t("admin.active")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((question) => (
              <tr key={question.id} className={question.active ? undefined : "disabled"}>
                <th scope="row">{question.i18n[lang]}</th>
                <td>
                  {t((question.kind === "riasec" ? `dim.${question.dimension}` : `skillName.${question.dimension}`) as StringKey)}
                </td>
                <td>{question.active ? t("admin.active") : t("admin.inactive")}</td>
                <td>
                  <button type="button" className="link-button" onClick={() => setEditing(question)}>
                    {t("admin.edit")}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

// --- Пользователи ---

function UsersTab() {
  const { t, lang } = useI18n();
  const { user: me } = useAuth();
  const errorText = useErrorText();
  const [items, setItems] = useState<User[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<User[]>("/admin/users").then(setItems).catch((caught) => setError(errorText(caught)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(load, [load]);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      load();
    } catch (caught) {
      setError(errorText(caught));
    }
  }

  if (!items) return error ? <p className="error">{error}</p> : <p className="muted">{t("common.loading")}</p>;

  return (
    <>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("admin.name")}</th>
              <th>{t("admin.email")}</th>
              <th>{t("admin.role")}</th>
              <th>{t("admin.created")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {items.map((user) => (
              <tr key={user.id}>
                <th scope="row">{user.full_name}</th>
                <td>{user.email}</td>
                <td>{user.role}</td>
                <td>{new Date(user.created_at).toLocaleDateString(lang === "tk" ? "tk-TM" : lang)}</td>
                <td className="row-actions">
                  {user.id !== me?.id && (
                    <>
                      <button
                        type="button"
                        className="link-button"
                        onClick={() =>
                          run(() =>
                            api(`/admin/users/${user.id}/role`, {
                              method: "PUT",
                              body: { role: user.role === "admin" ? "user" : "admin" },
                            }),
                          )
                        }
                      >
                        {t(user.role === "admin" ? "admin.makeUser" : "admin.makeAdmin")}
                      </button>
                      <button
                        type="button"
                        className="link-button danger"
                        onClick={() => {
                          if (window.confirm(t("admin.deleteConfirm", { email: user.email }))) {
                            void run(() => api(`/admin/users/${user.id}`, { method: "DELETE" }));
                          }
                        }}
                      >
                        {t("admin.delete")}
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

export function Admin() {
  const { t } = useI18n();
  const [tab, setTab] = useState<Tab>("metrics");
  const tabs: Tab[] = ["metrics", "careers", "questions", "users"];

  return (
    <div className="page">
      <h1>{t("admin.title")}</h1>
      <div className="tabs" role="tablist">
        {tabs.map((item) => (
          <button
            key={item}
            type="button"
            role="tab"
            aria-selected={tab === item}
            className={tab === item ? "active" : undefined}
            onClick={() => setTab(item)}
          >
            {t(`admin.${item}`)}
          </button>
        ))}
      </div>
      {tab === "metrics" && <MetricsTab />}
      {tab === "careers" && <CareersTab />}
      {tab === "questions" && <QuestionsTab />}
      {tab === "users" && <UsersTab />}
    </div>
  );
}

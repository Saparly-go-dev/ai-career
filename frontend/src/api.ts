import type { Lang } from "./i18n";
import { storage } from "./storage";

const BASE = import.meta.env.VITE_API_URL ?? "";
const TOKEN_KEY = "token";

export const getToken = () => storage.get(TOKEN_KEY);
export const setToken = (token: string | null) =>
  token ? storage.set(TOKEN_KEY, token) : storage.remove(TOKEN_KEY);

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
  ) {
    super(code);
  }
}

export interface User {
  id: number;
  email: string;
  full_name: string;
  role: "user" | "admin";
  created_at: string;
  consent_at: string | null;
}

export interface CareerText {
  title: string;
  description: string;
}

export interface Career {
  id: number;
  slug: string;
  riasec: string;
  skills: string[];
  i18n: Record<Lang, CareerText>;
  active: boolean;
}

export interface Vacancy {
  id: number;
  company: string;
  city: string;
  employment: string;
  experience: string;
  career: Career;
}

export interface Question {
  id: number;
  kind: "riasec" | "skill";
  dimension: string;
  position: number;
  i18n: Record<Lang, string>;
  active: boolean;
}

export interface RecommendationItem {
  career_slug: string;
  match_percent: number;
  reasons: string[];
  skill_gaps: string[];
  learning_path: string[];
}

export interface Recommendation {
  id: number;
  assessment_id: number;
  language: Lang;
  result: { summary: string; recommendations: RecommendationItem[] };
  model: string;
  rating: number | null;
  created_at: string;
}

export interface Profile {
  riasec: Record<string, number>;
  code: string;
  skills: Record<string, number>;
}

export interface Assessment {
  id: number;
  profile: Profile;
  free_text: string;
  created_at: string;
  recommendations: Recommendation[];
}

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
}

interface EvalMetric {
  mean: number | null;
  ci95?: [number, number];
}

export interface EvalSummary {
  model: string[];
  cases: number;
  runs: number;
  errors: number;
  metrics: Record<string, EvalMetric>;
  cross_language_jaccard: number | null;
  latency_s_median: number | null;
  cost_usd: number;
}

export interface Metrics {
  totals: { users: number; assessments: number; recommendations: number; chat_replies: number };
  rating: { count: number; average: number | null; distribution: Record<string, number> };
  latency_ms: {
    recommendation_median: number | null;
    recommendation_p95: number | null;
    chat_median: number | null;
    chat_p95: number | null;
  };
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens: number;
    estimated_cost_usd: number;
  };
  languages: Record<string, number>;
  top_careers: [string, number][];
  top_codes: [string, number][];
  evaluation: { baseline?: EvalSummary; anthropic?: EvalSummary; openai?: EvalSummary; gemini?: EvalSummary } | null;
}

function headers(json: boolean): HeadersInit {
  const token = getToken();
  return {
    ...(json ? { "Content-Type": "application/json" } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function toError(response: Response): Promise<ApiError> {
  const body = await response.json().catch(() => null);
  // FastAPI отдаёт ошибки валидации полей списком, а наши собственные ошибки строкой.
  const detail = body?.detail;
  const code = typeof detail === "string" ? detail : response.status === 422 ? "validation" : "unknown";
  return new ApiError(response.status, code);
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const hasBody = options.body !== undefined;
  let response: Response;
  try {
    response = await fetch(`${BASE}/api${path}`, {
      method: options.method ?? "GET",
      headers: headers(hasBody),
      body: hasBody ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(0, "network");
  }
  if (!response.ok) throw await toError(response);
  return response.status === 204 ? (undefined as T) : response.json();
}

export interface ChatHandlers {
  onText: (text: string) => void;
  signal?: AbortSignal;
}

/** Читает ответ чата по частям. Бросает ApiError, если сервер сообщил об ошибке. */
export async function streamChat(message: string, language: Lang, { onText, signal }: ChatHandlers): Promise<void> {
  let response: Response;
  try {
    response = await fetch(`${BASE}/api/chat/stream`, {
      method: "POST",
      headers: headers(true),
      body: JSON.stringify({ message, language }),
      signal,
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiError(0, "network");
  }
  if (!response.ok || !response.body) throw await toError(response);

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  let finished = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";
    for (const event of events) {
      if (!event.startsWith("data: ")) continue;
      const payload = JSON.parse(event.slice(6));
      if (payload.type === "text") onText(payload.text);
      else if (payload.type === "error") throw new ApiError(200, payload.code);
      else if (payload.type === "done") finished = true;
    }
  }
  // Соединение оборвалось до конца ответа: на сервере такой ответ не сохранён.
  if (!finished) throw new ApiError(0, "llm_unavailable");
}

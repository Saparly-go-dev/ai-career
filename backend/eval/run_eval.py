"""Оценка качества рекомендаций на размеченном наборе cases.json.

Варианты:
  baseline   алгоритм по кодам Холланда без LLM, запуск бесплатный;
  anthropic  реальный вызов recommend через Claude API, запросы платные;
  openai     реальный вызов recommend через OpenAI API, запросы платные;
  gemini     реальный вызов recommend через Gemini API, запросы платные.

Примеры (из папки backend):
  python -m eval.run_eval --variant baseline
  python -m eval.run_eval --variant openai --languages ru --limit 3
  python -m eval.run_eval --variant anthropic --languages ru,en,tk

Каждая строка пишется сразу после вызова, поэтому прерванный запуск можно продолжить:
уже посчитанные пары (случай, язык) пропускаются.
"""

import argparse
import json
import os
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from math import sqrt
from pathlib import Path
from statistics import mean, median
from threading import Lock

from .metrics import grade, jaccard, wilson_interval

EVAL_DIR = Path(__file__).parent
RESULTS_DIR = EVAL_DIR / "results"
SEED_DIR = EVAL_DIR.parent / "app" / "seed_data"
RIASEC = "RIASEC"
VARIANTS = ("baseline", "anthropic", "openai", "gemini")
HOLLAND_WEIGHTS = (3, 2, 1)
BINARY_METRICS = ("hit_at_1", "hit_at_3", "hit_at_5")
ALL_METRICS = (*BINARY_METRICS, "precision_at_5", "mrr")


def load_json(path: Path) -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))


def load_careers() -> list[dict]:
    return [{"active": True, **row} for row in load_json(SEED_DIR / "careers.json")]


def build_profile(case: dict) -> dict:
    riasec = case["riasec"]
    ranked = sorted(RIASEC, key=lambda letter: (-riasec[letter], RIASEC.index(letter)))
    return {"riasec": riasec, "code": "".join(ranked[:3]), "skills": case["skills"]}


def holland_rank(careers: list[dict], case: dict) -> list[str]:
    """Косинусная близость профиля и кода профессии, затем средняя оценка навыков."""
    riasec = case["riasec"]

    def score(career: dict) -> tuple[float, float]:
        weights = {letter: 0 for letter in RIASEC}
        for letter, weight in zip(career["riasec"], HOLLAND_WEIGHTS):
            weights[letter] = weight
        dot = sum(riasec[letter] * weights[letter] for letter in RIASEC)
        norm = sqrt(sum(v**2 for v in riasec.values())) * sqrt(
            sum(v**2 for v in weights.values())
        )
        skills = [case["skills"][skill] for skill in career["skills"]]
        return (round(dot / norm, 6) if norm else 0.0, mean(skills) if skills else 0.0)

    ordered = sorted(careers, key=lambda career: career["slug"])
    return [career["slug"] for career in sorted(ordered, key=score, reverse=True)][:5]


def run_baseline(careers: list[dict], case: dict, _language: str) -> dict:
    return {"ranked": holland_rank(careers, case), "model": "holland-baseline", "usage": {}}


def make_llm_runner(provider: str, model: str | None):
    from app.llm import create_llm

    llm = create_llm(provider, model)

    def run(careers: list[dict], case: dict, language: str) -> dict:
        outcome = llm.recommend(careers, build_profile(case), case["note"][language], language)
        return {
            "ranked": [item.career_slug for item in outcome.result.recommendations],
            "model": outcome.model,
            "usage": outcome.usage,
            "latency_s": outcome.latency_ms / 1000,
            "stop_reason": outcome.stop_reason,
            "response": outcome.result.model_dump(),
        }

    return run


def read_rows(path: Path) -> list[dict]:
    if not path.exists():
        return []
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line]


def summarize(rows: list[dict], errors: list[dict], variant: str) -> dict:
    from app.llm import usage_cost

    metrics = {}
    for name in ALL_METRICS:
        values = [row["grade"][name] for row in rows]
        entry = {"mean": round(mean(values), 4) if values else None}
        if name in BINARY_METRICS and values:
            low, high = wilson_interval(sum(values), len(values))
            entry["ci95"] = [round(low, 4), round(high, 4)]
        metrics[name] = entry

    by_language: dict[str, dict] = {}
    for language in sorted({row["language"] for row in rows}):
        subset = [row["grade"] for row in rows if row["language"] == language]
        by_language[language] = {
            "n": len(subset),
            **{name: round(mean(g[name] for g in subset), 4) for name in ALL_METRICS},
        }

    by_tag: dict[str, dict] = {}
    for tag in sorted({row["tags"][0] for row in rows}):
        subset = [row["grade"] for row in rows if row["tags"][0] == tag]
        by_tag[tag] = {
            "n": len(subset),
            **{name: round(mean(g[name] for g in subset), 4) for name in ALL_METRICS},
        }

    # Устойчивость: совпадают ли профессии для одного человека на разных языках.
    per_case: dict[str, dict[str, list[str]]] = defaultdict(dict)
    for row in rows:
        per_case[row["case_id"]][row["language"]] = row["ranked"]
    overlaps = []
    for languages in per_case.values():
        names = sorted(languages)
        overlaps += [
            jaccard(languages[a], languages[b])
            for index, a in enumerate(names)
            for b in names[index + 1 :]
        ]

    latencies = [row["latency_s"] for row in rows if row.get("latency_s")]
    return {
        "variant": variant,
        "model": sorted({row["model"] for row in rows}),
        "cases": len({row["case_id"] for row in rows}),
        "runs": len(rows),
        "errors": len(errors),
        "metrics": metrics,
        "by_language": by_language,
        "by_tag": by_tag,
        "cross_language_jaccard": round(mean(overlaps), 4) if overlaps else None,
        "latency_s_median": round(median(latencies), 2) if latencies else None,
        "cost_usd": round(sum(usage_cost(row["model"], row["usage"]) for row in rows), 4),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--variant", choices=VARIANTS, required=True)
    parser.add_argument("--languages", default="ru", help="через запятую: ru,en,tk")
    parser.add_argument("--model", default=None, help="по умолчанию модель провайдера из настроек")
    parser.add_argument("--limit", type=int, default=None, help="взять только первые N случаев")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()

    # run_eval не поднимает API, но app.config требует секрет JWT при импорте настроек.
    os.environ.setdefault("JWT_SECRET", "eval-only")

    careers = load_careers()
    cases = load_json(EVAL_DIR / "cases.json")[: args.limit]
    languages = args.languages.split(",")

    out_dir = RESULTS_DIR / args.variant
    out_dir.mkdir(parents=True, exist_ok=True)
    results_path = out_dir / "results.jsonl"
    errors_path = out_dir / "errors.jsonl"
    done = {(row["case_id"], row["language"]) for row in read_rows(results_path)}

    runner = (
        run_baseline if args.variant == "baseline" else make_llm_runner(args.variant, args.model)
    )
    pending = [
        (case, language)
        for case in cases
        for language in languages
        if (case["id"], language) not in done
    ]
    print(f"{args.variant}: {len(pending)} запусков, {len(done)} уже посчитано")

    lock = Lock()

    def work(case: dict, language: str) -> None:
        from app.llm import LLMError

        try:
            output = runner(careers, case, language)
        except LLMError as error:
            # Сбой API не должен считаться ошибкой качества, поэтому пишем его отдельно.
            with lock, errors_path.open("a", encoding="utf-8") as file:
                record = {"case_id": case["id"], "language": language, "failure": error.code}
                file.write(json.dumps(record, ensure_ascii=False) + "\n")
            print(f"  ошибка {case['id']}/{language}: {error.code}")
            return
        row = {
            "case_id": case["id"],
            "language": language,
            "tags": case["tags"],
            "expected": case["expected"],
            "grade": grade(output["ranked"], case["expected"]),
            **output,
        }
        with lock, results_path.open("a", encoding="utf-8") as file:
            file.write(json.dumps(row, ensure_ascii=False) + "\n")

    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        futures = [pool.submit(work, case, language) for case, language in pending]
        for future in as_completed(futures):
            future.result()

    rows = read_rows(results_path)
    summary = summarize(rows, read_rows(errors_path), args.variant)
    (out_dir / "summary.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    combined = {}
    for variant in VARIANTS:
        path = RESULTS_DIR / variant / "summary.json"
        if path.exists():
            combined[variant] = json.loads(path.read_text(encoding="utf-8"))
    (RESULTS_DIR / "summary.json").write_text(
        json.dumps(combined, ensure_ascii=False, indent=2), encoding="utf-8"
    )

    print(json.dumps(summary["metrics"], ensure_ascii=False, indent=2))
    print(f"запусков: {summary['runs']}, ошибок: {summary['errors']}, $: {summary['cost_usd']}")


if __name__ == "__main__":
    main()

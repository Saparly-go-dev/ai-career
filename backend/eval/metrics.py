"""Метрики качества рекомендаций: чистые функции без обращений к API."""

from math import sqrt


def hit_at_k(ranked: list[str], expected: set[str], k: int) -> float:
    return float(any(slug in expected for slug in ranked[:k]))


def precision_at_k(ranked: list[str], expected: set[str], k: int) -> float:
    return sum(slug in expected for slug in ranked[:k]) / k


def reciprocal_rank(ranked: list[str], expected: set[str]) -> float:
    for position, slug in enumerate(ranked, start=1):
        if slug in expected:
            return 1 / position
    return 0.0


def jaccard(left: list[str], right: list[str]) -> float:
    a, b = set(left), set(right)
    return len(a & b) / len(a | b) if a | b else 1.0


def grade(ranked: list[str], expected: list[str]) -> dict[str, float]:
    gold = set(expected)
    return {
        "hit_at_1": hit_at_k(ranked, gold, 1),
        "hit_at_3": hit_at_k(ranked, gold, 3),
        "hit_at_5": hit_at_k(ranked, gold, 5),
        "precision_at_5": precision_at_k(ranked, gold, 5),
        "mrr": reciprocal_rank(ranked, gold),
    }


def wilson_interval(successes: float, total: int, z: float = 1.96) -> tuple[float, float]:
    """95% доверительный интервал для доли: на малых выборках точнее обычной формулы."""
    if total == 0:
        return (0.0, 0.0)
    p = successes / total
    denominator = 1 + z**2 / total
    centre = (p + z**2 / (2 * total)) / denominator
    margin = z * sqrt(p * (1 - p) / total + z**2 / (4 * total**2)) / denominator
    return (max(0.0, centre - margin), min(1.0, centre + margin))

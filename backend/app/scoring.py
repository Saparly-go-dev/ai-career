"""Детерминированный расчёт профиля по ответам теста. LLM здесь не участвует."""

from .models import Question
from .schemas import RIASEC


class IncompleteAnswers(ValueError):
    pass


def build_profile(questions: list[Question], answers: dict[int, int]) -> dict:
    """Возвращает шкалы RIASEC в процентах (0-100), код Холланда и самооценку навыков."""
    missing = [q.id for q in questions if q.id not in answers]
    if missing:
        raise IncompleteAnswers(f"missing answers: {missing}")
    if any(not 1 <= answers[q.id] <= 5 for q in questions):
        raise IncompleteAnswers("answers must be between 1 and 5")

    grouped: dict[str, list[int]] = {letter: [] for letter in RIASEC}
    skills: dict[str, int] = {}
    for question in questions:
        value = answers[question.id]
        if question.kind == "riasec":
            grouped[question.dimension].append(value)
        else:
            skills[question.dimension] = value

    riasec = {
        letter: round((sum(values) / len(values) - 1) / 4 * 100) if values else 0
        for letter, values in grouped.items()
    }
    return {"riasec": riasec, "code": holland_code(riasec), "skills": skills}


def holland_code(riasec: dict[str, int]) -> str:
    # Порядок RIASEC служит стабильным правилом при равенстве баллов.
    ranked = sorted(RIASEC, key=lambda letter: (-riasec[letter], RIASEC.index(letter)))
    return "".join(ranked[:3])

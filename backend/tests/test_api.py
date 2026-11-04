import json

from app.llm import LLMError
from tests.conftest import admin_headers, auth_headers, full_answers


def make_assessment(client, headers) -> int:
    response = client.post(
        "/api/assessments",
        json={"answers": full_answers(client), "free_text": "I like robots"},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_seed_has_all_languages(client):
    careers = client.get("/api/careers").json()
    questions = client.get("/api/questions").json()
    assert len(careers) == 43
    assert len(questions) == 40
    for career in careers:
        assert {"ru", "en", "tk"} == set(career["i18n"])
    for question in questions:
        assert {"ru", "en", "tk"} == set(question["i18n"])


def test_register_login_and_me(client):
    headers = auth_headers(client)
    assert client.get("/api/auth/me", headers=headers).json()["role"] == "user"
    assert client.get("/api/auth/me").status_code == 401
    bad = client.post(
        "/api/auth/login", json={"email": "student@example.com", "password": "wrong-password"}
    )
    assert bad.status_code == 401
    duplicate = client.post(
        "/api/auth/register",
        json={"email": "STUDENT@example.com", "full_name": "X", "password": "password123", "consent": True},
    )
    assert duplicate.status_code == 409


def test_incomplete_assessment_is_rejected(client):
    headers = auth_headers(client)
    response = client.post("/api/assessments", json={"answers": {"1": 3}}, headers=headers)
    assert response.status_code == 422
    assert response.json()["detail"] == "incomplete_answers"


def test_out_of_range_answer_is_rejected(client):
    headers = auth_headers(client)
    response = client.post(
        "/api/assessments", json={"answers": full_answers(client, value=9)}, headers=headers
    )
    assert response.status_code == 422


def test_recommendation_is_generated_once_per_language(client, llm):
    headers = auth_headers(client)
    assessment_id = make_assessment(client, headers)
    url = f"/api/assessments/{assessment_id}/recommendations"

    first = client.post(url, json={"language": "tk"}, headers=headers)
    assert first.status_code == 200, first.text
    assert first.json()["result"]["summary"] == "summary in tk"
    assert client.post(url, json={"language": "tk"}, headers=headers).status_code == 200
    assert llm.calls == 1
    assert client.post(url, json={"language": "en"}, headers=headers).status_code == 200
    assert llm.calls == 2


def test_assessments_of_other_users_are_hidden(client):
    owner = auth_headers(client)
    other = auth_headers(client, "other@example.com")
    assessment_id = make_assessment(client, owner)
    assert client.get(f"/api/assessments/{assessment_id}", headers=other).status_code == 404
    response = client.post(
        f"/api/assessments/{assessment_id}/recommendations",
        json={"language": "ru"},
        headers=other,
    )
    assert response.status_code == 404


def test_llm_error_maps_to_http_status(client, llm):
    headers = auth_headers(client)
    assessment_id = make_assessment(client, headers)
    llm.error = LLMError("llm_not_configured")
    response = client.post(
        f"/api/assessments/{assessment_id}/recommendations",
        json={"language": "ru"},
        headers=headers,
    )
    assert response.status_code == 503
    assert response.json()["detail"] == "llm_not_configured"


def test_rating_validation_and_ownership(client):
    headers = auth_headers(client)
    assessment_id = make_assessment(client, headers)
    recommendation = client.post(
        f"/api/assessments/{assessment_id}/recommendations",
        json={"language": "ru"},
        headers=headers,
    ).json()
    url = f"/api/recommendations/{recommendation['id']}/rating"
    assert client.put(url, json={"rating": 6}, headers=headers).status_code == 422
    assert client.put(url, json={"rating": 5}, headers=headers).json()["rating"] == 5
    other = auth_headers(client, "other@example.com")
    assert client.put(url, json={"rating": 1}, headers=other).status_code == 404


def read_events(response) -> list[dict]:
    return [
        json.loads(line.removeprefix("data: "))
        for line in response.text.splitlines()
        if line.startswith("data: ")
    ]


def test_chat_streams_and_saves_history(client, llm):
    headers = auth_headers(client)
    response = client.post(
        "/api/chat/stream", json={"message": "Hi", "language": "ru"}, headers=headers
    )
    assert response.status_code == 200
    events = read_events(response)
    assert [e["type"] for e in events] == ["text", "text", "done"]

    messages = client.get("/api/chat/messages", headers=headers).json()
    assert [(m["role"], m["content"]) for m in messages] == [("user", "Hi"), ("assistant", "Hello")]

    client.post("/api/chat/stream", json={"message": "Next", "language": "ru"}, headers=headers)
    assert [m["content"] for m in llm.last_history] == ["Hi", "Hello", "Next"]

    assert client.delete("/api/chat/messages", headers=headers).status_code == 204
    assert client.get("/api/chat/messages", headers=headers).json() == []


def test_chat_error_is_reported_and_not_saved(client, llm):
    headers = auth_headers(client)
    llm.error = LLMError("llm_refusal")
    response = client.post(
        "/api/chat/stream", json={"message": "Hi", "language": "en"}, headers=headers
    )
    assert read_events(response) == [{"type": "error", "code": "llm_refusal"}]
    assert client.get("/api/chat/messages", headers=headers).json() == []


def test_daily_limit_blocks_llm_calls(client, llm, monkeypatch):
    from app.config import get_settings

    monkeypatch.setattr(get_settings(), "user_daily_llm_limit", 1)
    headers = auth_headers(client)
    payload = {"message": "Hi", "language": "ru"}
    assert client.post("/api/chat/stream", json=payload, headers=headers).status_code == 200
    blocked = client.post("/api/chat/stream", json=payload, headers=headers)
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "daily_limit_reached"
    assert llm.calls == 1


def test_admin_routes_require_admin(client):
    headers = auth_headers(client)
    assert client.get("/api/admin/metrics").status_code == 401
    assert client.get("/api/admin/metrics", headers=headers).status_code == 403


def test_admin_metrics(client):
    student = auth_headers(client)
    assessment_id = make_assessment(client, student)
    recommendation = client.post(
        f"/api/assessments/{assessment_id}/recommendations",
        json={"language": "ru"},
        headers=student,
    ).json()
    client.put(
        f"/api/recommendations/{recommendation['id']}/rating", json={"rating": 4}, headers=student
    )

    data = client.get("/api/admin/metrics", headers=admin_headers(client)).json()
    assert data["totals"]["recommendations"] == 1
    assert data["rating"]["average"] == 4
    assert data["latency_ms"]["recommendation_median"] == 1200
    # 1000 входных токенов по $4 и 500 выходных по $20 за миллион
    assert data["usage"]["estimated_cost_usd"] == 0.014


CAREER = {
    "slug": "game-designer",
    "riasec": "aie",
    "skills": ["creativity"],
    "i18n": {
        lang: {"title": f"Game designer {lang}", "description": "Designs games."}
        for lang in ("ru", "en", "tk")
    },
}


def test_admin_career_crud(client):
    headers = admin_headers(client)
    created = client.post("/api/admin/careers", json=CAREER, headers=headers)
    assert created.status_code == 201, created.text
    assert created.json()["riasec"] == "AIE"
    assert client.post("/api/admin/careers", json=CAREER, headers=headers).status_code == 409

    career_id = created.json()["id"]
    hidden = {**CAREER, "active": False}
    assert client.put(f"/api/admin/careers/{career_id}", json=hidden, headers=headers).is_success
    assert client.get("/api/careers/game-designer").status_code == 404

    invalid = {**CAREER, "slug": "other", "skills": ["juggling"]}
    assert client.post("/api/admin/careers", json=invalid, headers=headers).status_code == 422


def test_career_requires_every_language(client):
    headers = admin_headers(client)
    missing_turkmen = {
        **CAREER,
        "i18n": {key: value for key, value in CAREER["i18n"].items() if key != "tk"},
    }
    assert client.post("/api/admin/careers", json=missing_turkmen, headers=headers).status_code == 422


def test_disabled_question_is_not_required(client):
    headers = admin_headers(client)
    question = client.get("/api/questions").json()[0]
    payload = {key: question[key] for key in ("kind", "dimension", "position", "i18n")}
    response = client.put(
        f"/api/admin/questions/{question['id']}", json={**payload, "active": False}, headers=headers
    )
    assert response.status_code == 200, response.text
    student = auth_headers(client)
    created = client.post(
        "/api/assessments", json={"answers": full_answers(client)}, headers=student
    )
    assert created.status_code == 201


def test_invalid_question_dimension(client):
    headers = admin_headers(client)
    payload = {"kind": "riasec", "dimension": "X", "i18n": {"ru": "a", "en": "b", "tk": "c"}}
    assert client.post("/api/admin/questions", json=payload, headers=headers).status_code == 422


def test_admin_cannot_change_own_role_or_delete_self(client):
    headers = admin_headers(client)
    me = client.get("/api/auth/me", headers=headers).json()
    url = f"/api/admin/users/{me['id']}"
    assert client.put(f"{url}/role", json={"role": "user"}, headers=headers).status_code == 400
    assert client.delete(url, headers=headers).status_code == 400


def test_admin_can_manage_users(client):
    headers = admin_headers(client)
    student = auth_headers(client)
    make_assessment(client, student)
    target = client.get("/api/auth/me", headers=student).json()["id"]
    promoted = client.put(
        f"/api/admin/users/{target}/role", json={"role": "admin"}, headers=headers
    )
    assert promoted.json()["role"] == "admin"
    assert client.delete(f"/api/admin/users/{target}", headers=headers).status_code == 204
    assert client.get("/api/auth/me", headers=student).status_code == 401

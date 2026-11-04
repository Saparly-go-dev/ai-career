from datetime import timedelta

import pytest

from app.db import SessionLocal
from app.demo_user import DEMO_EMAIL, DEMO_PASSWORD, ensure_demo_user
from app.models import PasswordResetToken, User, utcnow
from app.security import hash_password
from tests.conftest import admin_headers, auth_headers, full_answers

EMAIL = "student@example.com"


@pytest.fixture
def sent(monkeypatch):
    """Подменяет отправку письма и запоминает выданные токены."""
    tokens: list[str] = []
    monkeypatch.setattr(
        "app.routers.auth.send_reset_email", lambda email, token, language: tokens.append(token)
    )
    return tokens


def login(client, password, email=EMAIL):
    return client.post("/api/auth/login", json={"email": email, "password": password})


def forgot(client, email=EMAIL):
    return client.post("/api/auth/forgot-password", json={"email": email, "language": "ru"})


# --- Ограничение попыток входа ---


def test_login_is_blocked_after_repeated_failures(client):
    auth_headers(client)
    for _ in range(5):
        assert login(client, "wrong-password").status_code == 401
    blocked = login(client, "password123")
    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "too_many_attempts"


def test_successful_login_clears_failures(client):
    auth_headers(client)
    for _ in range(4):
        login(client, "wrong-password")
    assert login(client, "password123").status_code == 200
    for _ in range(4):
        assert login(client, "wrong-password").status_code == 401
    assert login(client, "password123").status_code == 200


def test_unknown_email_is_limited_and_gives_same_error(client):
    for _ in range(5):
        response = login(client, "whatever-password", "nobody@example.com")
        assert response.status_code == 401
        assert response.json()["detail"] == "bad_credentials"
    assert login(client, "whatever-password", "nobody@example.com").status_code == 429


def test_block_on_one_email_does_not_affect_another(client):
    auth_headers(client)
    auth_headers(client, "other@example.com")
    for _ in range(5):
        login(client, "wrong-password")
    assert login(client, "password123", "other@example.com").status_code == 200


# --- Восстановление пароля ---


def test_password_reset_flow(client, sent):
    auth_headers(client)
    assert forgot(client).status_code == 202
    assert len(sent) == 1

    response = client.post(
        "/api/auth/reset-password", json={"token": sent[0], "password": "new-password-1"}
    )
    assert response.status_code == 204
    assert login(client, "password123").status_code == 401
    assert login(client, "new-password-1").status_code == 200

    # Ссылка одноразовая.
    again = client.post(
        "/api/auth/reset-password", json={"token": sent[0], "password": "new-password-2"}
    )
    assert again.status_code == 400
    assert again.json()["detail"] == "invalid_reset_token"


def test_reset_invalidates_old_sessions(client, sent):
    old = auth_headers(client)
    with SessionLocal() as session:
        user = session.query(User).filter_by(email=EMAIL).one()
        # Токен выдан в ту же секунду, поэтому сдвигаем смену пароля вперёд.
        user.password_changed_at = utcnow() + timedelta(seconds=5)
        session.commit()
    assert client.get("/api/auth/me", headers=old).status_code == 401


def test_forgot_password_does_not_reveal_accounts(client, sent):
    auth_headers(client)
    known = forgot(client)
    unknown = forgot(client, "nobody@example.com")
    assert known.status_code == unknown.status_code == 202
    assert known.json() == unknown.json()
    assert len(sent) == 1


def test_reset_token_is_stored_hashed_and_expires(client, sent):
    auth_headers(client)
    forgot(client)
    with SessionLocal() as session:
        stored = session.query(PasswordResetToken).one()
        assert stored.token_hash != sent[0]
        stored.expires_at = utcnow() - timedelta(minutes=1)
        session.commit()
    response = client.post(
        "/api/auth/reset-password", json={"token": sent[0], "password": "new-password-1"}
    )
    assert response.status_code == 400


def test_reset_rejects_short_password_and_keeps_token(client, sent):
    auth_headers(client)
    forgot(client)
    short = client.post("/api/auth/reset-password", json={"token": sent[0], "password": "short"})
    assert short.status_code == 422
    assert login(client, "password123").status_code == 200


def test_reset_requests_are_limited_per_email(client, sent):
    auth_headers(client)
    for _ in range(5):
        assert forgot(client).status_code == 202
    assert len(sent) == 3


def test_reset_requests_are_limited_per_ip(client, sent):
    for index in range(10):
        assert forgot(client, f"user{index}@example.com").status_code == 202
    blocked = forgot(client, "user-next@example.com")
    assert blocked.status_code == 429


# --- Согласие ---


def test_registration_requires_consent(client):
    response = client.post(
        "/api/auth/register",
        json={"email": EMAIL, "full_name": "S", "password": "password123", "consent": False},
    )
    assert response.status_code == 422


def test_llm_is_blocked_without_consent(client, llm):
    headers = auth_headers(client)
    assessment = client.post(
        "/api/assessments", json={"answers": full_answers(client)}, headers=headers
    ).json()
    withdrawn = client.put("/api/auth/consent", json={"accepted": False}, headers=headers)
    assert withdrawn.json()["consent_at"] is None

    url = f"/api/assessments/{assessment['id']}/recommendations"
    blocked = client.post(url, json={"language": "ru"}, headers=headers)
    assert blocked.status_code == 403
    assert blocked.json()["detail"] == "consent_required"
    chat = client.post(
        "/api/chat/stream", json={"message": "Hi", "language": "ru"}, headers=headers
    )
    assert chat.status_code == 403
    assert llm.calls == 0

    accepted = client.put("/api/auth/consent", json={"accepted": True}, headers=headers)
    assert accepted.json()["consent_at"] is not None
    assert client.post(url, json={"language": "ru"}, headers=headers).status_code == 200


# --- Тестовый пользователь ---


def test_demo_user_can_sign_in_and_script_is_repeatable(client):
    with SessionLocal() as session:
        ensure_demo_user(session)
        user = session.query(User).filter_by(email=DEMO_EMAIL).one()
        user.password_hash = hash_password("changed-password")
        session.commit()
        ensure_demo_user(session)
        assert session.query(User).filter_by(email=DEMO_EMAIL).count() == 1

    response = login(client, DEMO_PASSWORD, DEMO_EMAIL)
    assert response.status_code == 200
    assert response.json()["user"]["role"] == "user"
    assert response.json()["user"]["consent_at"] is not None


# --- Удаление аккаунта ---


def test_delete_account_removes_all_data(client, sent):
    headers = auth_headers(client)
    assessment = client.post(
        "/api/assessments", json={"answers": full_answers(client)}, headers=headers
    ).json()
    client.post(
        f"/api/assessments/{assessment['id']}/recommendations",
        json={"language": "ru"},
        headers=headers,
    )
    client.post("/api/chat/stream", json={"message": "Hi", "language": "ru"}, headers=headers)
    forgot(client)

    wrong = client.request(
        "DELETE", "/api/auth/me", json={"password": "wrong-password"}, headers=headers
    )
    assert wrong.status_code == 403
    assert client.get("/api/auth/me", headers=headers).status_code == 200

    done = client.request(
        "DELETE", "/api/auth/me", json={"password": "password123"}, headers=headers
    )
    assert done.status_code == 204
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert login(client, "password123").status_code == 401

    metrics = client.get("/api/admin/metrics", headers=admin_headers(client)).json()
    assert metrics["totals"]["assessments"] == 0
    assert metrics["totals"]["recommendations"] == 0
    assert metrics["totals"]["chat_replies"] == 0
    with SessionLocal() as session:
        assert session.query(PasswordResetToken).count() == 0


def test_last_admin_cannot_delete_account(client):
    headers = admin_headers(client)
    response = client.request(
        "DELETE", "/api/auth/me", json={"password": "admin-password"}, headers=headers
    )
    assert response.status_code == 400
    assert response.json()["detail"] == "last_admin"

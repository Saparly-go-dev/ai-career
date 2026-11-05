from tests.conftest import admin_headers


def test_every_career_has_a_clearly_fictional_vacancy(client):
    vacancies = client.get("/api/vacancies").json()
    careers = client.get("/api/careers").json()
    assert {v["career"]["slug"] for v in vacancies} == {c["slug"] for c in careers}
    assert all(v["company"].startswith("Demo ") for v in vacancies)


def test_internships_require_no_experience(client):
    vacancies = client.get("/api/vacancies").json()
    internships = [v for v in vacancies if v["employment"] == "internship"]
    assert internships
    assert {v["experience"] for v in internships} == {"none"}


def test_vacancies_of_disabled_career_are_hidden(client):
    career = client.get("/api/vacancies").json()[0]["career"]
    payload = {key: career[key] for key in ("slug", "riasec", "skills", "i18n")}
    response = client.put(
        f"/api/admin/careers/{career['id']}",
        json={**payload, "active": False},
        headers=admin_headers(client),
    )
    assert response.status_code == 200, response.text
    slugs = {v["career"]["slug"] for v in client.get("/api/vacancies").json()}
    assert career["slug"] not in slugs

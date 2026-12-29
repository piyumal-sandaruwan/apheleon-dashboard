from datetime import date
from uuid import uuid4
from time import time
import pytest, jwt
from cryptography.hazmat.primitives.asymmetric import ec
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from app import main, auth, schema_v1 as s
from app.config import config
from app.domain import add
from app.db import session


@pytest.fixture
def client(monkeypatch):
    for k, v in dict(
        SUPABASE_URL="https://test.example.com",
        SUPABASE_PUBLISHABLE_KEY="fixture",
        SUPABASE_JWKS_URL="https://test.example.com/auth/v1/.well-known/jwks.json",
        DATABASE_URL="postgresql://user:a%40b@example.com/test",
        APP_ENV="testing",
    ).items():
        monkeypatch.setenv(k, v)
    config.cache_clear()
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    event.listen(
        engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON")
    )
    s.metadata.create_all(engine)

    def fixture_session():
        with Session(engine) as db:
            yield db
            db.commit()

    app = main.build()
    app.dependency_overrides[session] = fixture_session
    key = ec.generate_private_key(ec.SECP256R1())

    class Keys:
        def get_signing_key_from_jwt(self, token):
            self.key = key.public_key()
            return self

    monkeypatch.setattr(auth, "jwks", Keys)

    def token(role="Owner", **kwargs):
        with Session(engine) as db:
            uid = add(
                db,
                s.profiles,
                name="Avery Test",
                role=role,
                email=f"{uuid4()}@example.com",
                active=kwargs.pop("active", True),
            )["id"]
            db.commit()
        claims = dict(
            sub=str(uid),
            aud="authenticated",
            iss="https://test.example.com/auth/v1",
            iat=int(time()),
            exp=int(time()) + 600,
        )
        return {
            "Authorization": "Bearer "
            + jwt.encode(
                claims | kwargs, key, algorithm="ES256", headers={"kid": "test"}
            )
        }

    with TestClient(app, base_url="http://testserver/api/v1/") as c:
        c.token = token
        yield c
    engine.dispose()
    config.cache_clear()


def test_security(client):
    c = client
    assert config().db_url().password == "a@b"
    assert config().db_url().query["sslmode"] == "require"
    assert c.get("health/database").status_code == 200
    assert c.get("orders").status_code == 401
    for fields in [dict(exp=1), dict(iss="bad"), dict(aud="other")]:
        assert c.get("me", headers=c.token(**fields)).status_code == 401
    assert c.get("me", headers=c.token(active=False)).status_code == 403
    emp = c.token("Employee")
    assert c.get("projects", headers=emp).status_code == 200
    assert c.get("clients", headers=emp).status_code == 403
    assert c.post("orders", headers=emp, json={}).status_code == 403
    assert c.put("me", headers=emp, json={"role": "Owner"}).status_code == 422
    assert c.get("public/inquiries").status_code != 200


def test_workflow(client):
    c = client
    owner = c.token()
    inquiry = {
        "name": "Dana",
        "email": "dana@example.com",
        "service": "Website",
        "message": "New bakery site",
    }
    assert (
        c.post("public/inquiries", json=inquiry | {"notes": "private"}).status_code
        == 422
    )
    assert c.post("public/inquiries", json=inquiry).status_code == 201
    c.headers.update(owner)

    def post(url, **data):
        r = c.post(url, json=data)
        assert r.is_success, (url, r.text)
        return r.json()

    assert c.get("me").json()["user"]["role"] == "Owner"
    i = c.get("inquiries").json()[0]
    path = "inquiries/" + i["id"] + "/actions/clients"
    contact = post(path)
    assert c.post(path, json={}).status_code == 409
    order = post(
        "orders",
        client_id=contact["id"],
        inquiry_id=i["id"],
        items=[dict(service="Web", price="110.45", quantity=2)],
        discount="20.10",
        advance="50",
    )
    assert order["total"] == "200.80" and order["status"] == "Pending"
    oid = order["id"]
    project = post("projects", name="Bakery", client_id=contact["id"], order_id=oid)
    task = post("tasks", name="Design", project_id=project["id"])
    assert c.patch("tasks/" + task["id"], json={"status": "Completed"}).is_success
    assert c.get("projects").json()[0]["progress"] == 100
    inv = post("invoices", order_id=oid)
    assert c.get("invoices/" + inv["id"] + "/pdf").content.startswith(b"%PDF")
    record = dict(order_id=oid, amount="10", transaction_ref="wire-01", method="Wire")
    post("payments", **record)
    assert c.post("payments", json=record).status_code == 409
    assert (
        c.post(
            "payments", json=record | {"currency": "LKR", "transaction_ref": "wire-02"}
        ).status_code
        == 422
    )
    assert c.get("orders/" + oid).json()["balance"] == "140.80"
    assert c.get("clients/" + contact["id"]).json()["outstanding_USD"] == "140.80"
    assert len(c.get("notifications").json()) >= 4
    for currency, value in [("USD", 60), ("LKR", 0)]:
        r = c.get(
            "overview",
            params={"start": date.today(), "end": date.today(), "currency": currency},
        )
        assert float(r.json()["current"]["Total revenue"]) == value
    post("tasks/" + task["id"] + "/actions/archive")
    assert not c.get("tasks").json()


def test_isolation(client):
    c = client
    h = c.token()
    r = c.post(
        "portfolio",
        json=dict(name="Studio", slug="studio", description="Public"),
        headers=h,
    ).json()
    url = "portfolio/" + r["id"] + "/actions/"
    assert not c.get("public/projects").json()
    assert c.post(url + "publish", headers=h, json={}).is_success
    assert set(c.get("public/projects/studio").json()) == {
        "name",
        "slug",
        "image_url",
        "description",
        "industry",
        "url",
    }
    assert c.post(url + "unpublish", headers=h, json={}).is_success
    assert c.get("public/projects/studio").status_code == 404
    for i in range(6):
        response = c.post(
            "public/inquiries",
            json={
                "name": "Dana",
                "email": "dana@example.com",
                "service": "Website",
                "message": "New bakery site",
            },
        )
        assert response.status_code == (201 if i < 5 else 429)

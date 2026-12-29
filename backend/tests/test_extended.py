from .test_api import client  # noqa: F401
from app.config import Config
import pytest
from pydantic import ValidationError


def test_invalid_env():
    with pytest.raises(ValidationError):
        Config(
            _env_file=None,
            supabase_url="https://test.example.com",
            supabase_jwks_url="https://test.example.com/auth/v1/.well-known/jwks.json",
            supabase_publishable_key="fixture",
            database_url="postgresql://user:a%40b@example.com/test?sslmode=disable",
        )


def test_refund_lock_and_rollback(client):
    c = client
    c.headers.update(c.token())
    customer = c.post("clients", json={"name": "Lee"}).json()
    data = {
        "client_id": customer["id"],
        "items": [dict(service="Website", price="20.07", quantity=1)],
    }
    assert c.post("orders", json=data | {"advance": 21}).status_code == 422
    assert not c.get("orders").json()
    o = c.post("orders", json=data | {"currency": "LKR", "advance": "20.07"}).json()
    assert (
        c.patch("orders/" + o["id"], json={"items": data["items"]}).status_code == 409
    )
    refund = dict(
        order_id=o["id"],
        amount="20.07",
        method="Wire",
        kind="Refund",
        transaction_ref="R01",
    )
    assert c.post("payments", json=refund).status_code == 201
    assert (
        c.post("payments", json=refund | {"transaction_ref": "R02"}).status_code == 422
    )
    assert c.get("orders").json()[0]["payment_status"] == "Refunded"
    assert c.get("clients").json()[0]["outstanding_LKR"] == "20.07"
    assert c.post("orders", json=data | {"discount": 30}).status_code == 422


def test_lead_link(client):
    c = client
    c.headers.update(c.token())
    i = c.post(
        "inquiries",
        json=dict(
            name="Example",
            email="lead@example.com",
            service="Design",
            message="A store",
        ),
    ).json()
    path = "inquiries/" + i["id"] + "/actions/"
    lead = c.post(path + "leads").json()
    assert c.post(path + "leads").status_code == 409
    r = c.post("leads/" + lead["id"] + "/actions/clients")
    assert r.status_code == 200
    assert c.post(path + "clients").status_code == 409
    assert c.get("inquiries").json()[0]["client_id"] == r.json()["id"]
    assert len(c.get("clients").json()) == 1


def test_visibility(client):
    c = client
    c.headers.update(c.token())
    d = c.post(
        "demos",
        json=dict(
            name="Learning", status="Ready", url="https://example.com", notes="private"
        ),
    ).status_code
    assert d == 422
    demo = c.post(
        "demos", json=dict(name="Learning", status="Ready", url="https://example.com")
    ).json()
    path = "demos/" + demo["id"] + "/actions/"
    assert c.post(path + "publish").is_success
    assert len(c.get("public/projects").json()) == 1
    assert c.post(path + "archive").is_success
    assert not c.get("public/projects").json()
    assert (
        c.post("clients", json={"name": "X", "url": "javascript:invalid"}).status_code
        == 422
    )


def test_upload_permissions(client):
    c = client
    c.headers.update(c.token())
    customer = c.post("clients", json={"name": "Lee"}).json()
    path = "clients/" + customer["id"] + "/files"
    assert (
        c.post(path, files={"file": ("x.jpg", b"invalid", "image/jpeg")}).status_code
        == 422
    )
    assert (
        c.post(
            path,
            files={"file": ("x.jpg", b"invalid", "image/jpeg")},
            headers=c.token("Employee"),
        ).status_code
        == 403
    )

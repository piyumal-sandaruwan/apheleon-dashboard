import re
from datetime import date
from decimal import Decimal
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    HttpUrl,
    TypeAdapter,
    ValidationError,
)
from sqlalchemy import (
    Boolean,
    Date,
    Numeric,
    Uuid,
    func,
    insert,
    select,
    update,
)

from . import schema_v1 as s
from .auth import allowed

Amount = Annotated[Decimal, Field(ge=0, lt=10**14, decimal_places=2)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, allow_inf_nan=False)


class Item(Input):
    service: str = Field(min_length=1, max_length=180)
    features: str = Field(default="", max_length=4000)
    quantity: int = Field(gt=0, le=100000)
    price: Amount


class Inquiry(Input):
    name: str = Field(min_length=2, max_length=180)
    email: EmailStr
    service: str = Field(min_length=1, max_length=180)
    message: str = Field(min_length=5, max_length=5000)
    phone: str | None = None
    business: str | None = None
    country: str | None = None
    industry: str | None = None
    demo_id: UUID | None = None
    features: str | None = None
    design: str | None = None
    budget: str | None = None
    timeline: str | None = None


class Preferences(Input):
    name: str = Field(min_length=1, max_length=180)
    business: str = Field(min_length=1, max_length=180)
    timezone: str = Field(min_length=1,max_length=100)
    currency: str = Field(pattern="^(USD|LKR)$")
    theme: str = Field(pattern="^(Dark|Light)$")
    alerts: bool


def require(ok, msg="Invalid information", code=422):
    if not ok:
        raise HTTPException(code, msg)


def rows(db, query):
    return [dict(r) for r in db.execute(query).mappings()]


def one(db, t, uid, lock=False):
    q = select(t).where(t.c.id == uid)
    r = db.execute(q.with_for_update() if lock else q).mappings().first()
    require(r is not None, "Record unavailable", 404)
    return dict(r)


def add(db, t, **data):
    return dict(db.execute(insert(t).values(**data).returning(t)).mappings().one())


def change(db, t, uid, **data):
    return dict(
        db.execute(update(t).where(t.c.id == uid).values(**data).returning(t))
        .mappings()
        .one()
    )


def audit(db, user, k, r, action, changes=None):
    data = dict(
        actor_id=user["id"] if user else None,
        entity=k,
        record_id=r["id"],
        action=action,
        changes=jsonable_encoder(changes or {}, custom_encoder={Decimal: str}),
    )
    add(db, s.logs, **data)
    if k == "orders":
        add(db, s.history, order_id=r["id"], **data)


def reference(db, k):
    prefix = {"orders": "ORD", "invoices": "INV", "inquiries": "INQ"}[k]
    n = (
        db.scalar(s.sequences[k].next_value())
        if db.get_bind().dialect.name == "postgresql"
        else db.scalar(select(func.count()).select_from(s.resources[k])) + 1
    )
    return f"APL-{prefix}-{n:04d}"


def notify(db, k, r, title):
    for user in rows(
        db, select(s.profiles).where(s.profiles.c.active, ~s.profiles.c.archived)
    ):
        if k in allowed(user):
            add(
                db,
                s.notifications,
                profile_id=user["id"],
                entity=k,
                record_id=r["id"],
                title=title,
                event_key=str(uuid4()),
            )


def parse(t, data):
    result = {}
    blocked = {
        "id",
        "created_at",
        "updated_at",
        "reference",
        "total",
        "archived",
        "profile_id",
        "published",
    }
    if t in (s.leads, s.inquiries):
        blocked.update(["client_id", "lead_id"])
    if t is s.portfolio:
        blocked.add("demo_id")
    if t is s.notifications:
        blocked.update(["entity", "record_id", "title", "event_key"])
    for name, x in data.items():
        require(
            name in t.c and name not in blocked, "Unknown or protected field: " + name
        )
        col = t.c[name]
        if x is None or x == "":
            require(col.nullable, "Required: " + name)
            result[name] = None
            continue
        try:
            if isinstance(col.type, Uuid):
                x = UUID(str(x))
            elif isinstance(col.type, Boolean):
                require(type(x) is bool)
            elif isinstance(col.type, Numeric):
                x = TypeAdapter(Amount).validate_python(x)
            elif isinstance(col.type, Date):
                x = date.fromisoformat(str(x))
            elif isinstance(col.type, s.Integer):
                x = int(x)
                require(0 <= x < 2147483647)
            else:
                require(
                    isinstance(x, str)
                    and len(x.strip()) > 0
                    and len(x) <= (col.type.length or 8000)
                    and "\x00" not in x,
                    "Check " + name,
                )
                x = x.strip()
                if name.endswith("url"):
                    url = TypeAdapter(HttpUrl).validate_python(x)
                    require(
                        url.scheme == "https" and not url.username and not url.password,
                        "Enter an HTTPS address",
                    )
                if name == "email":
                    x = TypeAdapter(EmailStr).validate_python(x)
                if name == "slug":
                    require(
                        re.fullmatch("[a-z0-9]+(-[a-z0-9]+)*", x),
                        "Use a lowercase slug",
                    )
                if "options" in col.info:
                    require(x in col.info["options"], "Check " + name)
        except (ValueError, TypeError, ValidationError, OverflowError):
            raise HTTPException(422, "Invalid " + name) from None
        result[name] = x
    return result

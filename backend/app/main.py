import time
from datetime import date, timedelta
from decimal import Decimal
from hashlib import sha256
from uuid import UUID
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import (
    APIRouter,
    Depends,
    FastAPI,
    HTTPException,
    Request,
    Response,
    UploadFile,
)
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import ValidationError
from sqlalchemy import delete, or_, select, text
from sqlalchemy.exc import IntegrityError, SQLAlchemyError

from . import documents
from . import schema_v1 as s
from .auth import actor, allowed, authorize
from .config import config
from .db import session
from .domain import Inquiry, Preferences, add, audit, change, one, require, rows
from .report import overview
from .workflows import convert, publication, reminders, save

DB = Depends(session, scope="function")
User = Depends(actor, scope="function")
api = APIRouter(prefix="/api/v1")


def encoded(obj):
    return jsonable_encoder(obj, custom_encoder={Decimal: lambda x: format(x, "f")})


def limit(request, db, maximum):
    bucket = int(time.time() // 60)
    address = request.client.host if request.client else "anonymous"
    key = sha256(f"{address}:{bucket}:{request.method}".encode()).hexdigest()
    t = s.tables["request_limits"]
    if db.get_bind().dialect.name == "postgresql":
        from sqlalchemy.dialects.postgresql import insert

        n = db.scalar(
            insert(t)
            .values(key=key, hits=1)
            .on_conflict_do_update(index_elements=["key"], set_={"hits": t.c.hits + 1})
            .returning(t.c.hits)
        )
    else:
        item = db.execute(select(t).where(t.c.key == key)).mappings().first()
        n = (
            change(db, t, item["id"], hits=item["hits"] + 1)["hits"]
            if item
            else add(db, t, key=key, hits=1)["hits"]
        )
    if n == 1:
        db.execute(delete(t).where(t.c.created_at < s.now() - timedelta(hours=1)))
    require(n <= maximum, "Too many requests. Try again in one minute.", 429)


@api.get("/health")
def health():
    return {"status": "ok"}


@api.get("/health/database")
def database(db=DB):
    require(db.scalar(text("SELECT 1")) == 1, "Database unavailable", 503)
    return health()


@api.post("/public/inquiries", status_code=201)
def submit(body: Inquiry, request: Request, db=DB):
    limit(request, db, 5)
    if body.demo_id:
        d = one(db, s.demos, body.demo_id)
        require(
            d["published"]
            and not d["archived"]
            and (not d["expires"] or d["expires"] >= date.today()),
            "Invalid demo",
        )
    save(db, None, "inquiries", body.model_dump() | {"source": "Website"})
    return {"received": True}


def published(t):
    q = select(t).where(t.c.published, ~t.c.archived)
    if t is s.portfolio:
        d = s.demos.c
        q = q.where(
            or_(
                t.c.demo_id.is_(None),
                t.c.demo_id.in_(
                    select(d.id).where(
                        d.published,
                        ~d.archived,
                        d.status.in_(["Ready", "Live"]),
                        or_(d.expires.is_(None), d.expires >= date.today()),
                    )
                ),
            )
        )
    return q.order_by(t.c.position, t.c.name)


def public_view(db, t, r):
    data = {
        k: r[k]
        for k in ("name", "description", "image_url", "url", "industry", "slug")
        if k in r
    }
    entity = (
        "services" if t is s.services else "demos" if r.get("demo_id") else "portfolio"
    )
    file = db.scalar(
        select(s.files.c.id)
        .where(
            s.files.c.entity == entity,
            s.files.c.record_id == (r.get("demo_id") or r["id"]),
        )
        .order_by(s.files.c.created_at.desc())
    )
    if file:
        data["image_url"] = "/api/v1/public/images/" + str(file)
    return data


@api.get("/public/services")
def services(request: Request, db=DB):
    limit(request, db, 120)
    return [public_view(db, s.services, r) for r in rows(db, published(s.services))]


@api.get("/public/projects")
@api.get("/public/projects/{slug}")
def portfolio(request: Request, slug: str | None = None, db=DB):
    limit(request, db, 120)
    q = published(s.portfolio)
    if slug:
        q = q.where(s.portfolio.c.slug == slug)
    result = [public_view(db, s.portfolio, r) for r in rows(db, q)]
    require(not slug or result, "Not found", 404)
    return result[0] if slug else result


@api.get("/public/images/{uid}")
def public_image(uid: UUID, request: Request, db=DB):
    limit(request, db, 120)
    f = one(db, s.files, uid)
    require(f["entity"] in ("services", "portfolio", "demos"), "Not found", 404)
    t = s.services if f["entity"] == "services" else s.portfolio
    q = published(t).where(
        (t.c.demo_id if f["entity"] == "demos" else t.c.id) == f["record_id"]
    )
    require(
        any(
            public_view(db, t, r)["image_url"] == "/api/v1/public/images/" + str(uid)
            for r in rows(db, q)
        ),
        "Not found",
        404,
    )
    return Response(documents.storage(f["path"]), media_type=f["mime"])


def prefs(db, user):
    r = (
        db.execute(select(s.settings).where(s.settings.c.profile_id == user["id"]))
        .mappings()
        .first()
    )
    return (
        {k: r[k] for k in Preferences.model_fields if k != "name"}
        if r
        else dict(
            currency="USD",
            business="Apheleon",
            timezone="Asia/Colombo",
            theme="Dark",
            alerts=True,
        )
    )


@api.get("/me")
def me(db=DB, user=User):
    return dict(
        user=user,
        settings=prefs(db, user),
        modules=allowed(user),
        options={
            k: {
                c.name: c.info["options"]
                for c in s.resources[k].c
                if "options" in c.info
            }
            for k in allowed(user)
        },
    )


@api.put("/me")
def update_me(body: Preferences, db=DB, user=User):
    try:
        ZoneInfo(body.timezone)
    except (ZoneInfoNotFoundError, ValueError):
        raise HTTPException(422, "Choose a valid timezone") from None
    change(db, s.profiles, user["id"], name=body.name)
    key = db.scalar(
        select(s.settings.c.id).where(s.settings.c.profile_id == user["id"])
    )
    values = body.model_dump(exclude={"name"})
    if key:
        change(db, s.settings, key, **values)
    else:
        add(db, s.settings, profile_id=user["id"], **values)
    audit(db, user, "profiles", user, "Preferences updated")
    return values


@api.get("/overview")
def report(start: date, end: date, currency: str = "USD", db=DB, user=User):
    return encoded(overview(db, start, end, currency, user["role"] == "Employee"))


@api.get("/activity")
def activity(db=DB, user=User):
    c = s.logs.c
    return rows(
        db,
        select(c.entity, c.action, c.created_at, c.record_id)
        .where(c.entity.in_(allowed(user)), c.entity != "notifications")
        .order_by(c.created_at.desc())
        .limit(20),
    )


def enriched(db, k, records):
    """Group related rows once per list, keeping round trips independent of list size."""
    from collections import defaultdict
    from sqlalchemy import func
    from .workflows import summarize

    if not records:
        return records
    if k == "projects":
        task = s.tasks.c
        counts = defaultdict(list)
        for pid, status in db.execute(
            select(task.project_id, task.status).where(~task.archived)
        ):
            counts[pid].append(status)
        for r in records:
            states = counts[r["id"]]
            r["progress"] = (
                round(100 * states.count("Completed") / len(states))
                if states
                else (100 if r["status"] == "Completed" else 0)
            )
    if k not in ("orders", "invoices", "clients"):
        return records
    pay = s.payments.c
    sums = defaultdict(dict)
    for oid, kind, amount in db.execute(
        select(pay.order_id, pay.kind, func.sum(pay.amount)).group_by(
            pay.order_id, pay.kind
        )
    ):
        sums[oid][kind] = amount
    if k == "clients":
        orders = defaultdict(list)
        for order in rows(db, select(s.orders).where(s.orders.c.status != "Cancelled")):
            orders[order["client_id"]].append(order)
        for r in records:
            entries = orders[r["id"]]
            r["order_count"] = len(entries)
            for cur in ("USD", "LKR"):
                r["outstanding_" + cur] = sum(
                    summarize(o, sums[o["id"]])["balance"]
                    for o in entries
                    if o["currency"] == cur
                )
        return records
    items = defaultdict(list)
    table = s.tables[k[:-1] + "_items"]
    for item in rows(db, select(table).order_by(table.c.created_at)):
        items[item[k[:-1] + "_id"]].append(item)
    billed = set(db.scalars(select(s.invoices.c.order_id))) if k == "orders" else set()
    for r in records:
        uid = r["id"]
        r.update(summarize(r, sums.get(r.get("order_id", uid), {})))
        r["items"] = items[uid]
        if k == "orders":
            r["locked"] = uid in billed or uid in sums
    return records


@api.get("/{kind}")
def listing(kind: str, db=DB, user=User):
    authorize(user, kind)
    t = s.resources[kind]
    q = select(t).where(~t.c.archived)
    if kind == "notifications":
        reminders(db, user)
        q = q.where(t.c.profile_id == user["id"])
    if "position" in t.c:
        q = q.order_by(t.c.position)
    return encoded(enriched(db, kind, rows(db, q.order_by(t.c.created_at.desc()))))


@api.get("/{kind}/{uid}")
def details(kind: str, uid: UUID, db=DB, user=User):
    authorize(user, kind)
    r = one(db, s.resources[kind], uid)
    if kind == "notifications":
        require(r["profile_id"] == user["id"], "Not found", 404)
    if kind == "orders":
        r["history"] = rows(
            db,
            select(s.history)
            .where(s.history.c.order_id == uid)
            .order_by(s.history.c.created_at.desc()),
        )
    if kind == "clients":
        n = s.tables["client_notes"]
        r["client_notes"] = rows(
            db, select(n).where(n.c.client_id == uid).order_by(n.c.created_at.desc())
        )
    r["files"] = rows(
        db,
        select(s.files.c.id, s.files.c.name).where(
            s.files.c.record_id == uid, s.files.c.entity == kind
        ),
    )
    return encoded(enriched(db, kind, [r])[0])


@api.post("/{kind}", status_code=201)
def create(kind: str, body: dict, db=DB, user=User):
    authorize(user, kind, True)
    return encoded(save(db, user, kind, body))


@api.patch("/{kind}/{uid}")
def edit(kind: str, uid: UUID, body: dict, db=DB, user=User):
    authorize(user, kind, True)
    return encoded(save(db, user, kind, body, uid))


@api.post("/{kind}/{uid}/actions/{action}")
def operate(kind: str, uid: UUID, action: str, db=DB, user=User):
    authorize(user, kind, True)
    if action in ("clients", "leads"):
        return convert(db, user, kind, uid, action)
    if action in ("publish", "unpublish"):
        return publication(db, user, kind, uid, action == "publish")
    require(
        action == "archive"
        and kind
        in (
            "clients",
            "leads",
            "tasks",
            "projects",
            "demos",
            "services",
            "portfolio",
            "inquiries",
        )
    )
    t = s.resources[kind]
    r = one(db, t, uid, True)
    if "published" in t.c:
        publication(db, user, kind, uid, False)
    audit(db, user, kind, r, "Archived")
    return change(db, t, uid, archived=True)


@api.post("/clients/{uid}/notes")
def client_note(uid: UUID, body: dict, db=DB, user=User):
    authorize(user, "clients", True)
    require(isinstance(body.get("body"), str) and 0 < len(body["body"].strip()) <= 4000)
    row = add(
        db,
        s.tables["client_notes"],
        actor_id=user["id"],
        client_id=uid,
        body=body["body"],
    )
    audit(db, user, "clients", one(db, s.clients, uid), "Note added")
    return row


@api.post("/{kind}/{uid}/files")
def upload(kind: str, uid: UUID, file: UploadFile, db=DB, user=User):
    authorize(user, kind, True)
    r = documents.upload(db, kind, uid, file)
    audit(db, user, kind, {"id": uid}, "Image added")
    return {"id": r["id"]}


@api.get("/files/{uid}/content")
def download(uid: UUID, db=DB, user=User):
    r = one(db, s.files, uid)
    authorize(user, r["entity"])
    return Response(documents.storage(r["path"]), media_type=r["mime"])


@api.get("/invoices/{uid}/pdf")
def invoice_file(uid: UUID, db=DB, user=User):
    authorize(user, "invoices")
    return documents.pdf(db, one(db, s.invoices, uid), prefs(db, user)["business"])


def build():
    if (
        config().app_env != "testing"
        and (config().db_url().username or "").split(".")[0] != "apheleon_api"
    ):
        raise RuntimeError(
            "Configure the restricted apheleon_api database role before starting."
        )
    app = FastAPI(title="Apheleon OS", version="1.0")
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[config().frontend_url],
        allow_methods=["GET", "POST", "PATCH", "PUT"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @app.middleware("http")
    async def boundaries(request, call_next):
        if request.method in ("POST", "PATCH", "PUT"):
            size = request.headers.get("content-length", "")
            if (
                not size.isdigit()
                or len(size) > 9
                or int(size)
                > (5300000 if request.url.path.endswith("/files") else 65536)
            ):
                return JSONResponse({"detail": "Check request size"}, 413)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(RequestValidationError)
    @app.exception_handler(ValidationError)
    async def invalid(request, exc):
        return JSONResponse({"detail": "Check the supplied fields"}, 422)

    @app.exception_handler(IntegrityError)
    async def duplicate(request, exc):
        return JSONResponse(
            {"detail": "Duplicate or invalid record. Check references."}, 409
        )

    @app.exception_handler(SQLAlchemyError)
    async def unavailable(request, exc):
        return JSONResponse({"detail": "Database unavailable"}, 503)

    app.include_router(api)
    return app

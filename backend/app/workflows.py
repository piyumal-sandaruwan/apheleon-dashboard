from datetime import date, timedelta
from decimal import Decimal

from pydantic import TypeAdapter
from sqlalchemy import delete, select, update

from . import schema_v1 as s
from .auth import allowed
from .domain import (
    Amount,
    Item,
    add,
    audit,
    change,
    notify,
    one,
    parse,
    reference,
    require,
    rows,
)


def reminders(db, user):
    today = date.today()
    for k, key, title in [
        ("tasks", "due_date", "Overdue task"),
        ("projects", "deadline", "Project deadline"),
        ("orders", "deadline", "Order deadline"),
        ("invoices", "due_date", "Pending invoice"),
        ("demos", "expires", "Demo expiration"),
    ]:
        if k not in allowed(user):
            continue
        t = s.resources[k]
        for r in rows(
            db, select(t).where(~t.c.archived, t.c[key] <= today + timedelta(days=7))
        ):
            if r.get("status") in (
                "Completed",
                "Cancelled",
                "Archived",
                "Delivered",
            ) or (k == "tasks" and r[key] >= today):
                continue
            if k == "invoices" and balance(db, r)["balance"] == 0:
                continue
            event = f"{k}:{r['id']}:{r[key]}"
            values = dict(
                profile_id=user["id"],
                event_key=event,
                entity=k,
                record_id=r["id"],
                title=title + " · " + str(r[key]),
            )
            if db.get_bind().dialect.name == "postgresql":
                from sqlalchemy.dialects.postgresql import insert as upsert

                db.execute(
                    upsert(s.notifications).values(**values).on_conflict_do_nothing()
                )
            elif not db.scalar(
                select(s.notifications.c.id).where(
                    s.notifications.c.profile_id == user["id"],
                    s.notifications.c.event_key == event,
                )
            ):
                add(db, s.notifications, **values)


def total(items, discount):
    require(0 < len(items) <= 100, "Supply 1–100 line items")
    value = sum(i.quantity * i.price for i in items) - discount
    require(0 <= value < 10**14, "Check prices and discount")
    return value


def items_for(db, kind, uid):
    t = s.tables[kind + "_items"]
    return rows(db, select(t).where(t.c[kind + "_id"] == uid))


def balance(db, r):
    oid = r.get("order_id", r["id"])
    p = s.payments.c
    from sqlalchemy import func

    a = dict(
        db.execute(
            select(p.kind, func.sum(p.amount)).where(p.order_id == oid).group_by(p.kind)
        ).all()
    )
    return summarize(r, a)


def summarize(r, a):
    paid = a.get("Payment", Decimal(0)) - a.get("Refund", Decimal(0))
    return dict(
        paid=paid,
        balance=r["total"] - paid,
        payment_status="Paid"
        if paid == r["total"]
        else "Partially Paid"
        if paid
        else "Refunded"
        if a.get("Refund")
        else "Unpaid",
    )


def payment(db, user, data):
    order = one(db, s.orders, data["order_id"], True)
    require(
        data.get("currency", order["currency"]) == order["currency"],
        "Currency mismatch",
    )
    invoice = db.scalar(
        select(s.invoices.c.id).where(s.invoices.c.order_id == order["id"])
    )
    require(
        not data.get("invoice_id") or invoice == data["invoice_id"], "Invoice mismatch"
    )
    current = balance(db, order)
    refund = data.get("kind") == "Refund"
    require(refund or order["status"] != "Cancelled", "Order cancelled")
    require(
        0
        < data.get("amount", 0)
        <= (current["paid"] if refund else current["balance"]),
        "Amount outside available balance",
    )
    data.update(currency=order["currency"], invoice_id=invoice)
    data["payment_date"] = data.get("payment_date") or date.today()
    r = add(db, s.payments, **data)
    action = "Refund recorded" if refund else "Payment recorded"
    audit(db, user, "payments", r, action, data)
    audit(db, user, "orders", order, action, data)
    notify(db, "payments", r, action)
    return r


def invoice(db, user, oid, due):
    order = one(db, s.orders, oid, True)
    require(order["status"] != "Cancelled", "Cancelled order")
    require(
        not db.scalar(select(s.invoices.c.id).where(s.invoices.c.order_id == oid)),
        "Already invoiced",
        409,
    )
    require(not due or due >= date.today(), "Due date precedes invoice")
    inv = add(
        db,
        s.invoices,
        reference=reference(db, "invoices"),
        order_id=oid,
        invoice_date=date.today(),
        due_date=due
        or (
            order["deadline"]
            if order["deadline"] and order["deadline"] >= date.today()
            else None
        )
        or date.today() + timedelta(days=14),
        **{k: order[k] for k in ["client_id", "total", "discount", "currency"]},
    )
    for item in items_for(db, "order", oid):
        add(
            db,
            s.tables["invoice_items"],
            invoice_id=inv["id"],
            **{k: item[k] for k in Item.model_fields},
        )
    audit(db, user, "invoices", inv, "Invoice issued", inv)
    audit(db, user, "orders", order, "Invoice issued", {"invoice": inv["reference"]})
    return inv


def save(db, user, k, raw, uid=None):
    t = s.resources[k]
    require(
        not (uid and k in ("payments", "invoices")), "Immutable financial entry", 409
    )
    old = one(db, t, uid, True) if uid else {}
    require(not old.get("archived"), "Record archived")
    if k == "notifications":
        require(uid and old["profile_id"] == user["id"], "Unavailable", 403)
    if k == "invoices":
        require(
            set(raw) <= {"order_id", "due_date"} and raw.get("order_id"),
            "Select an order",
        )
        data = parse(t, raw)
        return invoice(db, user, data["order_id"], data.get("due_date"))
    if k == "orders":
        lines = raw.pop("items", None)
        advance = TypeAdapter(Amount).validate_python(raw.pop("advance", 0))
        require(not (uid and advance), "Record a payment separately")
    data = parse(t, raw)
    merged = old | data
    for c in t.c:
        if c.name not in ("reference", "id") and not c.nullable and c.default is None:
            require(merged.get(c.name) is not None, "Required: " + c.name)
        if c.foreign_keys and data.get(c.name):
            target = next(iter(c.foreign_keys)).column.table
            require(
                not one(db, target, data[c.name])["archived"],
                "Linked record is archived",
            )
    if k == "payments":
        return payment(db, user, data)
    if k == "inquiries":
        require(merged.get("email"), "Email required")
        require(
            merged.get("status") != "Converted"
            or merged.get("client_id")
            or merged.get("lead_id"),
            "Use conversion action",
        )
        if not uid:
            data["reference"] = reference(db, k)
    if k == "projects" and merged.get("order_id"):
        require(
            one(db, s.orders, merged["order_id"])["client_id"] == merged["client_id"],
            "Order belongs to another customer",
        )
    if uid and k == "orders":
        require(
            merged["order_date"] and merged["inquiry_id"] == old["inquiry_id"],
            "Keep the original inquiry and a valid order date",
        )
    if uid and k == "expenses":
        require(merged["expense_date"], "Expense date required")
    if k == "expenses":
        require(merged.get("amount", 0) > 0, "Amount required")
        if not uid:
            data["expense_date"] = data.get("expense_date") or date.today()
    if k == "orders":
        if not uid:
            data.update(
                reference=reference(db, k),
                order_date=data.get("order_date") or date.today(),
            )
            if data.get("inquiry_id"):
                inquiry = one(db, s.inquiries, data["inquiry_id"])
                require(
                    inquiry["client_id"] == data["client_id"],
                    "Convert inquiry to this client first",
                )
                data["status"] = "Pending"
        locked = uid and (
            db.scalar(select(s.payments.c.id).where(s.payments.c.order_id == uid))
            or db.scalar(select(s.invoices.c.id).where(s.invoices.c.order_id == uid))
        )
        if locked:
            require(
                lines is None
                and all(
                    merged[key] == old[key]
                    for key in ("discount", "currency", "client_id", "order_date")
                ),
                "Financial fields are locked",
                409,
            )
            require(
                merged["status"] != "Cancelled" or not balance(db, old)["paid"],
                "Refund before cancelling",
            )
        if uid:
            require(
                old["client_id"] == merged["client_id"], "Customer cannot be reassigned"
            )
        if lines is not None or not uid or ("discount" in data and not locked):
            items = TypeAdapter(list[Item]).validate_python(
                lines
                if lines is not None
                else []
                if not uid
                else [
                    {a: x[a] for a in Item.model_fields}
                    for x in items_for(db, "order", uid)
                ]
            )
            data["total"] = total(items, merged.get("discount", Decimal(0)))
    if k == "orders":
        require(
            not merged.get("deadline")
            or merged["deadline"] >= data.get("order_date", old.get("order_date")),
            "Deadline precedes order",
        )
    if k == "demos" and old.get("published"):
        require(
            merged.get("status") in ("Ready", "Live") and merged.get("url"),
            "Unpublish before changing status",
        )
    require(data or k == "orders", "No changes")
    r = change(db, t, uid, **data) if uid else add(db, t, **data)
    if k == "orders":
        if lines is not None:
            it = s.tables["order_items"]
            if uid:
                db.execute(delete(it).where(it.c.order_id == uid))
            for line in items:
                add(db, it, order_id=r["id"], **line.model_dump())
        if advance:
            payment(
                db,
                user,
                dict(
                    order_id=r["id"],
                    amount=advance,
                    method="Advance",
                    transaction_ref="advance-" + r["reference"],
                ),
            )
    action = (
        "Created"
        if not uid
        else "Status: " + r["status"]
        if "status" in data and old["status"] != r["status"]
        else "Updated"
    )
    changes = {"before": old, "after": r} if k in ("orders", "expenses") else {}
    if k == "orders" and lines is not None:
        changes["items"] = lines
    audit(db, user, k, r, action, changes)
    if k == "demos" and old.get("published"):
        publication(db, user, k, r["id"], True)
    if not uid and k in ("orders", "inquiries"):
        notify(db, k, r, "New " + r["reference"])
    return r


def convert(db, user, k, uid, target):
    require(
        (k, target)
        in [("inquiries", "clients"), ("leads", "clients"), ("inquiries", "leads")]
    )
    t = s.resources[k]
    r = one(db, t, uid, True)
    key = "client_id" if target == "clients" else "lead_id"
    require(
        not r["archived"] and not r[key] and not r.get("client_id"),
        "Already converted or archived",
        409,
    )
    if r.get("lead_id"):
        return convert(db, user, "leads", r["lead_id"], "clients")
    fields = {
        a: r[a]
        for a in ("name", "email", "phone", "business", "country", "industry")
        if r.get(a)
    }
    if target == "leads":
        fields.update(source=r["source"], demo_id=r["demo_id"])
    obj = save(db, user, target, fields)
    change(
        db, t, uid, **{key: obj["id"], "status": "Won" if k == "leads" else "Converted"}
    )
    if k == "leads":
        db.execute(
            update(s.inquiries)
            .where(s.inquiries.c.lead_id == uid)
            .values(client_id=obj["id"])
        )
    audit(db, user, k, r, "Converted to " + target)
    return obj


def publication(db, user, k, uid, publish):
    require(k in ("services", "portfolio", "demos"))
    t = s.resources[k]
    row = one(db, t, uid, True)
    require(not row["archived"] or not publish)
    if k == "demos":
        require(
            not publish
            or (
                row["status"] in ("Ready", "Live")
                and row["url"]
                and (not row["expires"] or row["expires"] >= date.today())
            ),
            "A ready, unexpired demo with URL is required",
        )
        existing = db.scalar(
            select(s.portfolio.c.id).where(s.portfolio.c.demo_id == uid)
        )
        values = {
            name: row[name]
            for name in [
                "name",
                "description",
                "url",
                "industry",
                "image_url",
                "position",
            ]
        }
        if existing:
            change(
                db, s.portfolio, existing, published=publish, archived=False, **values
            )
        elif publish:
            add(
                db,
                s.portfolio,
                demo_id=uid,
                slug="demo-" + uid.hex,
                published=True,
                **values,
            )
    if row.get("demo_id") and publish:
        require(one(db, s.demos, row["demo_id"])["published"], "Publish through Demos")
    audit(db, user, k, row, "Published" if publish else "Unpublished")
    return change(db, t, uid, published=publish)

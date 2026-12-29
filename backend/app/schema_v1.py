"""Initial schema snapshot shared with revision 0001. Freeze after release."""

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import (
    JSON,
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    MetaData,
    Numeric,
    Sequence,
    String,
    Table,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlalchemy import Column as C

metadata = MetaData()
tables = {}


def now():
    return datetime.now(UTC)


def table(name, *columns):
    t = Table(
        name,
        metadata,
        C("id", Uuid, primary_key=True, default=uuid4),
        C(
            "created_at",
            DateTime(timezone=True),
            default=now,
            server_default=func.now(),
            nullable=False,
            index=True,
        ),
        C(
            "updated_at",
            DateTime(timezone=True),
            default=now,
            onupdate=now,
            server_default=func.now(),
            nullable=False,
        ),
        C("archived", Boolean, nullable=False, default=False, server_default="false"),
        *columns,
    )
    tables[name] = t
    return t


def field(name, required=False, n=180, **kw):
    return C(name, String(n), nullable=not required, **kw)


def link(key, target, required=False, unique=False, **kw):
    return C(
        key,
        Uuid,
        ForeignKey(target + ".id", **kw),
        nullable=not required,
        index=True,
        unique=unique,
    )


def money(name="amount", positive=False):
    return C(
        name,
        Numeric(16, 2),
        CheckConstraint(name + (">0" if positive else ">=0")),
        nullable=False,
        default=0,
    )


def choice(name, values):
    options = values.split("|")
    return C(
        name,
        String(60),
        CheckConstraint(name + " IN " + str(tuple(options))),
        nullable=False,
        default=options[0],
        index=True,
        info={"options": options},
    )


def status(s):
    return choice("status", s)


def currency():
    return choice("currency", "USD|LKR")


def ref():
    return field("reference", True, unique=True)


def notes():
    return C("notes", Text)


def date(name):
    return C(name, Date, index=True)


def contacts():
    return [
        field("name", True),
        field("email"),
        field("phone"),
        field("business"),
        field("country"),
        field("industry"),
    ]


def url(k="url"):
    return field(k, n=1500)


def flag(k):
    return C(k, Boolean, default=False, nullable=False)


def pub():
    return [
        flag("published"),
        C("position", Integer, nullable=False, default=0),
        url("image_url"),
    ]


def priority():
    return choice("priority", "Normal|High|Urgent|Low")


def billing():
    return [
        ref(),
        link("client_id", "clients", True),
        currency(),
        money("discount"),
        money("total"),
        notes(),
    ]


def audit():
    return [
        link("actor_id", "profiles"),
        field("entity", True),
        C("record_id", Uuid, index=True),
        field("action", True),
        C("changes", JSON),
    ]


profiles = table(
    "profiles",
    field("name", True),
    field("email", True, unique=True),
    choice("role", "Employee|Admin|Owner"),
    flag("active"),
)
settings = table(
    "settings",
    link("profile_id", "profiles", True, unique=True),
    field("business", True, default="Apheleon"),
    field("timezone", True, default="Asia/Colombo"),
    currency(),
    choice("theme", "Dark|Light"),
    C("alerts", Boolean, default=True, nullable=False),
)
clients = table("clients", *contacts(), field("city"), url(), notes())
table(
    "client_notes",
    link("client_id", "clients", True),
    link("actor_id", "profiles", True),
    C("body", Text, nullable=False),
)
services = table("services", field("name", True), C("description", Text), *pub())
leads = table(
    "leads",
    *contacts(),
    field("city"),
    url(),
    field("source"),
    money("estimated_value"),
    currency(),
    date("follow_up"),
    link("demo_id", "demo_websites", use_alter=True, name="lead_demo_fk"),
    link("client_id", "clients"),
    status("New Lead|Research|Demo Ready|Contacted|Follow-up|Negotiation|Won|Lost"),
    notes(),
)
demos = table(
    "demo_websites",
    field("name", True),
    field("industry"),
    C("description", Text),
    url(),
    link("lead_id", "leads"),
    link("client_id", "clients"),
    field("technologies"),
    date("expires"),
    status("Draft|Development|Ready|Live|Archived"),
    *pub(),
)
portfolio = table(
    "portfolio_projects",
    field("name", True),
    field("slug", True, unique=True),
    C("description", Text),
    field("industry"),
    url(),
    link("demo_id", "demo_websites", unique=True),
    *pub(),
)
inquiries = table(
    "inquiries",
    ref(),
    *contacts(),
    field("service", True),
    link("demo_id", "demo_websites"),
    C("features", Text),
    field("design"),
    field("budget"),
    field("timeline"),
    C("message", Text, nullable=False),
    field("source"),
    status("New|Reviewing|Contacted|Qualified|Converted|Closed"),
    flag("read"),
    link("lead_id", "leads"),
    link("client_id", "clients"),
    notes(),
)
orders = table(
    "orders",
    *billing(),
    link("inquiry_id", "inquiries"),
    date("order_date"),
    date("deadline"),
    C("requirements", Text),
    status(
        "Pending|Confirmed|In Progress|Client Review|Ready for Delivery|Delivered|Completed|Cancelled"
    ),
)
projects = table(
    "projects",
    field("name", True),
    link("client_id", "clients", True),
    link("order_id", "orders", unique=True),
    date("deadline"),
    priority(),
    url("github_url"),
    url("staging_url"),
    url("production_url"),
    C("requirements", Text),
    status(
        "Planning|Design|Development|Testing|Client Review|Deployment|Completed|Maintenance"
    ),
    notes(),
)
tasks = table(
    "tasks",
    field("name", True),
    link("project_id", "projects", True),
    date("due_date"),
    priority(),
    flag("milestone"),
    status("To do|In progress|Completed"),
    notes(),
)
invoices = table(
    "invoices",
    *billing(),
    link("order_id", "orders", True, unique=True),
    date("invoice_date"),
    date("due_date"),
)
for kind in ("order", "invoice"):
    table(
        kind + "_items",
        link(kind + "_id", kind + "s", True),
        field("service", True),
        C("features", Text),
        C("quantity", Integer, CheckConstraint("quantity>0"), nullable=False),
        money("price"),
    )
payments = table(
    "payments",
    link("order_id", "orders", True),
    link("invoice_id", "invoices"),
    currency(),
    money(positive=True),
    choice("kind", "Payment|Refund"),
    field("method", True),
    date("payment_date"),
    field("transaction_ref", True, unique=True),
    notes(),
)
expenses = table(
    "expenses",
    field("name", True),
    choice(
        "category",
        "Hosting|Domain renewals|AI subscriptions|Software subscriptions|Marketing|Other",
    ),
    currency(),
    money(positive=True),
    date("expense_date"),
    notes(),
)
files = table(
    "files",
    field("entity", True),
    C("record_id", Uuid, index=True, nullable=False),
    field("name", True),
    field("path", True, unique=True),
    field("mime", True),
)
notifications = table(
    "notifications",
    link("profile_id", "profiles", True),
    field("title", True),
    field("entity", True),
    C("record_id", Uuid),
    field("event_key", True),
    flag("read"),
    UniqueConstraint("profile_id", "event_key"),
)
logs = table("activity_logs", *audit())
history = table("order_history", link("order_id", "orders", True), *audit())
table(
    "request_limits",
    field("key", True, unique=True),
    C("hits", Integer, nullable=False),
)
sequences = {
    k: Sequence("apl_" + k + "_seq", metadata=metadata)
    for k in ["inquiries", "orders", "invoices"]
}
resources = {
    k: tables[k]
    for k in [
        "inquiries",
        "leads",
        "orders",
        "clients",
        "projects",
        "tasks",
        "invoices",
        "payments",
        "expenses",
        "services",
        "notifications",
    ]
}
resources.update(demos=demos, portfolio=portfolio)

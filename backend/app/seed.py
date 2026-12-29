"""Opt-in fixture records. Never provision a user here."""

import os
from datetime import date, timedelta
from sqlalchemy import select
from sqlalchemy.orm import Session
from . import schema_v1 as s
from .config import config
from .db import engine
from .workflows import save, invoice


def seed(db, owner):
    today = date.today()
    names = [
        "Ari Stone",
        "Nova Lee",
        "Tara Wells",
        "Ren Evans",
        "Ira Blake",
        "Finn Rivers",
        "Eli Lane",
        "Sana Bell",
        "Ezra Grey",
        "Mila West",
        "Remy Hart",
        "Kai Hall",
        "Lou Clark",
        "Mira Oaks",
        "Leo Reed",
    ]
    countries = [
        "Canada",
        "Australia",
        "Japan",
        "Singapore",
        "Sri Lanka",
        "United Kingdom",
        "Germany",
        "France",
    ]
    sectors = [
        "Hospitality",
        "Healthcare",
        "Retail",
        "Education",
        "Construction",
        "Travel",
    ]
    offers = [
        "Booking website",
        "Online store",
        "Workflow automation",
        "Customer portal",
        "Design system",
    ]

    def make(k, **fields):
        return save(db, owner, k, fields)

    def contact(i):
        return dict(
            name=names[i % 15],
            business=f"[TEST] {names[i % 15].split()[1]} {sectors[i % 6]}",
            email=f"fixture{i}@example.com",
            country=countries[i % 8],
            industry=sectors[i % 6],
        )

    clients = [make("clients", **contact(i)) for i in range(15)]
    for i in range(20):
        make(
            "inquiries",
            **contact(i),
            source="Development fixture",
            message="Please scope a launch for our new location.",
            service=offers[i % 5],
        )
    leads = [
        make(
            "leads",
            **contact(i),
            status=s.leads.c.status.info["options"][i % 8],
            estimated_value=1000 + i * 250,
            source="Development fixture",
            follow_up=str(today + timedelta(days=i)),
        )
        for i in range(12)
    ]
    for i in range(8):
        make(
            "demos",
            name="[TEST] " + sectors[i % 6] + f" concept {i + 1}",
            industry=sectors[i % 6],
            lead_id=leads[i]["id"],
            status="Development",
            technologies="Next.js",
        )
    for offer in offers:
        make(
            "services", name="[TEST] " + offer, description="Fictional development data"
        )
    for i, client in enumerate(clients):
        when = today - timedelta(days=2 * i)
        cur = "LKR" if i % 5 == 4 else "USD"
        factor = 250 if cur == "LKR" else 1
        deadline = today + timedelta(days=2 * i + 1)
        o = make(
            "orders",
            client_id=client["id"],
            currency=cur,
            order_date=str(when),
            deadline=str(deadline),
            items=[
                dict(service=offers[i % 5], price=(1200 + i * 125) * factor, quantity=1)
            ],
            status=["In Progress", "Confirmed", "Client Review", "Pending"][i % 4],
        )
        if i < 10:
            invoice(db, owner, o["id"], deadline)
            project = make(
                "projects",
                name="[TEST] " + offers[i % 5] + " / " + names[i],
                client_id=client["id"],
                order_id=o["id"],
                deadline=str(deadline),
                status=s.projects.c.status.info["options"][i % 6],
            )
            for j, task in enumerate(
                ["Approve brief", "Build first version", "Review and deliver"]
            ):
                make(
                    "tasks",
                    name=task,
                    project_id=project["id"],
                    milestone=j == 2,
                    due_date=str(deadline - timedelta(days=4 - j * 2)),
                    status="Completed" if j < i % 3 else "To do",
                )
        if i % 4 != 3:
            make(
                "payments",
                order_id=o["id"],
                amount=(400 + 67 * i) * factor,
                method="Bank transfer",
                payment_date=str(when),
                transaction_ref=f"TEST-PAY-{i:03}",
            )
        if i % 2 == 0:
            make(
                "expenses",
                name="[TEST] Development hosting",
                category="Hosting",
                amount=75 + i,
                expense_date=str(when),
            )


if __name__ == "__main__":
    if (
        config().app_env != "development"
        or os.getenv("ENABLE_DEV_SEED") != "INSERT_FICTIONAL_DATA"
    ):
        raise SystemExit("Explicit development opt-in required")
    with Session(engine()) as db, db.begin():
        owner = (
            db.execute(
                select(s.profiles).where(
                    s.profiles.c.role == "Owner",
                    s.profiles.c.active,
                    ~s.profiles.c.archived,
                )
            )
            .mappings()
            .first()
        )
        if not owner or any(
            db.scalar(select(t.c.id).limit(1)) for t in s.resources.values()
        ):
            raise SystemExit("An owner and empty business tables are required")
        seed(db, owner)

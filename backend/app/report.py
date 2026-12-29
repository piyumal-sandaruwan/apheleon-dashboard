from collections import Counter, defaultdict
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import select

from . import schema_v1 as s
from .domain import require, rows


def overview(db, start, end, currency, employee):
    span = (end - start).days + 1
    require(
        1 <= span <= 732
        and start.year >= 2000
        and end.year < 9998
        and currency in ("USD", "LKR")
    )

    def records(t):
        return rows(db, select(t).where(~t.c.archived))

    projects = records(s.projects)
    tasks = records(s.tasks)
    orders, payments, expenses, clients, leads, inquiries, items = (
        [[] for _ in range(7)]
        if employee
        else [
            records(t)
            for t in [
                s.orders,
                s.payments,
                s.expenses,
                s.clients,
                s.leads,
                s.inquiries,
                s.tables["order_items"],
            ]
        ]
    )

    def cash(p):
        return p["amount"] * (-1 if p["kind"] == "Refund" else 1)

    def metrics(a, b):
        def within(r):
            return a <= r["created_at"].date() <= b

        paid = Counter()
        for p in payments:
            if p["payment_date"] <= b:
                paid[p["order_id"]] += cash(p)
        data = {
            "Active projects": sum(
                p["created_at"].date() <= b
                and p["status"] not in ("Completed", "Maintenance")
                for p in projects
            )
        }
        if employee:
            return data | {
                "Open tasks": sum(
                    t["created_at"].date() <= b and t["status"] != "Completed"
                    for t in tasks
                )
            }
        return {
            "Total revenue": sum(
                cash(p)
                for p in payments
                if p["currency"] == currency and a <= p["payment_date"] <= b
            ),
            "Total orders": sum(a <= o["order_date"] <= b for o in orders),
            **data,
            "Total clients": sum(within(c) for c in clients),
            "New inquiries": sum(within(i) for i in inquiries),
            "Outstanding payments": sum(
                o["total"] - paid[o["id"]]
                for o in orders
                if o["currency"] == currency
                and o["order_date"] <= b
                and o["status"] != "Cancelled"
            ),
        }

    days = {
        str(start + timedelta(days=i)): dict(revenue=Decimal(0), expenses=Decimal(0))
        for i in range(span)
    }
    service = Counter()
    by_order = defaultdict(list)
    for i in items:
        by_order[i["order_id"]].append(i)
    for p in payments:
        day = str(p["payment_date"])
        if day in days and p["currency"] == currency:
            days[day]["revenue"] += cash(p)
            lines = by_order[p["order_id"]]
            total = sum(i["quantity"] * i["price"] for i in lines)
            remainder = cash(p)
            for index, i in enumerate(lines):
                amount = (
                    remainder
                    if index == len(lines) - 1
                    else round(cash(p) * i["price"] * i["quantity"] / total, 2)
                )
                service[i["service"]] += amount
                remainder -= amount
    for r in expenses:
        if str(r["expense_date"]) in days and r["currency"] == currency:
            days[str(r["expense_date"])]["expenses"] += r["amount"]
    leads = [r for r in leads if start <= r["created_at"].date() <= end]
    # Sample up to twelve equal-spaced cumulative points, bounded even for long periods.
    samples = [
        metrics(start, start + timedelta(days=i))
        for i in sorted({round((span - 1) * i / 11) for i in range(12)})
    ]
    return dict(
        trends={name: [point[name] for point in samples] for name in samples[0]},
        current=metrics(start, end),
        previous=metrics(start - timedelta(days=span), start - timedelta(days=1)),
        series=[
            dict(day=k, **v, net=v["revenue"] - v["expenses"]) for k, v in days.items()
        ],
        groups={
            "Orders by status": Counter(
                o["status"] for o in orders if start <= o["order_date"] <= end
            ),
            "Revenue by service": service,
            "Customer countries": Counter(
                c["country"] or "Unknown"
                for c in clients
                if start <= c["created_at"].date() <= end
            ),
            "Lead conversion": {
                "Won %": round(
                    100 * sum(l["status"] == "Won" for l in leads) / len(leads), 1
                )
            }
            if leads
            else {},
        },
    )

from io import BytesIO
from uuid import uuid4

import httpx
from fastapi import HTTPException, Response
from PIL import Image
from reportlab.lib.utils import simpleSplit
from reportlab.pdfgen.canvas import Canvas

from . import schema_v1 as s
from .config import config
from .domain import add, one, require
from .workflows import balance, items_for


def pdf(db, r, business):
    client = one(db, s.clients, r["client_id"])
    stream = BytesIO()
    c = Canvas(stream, pagesize=(595, 842))
    y = 788

    def line(value, size=11):
        nonlocal y
        for text in simpleSplit(str(value), "Helvetica", size, 495):
            if y < 68:
                c.showPage()
                y = 788
            c.setFont("Helvetica", size)
            c.drawString(48, y, text)
            y -= size + 10

    c.setTitle(r["reference"])
    line(business, 22)
    line("INVOICE    " + r["reference"], 16)
    line(f"Issued {r['invoice_date']}       Due {r['due_date']}")
    line("Bill to: " + client["name"] + "   " + (client["business"] or ""))
    line(client["email"] or client["country"] or "")
    y -= 20
    for item in items_for(db, "invoice", r["id"]):
        line(
            f"{item['service']}      {item['quantity']} x {item['price']:,.2f}     {item['quantity'] * item['price']:,.2f}"
        )
        if item["features"]:
            line(item["features"], 9)
    y -= 16
    for k, v in (r | balance(db, r)).items():
        if k in ("discount", "total", "paid", "balance"):
            line(f"{k.title()}    {r['currency']} {v:,.2f}", 14)
    c.save()
    return Response(
        stream.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{r["reference"]}.pdf"'},
    )


def storage(path, payload=None):
    cfg = config()
    require(cfg.storage_key, "Storage not configured", 503)
    key = cfg.storage_key.get_secret_value()
    headers = {"apikey": key, "Content-Type": "image/webp"}
    if not key.startswith("sb_secret_"):
        headers["Authorization"] = "Bearer " + key
    try:
        response = httpx.request(
            "POST" if payload else "GET",
            cfg.supabase_url + "/storage/v1/object/" + cfg.storage_bucket + "/" + path,
            content=payload,
            headers=headers,
            timeout=12,
        )
        response.raise_for_status()
        return response.content
    except httpx.HTTPError:
        raise HTTPException(503, "Storage unavailable") from None


def upload(db, kind, uid, file):
    require(kind in ("clients", "orders", "projects", "demos", "portfolio", "services"))
    one(db, s.resources[kind], uid)
    content = file.file.read(5242881)
    require(len(content) <= 5242880, "Maximum image size is 5 MB")
    try:
        im = Image.open(BytesIO(content), formats=["PNG", "JPEG", "WEBP"])
        require(im.width * im.height <= 16000000, "Image too large")
        output = BytesIO()
        im.convert("RGB").save(output, "WEBP", quality=88)
    except (OSError, ValueError, Image.DecompressionBombError):
        raise HTTPException(422, "Invalid image") from None
    path = f"{kind}/{uid}/{uuid4()}.webp"
    storage(path, output.getvalue())
    return add(
        db,
        s.files,
        entity=kind,
        record_id=uid,
        name=(file.filename or "Image")[:180],
        path=path,
        mime="image/webp",
    )

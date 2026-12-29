# REST API v1

Base URL for local development is http://localhost:8000/api/v1. The interactive schema is at http://localhost:8000/docs. Protected routes require an Authorization header containing Bearer followed by a Supabase user access token. Sign in through the frontend. Never put tokens in query strings. The server verifies the signature with its configured JWKS, checks issuer, audience, expiry and subject, and resolves an active profile per request.

## Public interface

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health | Process check |
| GET | /health/database | Executes SELECT 1, returns 503 for database faults |
| POST | /public/inquiries | Create an inquiry. Returns only a receipt |
| GET | /public/services | Ordered published services |
| GET | /public/projects | Published portfolio entries including eligible published demos |
| GET | /public/projects/{slug} | Published project or 404 |
| GET | /public/images/{uuid} | Latest image of a currently published record |

Example inquiry body

```json
{
  "name":"Avery Example",
  "email":"avery@example.com",
  "business":"Example Travel",
  "country":"Canada",
  "industry":"Hospitality",
  "service":"Booking website",
  "features":"Availability calendar, multilingual pages",
  "design":"Minimal",
  "budget":"Unsure",
  "timeline":"Three months",
  "message":"We want to accept booking inquiries from international visitors."
}
```

Name, email, service and message are required. Phone and demo_id are optional. Use a UUID for demo_id. Unsupported fields are rejected. The anonymous API does not return customer IDs, allow listing inquiries, or accept status, private notes or financial values. The source is set by the server. Use a server-side request from the future website or explicitly review its CORS origin. The dashboard origin is currently the only browser origin authorized.

Per-minute application limits are five submitted inquiries and 120 public reads per client address. A transaction rollback also rolls back that request's counter. Enforce independent edge limits on all traffic including invalid requests, set body limits, and trust forwarded IPs only from the actual reverse proxy. JSON mutations require Content-Length up to 65536 bytes. Uploads permit 5 MiB of image content plus multipart overhead.

## Workspace

| Route | Methods | Contract |
| --- | --- | --- |
| /me | GET, PUT | Staff profile, module permissions, choices and personal defaults. Update name, business, timezone, currency, theme and alerts together |
| /overview?start=YYYY-MM-DD&end=YYYY-MM-DD&currency=USD | GET | Metrics, prior values, trends, breakdowns and daily net cash flow over 1–732 inclusive days |
| /activity | GET | Latest 20 authorized changes |
| /{kind} | GET, POST | Active collection or creation |
| /{kind}/{id} | GET, PATCH | Details or partial update |
| /{kind}/{id}/actions/{action} | POST | Confirmed workflow action with no body |
| /clients/{id}/notes | POST | JSON body containing body text |
| /{kind}/{id}/files | POST | Multipart form field file |
| /files/{id}/content | GET | Staff-only image bytes checked by parent permission |
| /invoices/{id}/pdf | GET | Printable PDF |

Kinds are inquiries, leads, clients, orders, projects, tasks, demos, invoices, payments, expenses, portfolio, services and notifications. IDs are UUIDs. See [form fields](../frontend/src/lib/modules.ts) for create/edit keys and [schema](../backend/app/schema_v1.py) for types and constraints. Server-owned identifiers, references, totals, publication flags, linked conversion IDs and timestamps cannot be supplied. Send decimal values as strings. Calendar dates are ISO dates. Timestamps use UTC. URLs must use HTTPS. Set position to control CMS order, lower values first.

Owner and Admin may access business records. Employee can read projects and manage tasks. Notifications are scoped to the receiving profile. Set read=true or false with PATCH. Deadlines are evaluated during notification reads. Disabling refresh in preferences stops periodic checks. No delivery worker or email automation is installed.

### Workflow actions

- POST /inquiries/{id}/actions/leads or /inquiries/{id}/actions/clients. A later client conversion follows the existing lead.
- POST /leads/{id}/actions/clients. Row locks protect conversion. A duplicate returns 409.
- POST /{kind}/{id}/actions/archive for inquiries, leads, clients, projects, tasks, services, portfolio and demos. Archived records leave active lists. Authorized reads by ID remain available.
- POST /{kind}/{id}/actions/publish or /unpublish for portfolio, services and demos. A demo must be Ready or Live, have a URL and be unexpired. Publishing creates or updates a portfolio snapshot. Expired or inactive demos are excluded from public responses.

### Order and payment examples

Replace angle-bracket references with IDs from earlier responses.

```json
{
  "client_id":"<client UUID>",
  "inquiry_id":"<converted inquiry UUID>",
  "currency":"USD",
  "items":[{"service":"Website","quantity":1,"price":"1200.00","features":"Booking calendar"}],
  "discount":"50.00",
  "advance":"200.00",
  "requirements":"Mobile booking form"
}
```

POST to /orders. Inquiry-linked orders start Pending. Editing items replaces the full list. Financial fields lock after an advance, payment or invoice. Create a project with name, client_id and order_id. Post tasks with name, project_id, due_date and optionally milestone=true. POST /invoices with order_id and optional due_date. Use the returned invoice ID for the PDF route.

```json
{
  "order_id":"<order UUID>",
  "invoice_id":"<invoice UUID>",
  "amount":"250.00",
  "kind":"Payment",
  "method":"Bank transfer",
  "transaction_ref":"EXAMPLE-TRANSFER-001"
}
```

POST to /payments. Use the same transaction reference for retries. Payment and invoice records cannot be edited. Use kind Refund for a reversal. The order is locked during payment posting. Overpayment, over-refund and currency mismatches are rejected. No funds are moved. Never send card or banking credentials.

Revenue is receipts minus refunds on payment dates. Service revenue allocates receipts proportionally across priced lines. Expenses use expense dates. The selected currency applies to money, while operational counts include both currencies. Total clients counts clients created in range. Outstanding is based on orders through the end date. Active project and outstanding comparisons use current statuses, not reconstructed historical status snapshots. The lower workspace lists reflect current activity regardless of date filter.

Responses include 401 for invalid authentication, 403 for insufficient permissions, 404 for unavailable records, 409 for duplicates and immutable conflicts, 422 for invalid fields, 429 for throttling and 503 for unavailable infrastructure.

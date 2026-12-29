# PostgreSQL relationships

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : identifies
    PROFILES ||--o| SETTINGS : configures
    PROFILES ||--o{ NOTIFICATIONS : receives
    PROFILES o|--o{ ACTIVITY_LOGS : records
    PROFILES ||--o{ CLIENT_NOTES : writes
    PROFILES o|--o{ ORDER_HISTORY : updates
    CLIENTS ||--o{ CLIENT_NOTES : has
    CLIENTS o|--o{ INQUIRIES : converted
    LEADS o|--o{ INQUIRIES : qualifies
    CLIENTS o|--o{ LEADS : wins
    DEMO_WEBSITES o|--o{ LEADS : referenced
    LEADS o|--o{ DEMO_WEBSITES : assigned
    CLIENTS o|--o{ DEMO_WEBSITES : linked
    DEMO_WEBSITES o|--o{ INQUIRIES : selected
    DEMO_WEBSITES o|--o| PORTFOLIO_PROJECTS : publishes
    INQUIRIES o|--o{ ORDERS : originates
    CLIENTS ||--o{ ORDERS : places
    ORDERS ||--|{ ORDER_ITEMS : prices
    ORDERS ||--o{ ORDER_HISTORY : tracks
    CLIENTS ||--o{ PROJECTS : commissions
    ORDERS o|--o| PROJECTS : scopes
    PROJECTS ||--o{ TASKS : includes
    ORDERS ||--o| INVOICES : bills
    CLIENTS ||--o{ INVOICES : receives
    INVOICES ||--|{ INVOICE_ITEMS : snapshots
    ORDERS ||--o{ PAYMENTS : settles
    INVOICES o|--o{ PAYMENTS : references
    SERVICES ||..o{ FILES : images
    PORTFOLIO_PROJECTS ||..o{ FILES : images
    DEMO_WEBSITES ||..o{ FILES : screenshots
    CLIENTS ||..o{ FILES : attachments
    ORDERS ||..o{ FILES : attachments
    PROJECTS ||..o{ FILES : attachments
    EXPENSES ||..o{ ACTIVITY_LOGS : audited
    REQUEST_LIMITS {
       uuid id PK
       string key UK
       int hits
    }
```

Rows use UUID primary keys and UTC-aware timestamps. References use PostgreSQL sequences and may have gaps after rollbacks. Monetary fields use NUMERIC(16,2). Order line descriptions are snapshots independent of later CMS edits. Issued invoice items copy order pricing. Payments recorded before issuance remain linked by order ID. The invoice balance reflects these advances.

Dotted edges denote application-validated entity and record IDs for polymorphic attachments and audit events. Public endpoints serialize an allowlist. No client or lead links are included. Files are stored in a private bucket, while metadata stays in PostgreSQL. Request limits store per-minute hashes rather than raw addresses.

Revision 0001 imports the frozen schema_v1 snapshot. Add a separate schema revision and forward migration for future changes. Do not edit the historical snapshot once installed.

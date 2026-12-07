# Omneity ERP — Technical Architecture & Database Specification
**Powered by AI7 – Control Intelligence**

---

## 1. Layered System Architecture

```mermaid
flowchart TB
  subgraph Client["Presentation Layer (React 19 + TypeScript + Tailwind CSS)"]
    Web["Responsive Web App (Desktop / Laptop / Mobile)"]
    Dash["Executive Dashboard & SVG Charts"]
    AIChat["AI7 Natural Language Console"]
  end

  subgraph Gateway["API & Security Layer (Express + Helmet + Zod)"]
    AuthN["Session & HMAC-JWT Auth + MFA OTP"]
    RBAC["13-Role Permission Matrix Guard (view/create/edit/approve/export/delete)"]
    Audit["Immutable Security & Action Audit Logger"]
  end

  subgraph Core["Modular ERP Domain Services"]
    CRM["CRM & Sales"]
    PUR["Purchase & Vendors"]
    INV["Inventory & Warehouses"]
    PRD["Production & BOM"]
    PRJ["Projects (WTP/STP/ETP/RO)"]
    FIN["Finance & GST"]
    HR["HR & Payroll"]
    OPS["Maintenance, Quality & Service"]
    APP["Approvals & Notifications"]
  end

  subgraph Intelligence["AI7 & Reporting Layer"]
    AI7["AI7 Control Intelligence (RBAC-Filtered SQL + Optional LLM)"]
    RPT["Reporting Engine (ExcelJS .xlsx + PDFKit .pdf)"]
    DOC["Document Storage Service (Multer)"]
  end

  subgraph Data["Relational Data Layer"]
    DB[("SQLite WAL (Dev) / PostgreSQL (Cloud Prod)")]
    FS[("Encrypted File Storage & Snapshots")]
  end

  Web & Dash & AIChat --> AuthN --> RBAC
  RBAC --> Core & Intelligence
  RBAC --> Audit
  Core --> DB
  AI7 --> DB
  RPT --> DB
  DOC --> FS
  Audit --> DB
```

---

## 2. Entity Relationship Diagram (Core Domain)

```mermaid
erDiagram
  COMPANIES ||--o{ BRANCHES : has
  COMPANIES ||--o{ BUSINESS_UNITS : configures
  COMPANIES ||--o{ DEPARTMENTS : organizes
  COMPANIES ||--o{ ROLES : defines
  ROLES ||--o{ ROLE_PERMISSIONS : grants
  ROLES ||--o{ USERS : assigns
  USERS ||--o{ USER_SESSIONS : authenticates
  USERS ||--o{ AUDIT_LOGS : records

  COMPANIES ||--o{ CUSTOMERS : serves
  CUSTOMERS ||--o{ LEADS : originates
  CUSTOMERS ||--o{ QUOTATIONS : receives
  QUOTATIONS ||--o{ SALES_ORDERS : converts_to
  SALES_ORDERS ||--o{ INVOICES : bills

  COMPANIES ||--o{ VENDORS : procures_from
  PURCHASE_REQUISITIONS ||--o{ VENDOR_QUOTES : compares
  VENDORS ||--o{ PURCHASE_ORDERS : fulfills
  PURCHASE_ORDERS ||--o{ GOODS_RECEIVED_NOTES : receives
  GOODS_RECEIVED_NOTES ||--o{ STOCK_MOVEMENTS : updates

  WAREHOUSES ||--o{ INVENTORY_STOCK : stores
  ITEMS ||--o{ INVENTORY_STOCK : tracked_in
  ITEMS ||--o{ BOMS : produces
  BOMS ||--o{ WORK_ORDERS : schedules
  MACHINES ||--o{ MAINTENANCE_LOGS : logs

  CUSTOMERS ||--o{ PROJECTS : commissions
  PROJECTS ||--o{ PROJECT_MILESTONES : tracks
  PROJECTS ||--o{ PROJECT_TASKS : executes
  PROJECTS ||--o{ PROJECT_EXPENSES : incurs

  INVOICES ||--o{ PAYMENTS : settles
  EMPLOYEES ||--o{ ATTENDANCE : logs
  EMPLOYEES ||--o{ LEAVE_REQUESTS : requests
  EMPLOYEES ||--o{ PAYROLL_RUNS : earns
  CUSTOMERS ||--o{ SERVICE_TICKETS : raises
```

---

## 3. Database Schema Overview

Defined in [`server/src/db/schema.ts`](../server/src/db/schema.ts):
- **Multi-Tenancy & Isolation**: Every operational table carries `company_id` enforced on every SQL query from the verified `req.user.companyId` session token (never trusted from client request bodies).
- **Organization**: `companies`, `branches`, `business_units`, `departments`.
- **Identity & RBAC**: `roles`, `role_permissions`, `users` (`scrypt` salted hashes + MFA support), `user_sessions`, `audit_logs`.
- **CRM & Sales**: `customers`, `leads`, `enquiries`, `customer_communications`, `quotations`, `quotation_items`, `sales_orders`, `sales_order_items`.
- **Purchase & Vendors**: `vendors`, `purchase_requisitions`, `purchase_requisition_items`, `vendor_quotes`, `purchase_orders`, `purchase_order_items`, `goods_received_notes`, `grn_items`.
- **Inventory**: `warehouses`, `items` (with barcode & QR payload), `inventory_stock`, `stock_movements`.
- **Production**: `boms`, `bom_components`, `work_orders`.
- **Projects**: `projects`, `project_milestones`, `project_tasks`, `project_expenses`, `project_contractors`, `site_progress_reports`.
- **Finance**: `bank_accounts`, `invoices`, `payments`, `expenses`.
- **HR**: `employees`, `attendance`, `leave_requests`, `payroll_runs`.
- **Machinery, Quality & Service**: `machines`, `maintenance_logs`, `quality_inspections`, `service_tickets`.
- **Workflows & Documents**: `approvals`, `notifications`, `documents`.

---

## 4. User Permission Matrix (13 Roles × 15 Modules)

Legend: **V**=View, **C**=Create, **E**=Edit, **A**=Approve, **X**=Export, **D**=Delete. Configurable live in **Settings → Roles**.

| Role | Dashboard | CRM | Purchase | Inventory | Production | Projects | Finance | HR | Maint. | Quality | Service | Reports | AI7 | Approvals | Settings |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Super Admin | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD | VCEAXD |
| Owner / Director | VX | VCEAX | VCEAX | VX | VX | VCEAX | VCEAX | VCEAX | VX | VX | VX | VX | VCX | VCEAX | VCEAX |
| General Manager | VX | VCEAX | VCEAX | VCEAX | VCEAX | VCEAX | VX | VCEAX | VCEAX | VCEAX | VCEAX | VX | VCX | VCEAX | V |
| Department Head | VX | V | VCEA | VCX | VCEAX | VCEAX | - | VA | VCE | VCEA | VCE | VX | VC | VCEA | - |
| Accounts Manager | VX | VX | VX | VX | V | VX | VCEAXD | VX | V | - | V | VX | VCX | VCEAX | V |
| Purchase Manager | V | - | VCEAXD | VCEX | V | V | V | - | VC | V | - | VX | VC | VCEA | - |
| Inventory Manager | V | - | VCX | VCEAXD | V | V | - | - | VC | VC | V | VX | VC | VCEA | - |
| Production Manager | V | V | VC | VCEX | VCEAXD | V | - | VC | VCEX | VCEAX | - | VX | VC | VCEA | - |
| Project Manager | V | V | VC | VC | V | VCEAXD | V | V | V | VC | VC | VX | VC | VCEA | - |
| HR Manager | V | - | - | - | - | V | - | VCEAXD | - | - | - | VX | VC | VCEA | - |
| Sales Manager | V | VCEAXD | - | V | V | VC | V | - | - | - | V | VX | VC | VCEA | - |
| Service Manager | V | V | VC | VC | - | V | - | - | VCE | VC | VCEAXD | VX | VC | VCE | - |
| Employee | V | - | VC | V | V | VCE | - | VC* | VC | VCEX | VE | - | VC | VC | - |

*\*Employee HR access is strictly scoped in backend SQL queries (`user_id = req.user.id`) to the employee's own profile, attendance, leaves, and payslips.*

---

## 5. REST API Reference

All endpoints (except `/api/health`, `/api/auth/login`, `/api/auth/demo-accounts`) require `Authorization: Bearer <token>`.

- **Auth**: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/mfa/toggle`
- **Dashboard**: `GET /api/dashboard` (supports `from`, `to`, `branchId`, `businessUnitId`, `departmentId`, `projectId`, `customerId`)
- **CRM & Sales**: `GET/POST /api/crm/customers`, `GET/POST/PATCH /api/crm/leads`, `GET/POST /api/crm/enquiries`, `GET/POST /api/crm/communications`, `GET/POST /api/crm/quotations`, `POST /api/crm/quotations/:id/convert-to-order`, `GET/PATCH /api/crm/sales-orders`, `POST /api/crm/sales-orders/:id/create-invoice`, `GET /api/crm/pipeline-summary`
- **Purchase**: `GET/POST /api/purchase/vendors`, `PATCH /api/purchase/vendors/:id/verify`, `GET/POST /api/purchase/requisitions`, `POST /api/purchase/requisitions/:id/quotes`, `GET/POST /api/purchase/orders`, `GET/POST /api/purchase/grns`
- **Inventory**: `GET/POST /api/inventory/warehouses`, `GET/POST /api/inventory/items`, `GET /api/inventory/stock`, `GET/POST /api/inventory/movements`
- **Production**: `GET/POST /api/production/boms`, `GET/POST /api/production/work-orders`, `POST /api/production/work-orders/:id/record-output`
- **Projects**: `GET/POST /api/projects`, `GET /api/projects/:id`, `POST/PATCH /api/projects/:id/tasks`, `POST /api/projects/:id/expenses`, `POST /api/projects/:id/site-reports`, `POST /api/projects/:id/complete`
- **Finance**: `GET /api/finance/overview`, `GET/POST /api/finance/invoices`, `GET/POST /api/finance/payments`, `GET/POST /api/finance/expenses`
- **HR**: `GET/POST /api/hr/employees`, `GET/POST /api/hr/attendance`, `GET/POST /api/hr/leaves`, `GET /api/hr/payroll`, `POST /api/hr/payroll/run`
- **Operations (Maintenance, Quality, Service)**: `GET/POST /api/operations/machines`, `GET/POST /api/operations/maintenance-logs`, `PATCH /api/operations/maintenance-logs/:id/complete`, `GET/POST /api/operations/quality`, `PATCH /api/operations/quality/:id/approve`, `GET/POST/PATCH /api/operations/service`
- **Approvals & Notifications**: `GET /api/approvals`, `POST /api/approvals/:id/decision`, `GET /api/approvals/notifications`, `POST /api/approvals/notifications/read-all`
- **Documents**: `GET /api/documents`, `POST /api/documents/upload`, `GET /api/documents/:id/download`
- **Reports**: `GET /api/reports/catalog`, `GET /api/reports/:key`, `GET /api/reports/:key/export?format=xlsx|pdf`
- **AI7 Assistant**: `GET /api/ai/insights`, `POST /api/ai/query`
- **Settings**: `GET /api/settings/org-meta`, `POST /api/settings/business-units`, `POST /api/settings/branches`, `GET/PUT /api/settings/roles`, `GET/POST/PATCH /api/settings/users`, `GET /api/settings/audit-logs`, `GET /api/settings/backup`

---

## 6. Security, Compliance & Disaster Recovery

- **Authentication**: Password hashing via `crypto.scryptSync` with 16-byte random per-user salt and `crypto.timingSafeEqual`. Session tokens are HMAC-SHA256 signed JWTs backed by revocable database sessions (`user_sessions`).
- **Multi-Factor Authentication (MFA)**: Per-user 6-digit OTP verification toggleable in Settings.
- **Data Privacy (Indian DPDP Act 2023 Readiness)**: Strict `company_id` tenant scoping, role-based export controls, employee salary isolation, and immutable audit trails (`audit_logs`).
- **Backup & Disaster Recovery Plan**:
  - **RPO Target**: <= 15 minutes (via automated WAL checkpoints + scheduled point-in-time backups in production PostgreSQL/S3).
  - **RTO Target**: <= 2 hours (containerized stateless API + managed relational DB restore).
  - **In-App Snapshot**: Super Admins can export full company-scoped JSON snapshots via `GET /api/settings/backup`.

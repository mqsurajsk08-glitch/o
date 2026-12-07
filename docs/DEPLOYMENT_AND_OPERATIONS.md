# Deployment, Testing & Maintenance Plan
**Omneity ERP — Powered by AI7 Control Intelligence**

---

## 1. Local & Production Deployment Instructions

### Prerequisites
- **Node.js** v22+ (tested on Node v26.13.1 with built-in `node:sqlite`)
- **npm** v10+

### Quick Start (Development)
1. Copy `.env.example` to `.env` in the repository root and set a strong `ERP_JWT_SECRET` (64+ random characters).
2. Install dependencies:
   ```bash
   npm run install:all
   ```
3. Start API & Web UI concurrently:
   ```bash
   npm run dev
   ```
   - Web UI: `http://localhost:5173`
   - REST API: `http://localhost:4000/api/health`

### Production Build & Single-Server Deployment
1. Set `NODE_ENV=production` and `ERP_ALLOW_DEMO_SEED=false` (once real Omneity Group data is migrated).
2. Build server and frontend:
   ```bash
   npm run build
   ```
3. Start the production server (serves both `/api/*` and the compiled `client/dist` SPA):
   ```bash
   npm start
   ```
4. Place behind an HTTPS-terminating reverse proxy (Nginx / Caddy / AWS ALB / Cloudflare) enforcing TLS 1.3 and strict HSTS headers.

### Cloud Scaling & Database Migration Path
- The relational schema in `server/src/db/schema.ts` uses standard ANSI SQL foreign keys and constraints, enabling seamless migration to managed **PostgreSQL** (AWS RDS / Supabase / Azure Flexible Server) when multi-plant concurrency exceeds single-node SQLite WAL throughput.

---

## 2. Implementation Roadmap (6 Phases)
- **Phase 1 — Foundation**: Authentication, MFA, 13-role RBAC matrix, Executive Dashboard, Customer & Vendor Master, Configurable Business Units.
- **Phase 2 — Business Operations**: CRM Pipeline, Quotations, Sales Orders, Purchase Requisitions, Comparative Quotes, POs, GRN, Multi-Warehouse Inventory & Barcode/QR tracking.
- **Phase 3 — Industrial Operations**: BOMs, Work Orders, Wastage & Cost-per-Unit, Engineering/WTP/STP/ETP/RO Projects, Quality Inspections (NCR/CAPA), Machinery & Maintenance.
- **Phase 4 — Business Management**: Finance (P&L, Balance Sheet, Cash Flow, GST, AP/AR, Payments), HR (Employees, Attendance, Leaves, Payroll), Customer Service Tickets, 13 PDF/Excel Reports.
- **Phase 5 — AI7 Integration**: Natural-language query engine with RBAC filtering, anomaly detection, inventory/sales forecasting, predictive machine risk scoring.
- **Phase 6 — Testing & Go-Live**: Integration testing, UAT with Omneity department heads, master data migration, employee training, production cutover.

---

## 3. Testing Documentation
Run the automated integration suite:
```bash
npm test
```
Covered test scenarios in `server/tests/erp.test.ts`:
1. Authentication rejection on unauthenticated calls & invalid credentials.
2. Role-Based Access Control enforcement (Finance/Settings blocked for Employee) and strict Employee HR self-scoping.
3. End-to-end CRM flow: Quotation creation → Director Approval → Sales Order conversion → Invoice generation → Payment Receipt posting.
4. End-to-end Procurement & Inventory flow: PO creation → Approval → GRN stock inward → atomic balance validation (rejects over-issuance).
5. AI7 RBAC enforcement + binary Excel (`.xlsx`) and PDF (`.pdf`) report generation.

---

## 4. Maintenance & Support Plan
- **Daily**: Automated DB backup snapshot + WAL verification; monitor disk usage and API `/api/health`.
- **Weekly**: Review `audit_logs` for denied permission attempts and failed logins; verify low-stock & maintenance alert queues.
- **Monthly**: Dependency security audit (`npm audit`), log rotation, and UAT verification for any new configurable Business Units or role changes.

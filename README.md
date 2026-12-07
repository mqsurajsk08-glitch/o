# Omneity ERP — Powered by AI7 (Control Intelligence)

A modular, API-first, role-secured Enterprise Resource Planning (ERP) platform engineered for **Omneity Group** across Road Safety Products, Water Treatment Projects (WTP / STP / ETP / RO), Engineering & Machinery Manufacturing, SPM/Hydraulics/Conveyors, and After-Sales Field Services.

## Key Capabilities
- **13 Configurable User Roles & Granular RBAC**: View, Create, Edit, Approve, Export, Delete permissions per module with strict `company_id` tenant isolation, salted `scrypt` password hashing, MFA OTP support, and immutable `audit_logs`.
- **10 Integrated Core ERP Modules**:
  1. CRM & Sales (Customers, Leads, Enquiries, Quotations, Sales Orders, Invoicing, Pipeline)
  2. Purchase & Vendor Management (Vendors + Verification, PRs, Comparative Quotes, POs, GRN)
  3. Inventory & Warehouses (Multi-warehouse stock, Transfers, Issues/Returns, Reconciliation, Barcodes/QR, Low-stock alerts)
  4. Production & Manufacturing (BOMs, Work Orders, Efficiency, Rejection Rate, Wastage, Cost/Unit, FG Transfer)
  5. Engineering & Water Treatment Projects (Per-Project Dashboard, Budgets, Milestones, Tasks, Expenses, Contractors, Site Reports, Document Uploads, Profitability)
  6. Finance & Accounts (P&L, Balance Sheet Summary, Cash Flow, GST Summary, Invoices, Receipts/Vouchers, Expenses, Bank/Cash)
  7. HR & Employee Management (Onboarding, Attendance, Leave Approvals, Payroll, Employee-scoped self-service)
  8. Machinery & Maintenance (Registry, Preventive/Breakdown Logs, Downtime, Predictive Risk Scoring)
  9. Quality Management (Incoming/In-Process/Finished QC, NCR & CAPA, Approvals)
  10. Service & Customer Support (Complaints, Installations, Warranty, Engineer Visits)
- **Executive Dashboard**: 14 KPIs, interactive charts, and 6 filters (Date Range, Branch, Business Unit, Department, Project, Customer).
- **AI7 Control Intelligence**: Natural-language query assistant with strict RBAC filtering and clear separation between verified ERP SQL facts and advisory AI forecasts/anomalies.
- **13 Live Reports**: Preview and download in **Excel (`.xlsx`)** and **PDF (`.pdf`)**.

## Quick Start
```bash
npm run install:all
npm run dev
```
- Web UI: `http://localhost:5173`
- API Health: `http://localhost:4000/api/health`
- Run Tests: `npm test`
- Production Build: `npm run build && npm start`

## Demo Credentials
All initial demonstration records are clearly labeled `[DEMO]`. You can select any of the 13 roles directly on the login screen (default demo password: `Omneity@2026`), e.g.:
- `director@omneity-demo.in` (Company Owner / Director)
- `admin@omneity-demo.in` (Super Admin – AI7)
- `sales@omneity-demo.in`, `purchase@omneity-demo.in`, `inventory@omneity-demo.in`, `production@omneity-demo.in`, `projects@omneity-demo.in`, `accounts@omneity-demo.in`, `hr@omneity-demo.in`, `service@omneity-demo.in`, `employee@omneity-demo.in`

## Documentation
- [Technical Architecture, ERD, Schema & API Reference](docs/TECHNICAL_ARCHITECTURE.md)
- [Missing Requirements & Management Discovery Questionnaire](docs/DISCOVERY_QUESTIONS.md)
- [Deployment, Testing & Maintenance Plan](docs/DEPLOYMENT_AND_OPERATIONS.md)
- [Employee & Administrator Manuals](docs/USER_AND_ADMIN_MANUAL.md)

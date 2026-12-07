# Omneity ERP — Employee & Administrator Manuals
**Powered by AI7 – Control Intelligence**

---

## Part A: Employee User Manual

### 1. Signing In
1. Open the Omneity ERP web URL on desktop or mobile browser.
2. Enter your company work email and password.
3. If Multi-Factor Authentication (MFA) is enabled on your account, enter the 6-digit verification code.

### 2. Navigating Modules
- Your left sidebar dynamically displays only modules authorized for your role.
- **Employees** see Dashboard, Purchase (Requisitions), Inventory (View), Production (View), Projects (Assigned Tasks & Site Reports), HR (Own Profile, Attendance & Leave), Maintenance (Report Breakdowns), Quality, Customer Service, AI Assistant, and Approvals Inbox.

### 3. Common Daily Workflows
- **Marking Attendance & Applying for Leave**: Open **HR** → click **Check-In Today** or **Apply Leave**. Leave requests automatically route to your approver.
- **Updating Project Tasks & Site Progress**: Open **Projects** → select your project → update task status (`To Do` → `In Progress` → `Done`), log site progress reports, or upload site drawings/photos.
- **Raising a Purchase Requisition (PR)**: Open **Purchase** → **New PR** → link SKU or describe material, quantity, and priority → submit for manager approval.
- **Reporting a Machine Breakdown**: Open **Maintenance** → **Report Breakdown / Schedule PM** → select machine and describe issue.
- **Using AI7 Assistant**: Open **AI Assistant** and ask natural-language questions within your authorized scope (e.g., *"Which products are running low in stock?"*).

---

## Part B: Administrator Manual

### 1. User & Role Administration
1. Sign in as **Super Admin** or **Company Owner / Director**.
2. Open **Settings → Users** to create user accounts, assign branches/departments/roles, or deactivate accounts.
3. Open **Settings → Roles** to customize granular permissions (`View`, `Create`, `Edit`, `Approve`, `Export`, `Delete`) across all 13 roles and 15 modules.

### 2. Adding New Business Units & Branches
- Open **Settings → Business Units** and click **Add Business Unit** to configure new divisions beyond the initial 5 Omneity business units without code changes.

### 3. Approval Workflows & Notifications
- All PRs, POs, Quotations, Expenses, Leaves, and Project Budgets flow into **Approvals Inbox**.
- Every decision records Approver, Timestamp, and Comments, and dispatches in-app/email/WhatsApp notification records.

### 4. Security, Audit Trail & Backups
- **Settings → Audit**: Inspect immutable logs of logins, denied access attempts, approvals, stock adjustments, and exports.
- **Settings → Security**: Enable/disable MFA.
- **Settings → Export Backup Snapshot**: Download a full company-scoped JSON backup snapshot.
- In production `.env`, set `ERP_ALLOW_DEMO_SEED=false` after migrating live master data so demonstration `[DEMO]` records are never seeded into a fresh production database.

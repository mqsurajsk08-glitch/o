-- Omneity ERP PostgreSQL Schema (Supabase Ready - Dedicated omneity_erp schema)
-- Powered by AI7 - Control Intelligence

CREATE SCHEMA IF NOT EXISTS omneity_erp;
SET search_path TO omneity_erp, public;

-- 1. Organization, Multi-Company, Branches, Business Units & Departments
CREATE TABLE IF NOT EXISTS companies (
  id SERIAL PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  gstin TEXT,
  pan TEXT,
  address TEXT,
  currency TEXT NOT NULL DEFAULT 'INR',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS branches (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  city TEXT,
  state TEXT,
  address TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS business_units (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS departments (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  head_user_id INTEGER,
  UNIQUE(company_id, code)
);

-- 2. Roles, Permissions, Users, Sessions & Audit Logs
CREATE TABLE IF NOT EXISTS roles (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  is_system INTEGER NOT NULL DEFAULT 1,
  UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS role_permissions (
  id SERIAL PRIMARY KEY,
  role_id INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  module TEXT NOT NULL,
  can_view INTEGER NOT NULL DEFAULT 0,
  can_create INTEGER NOT NULL DEFAULT 0,
  can_edit INTEGER NOT NULL DEFAULT 0,
  can_approve INTEGER NOT NULL DEFAULT 0,
  can_export INTEGER NOT NULL DEFAULT 0,
  can_delete INTEGER NOT NULL DEFAULT 0,
  UNIQUE(role_id, module)
);

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  department_id INTEGER REFERENCES departments(id),
  role_id INTEGER NOT NULL REFERENCES roles(id),
  employee_code TEXT,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  mfa_enabled INTEGER NOT NULL DEFAULT 0,
  mfa_code TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_demo INTEGER NOT NULL DEFAULT 0,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS user_sessions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  ip_address TEXT,
  user_agent TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id),
  user_email TEXT,
  role_code TEXT,
  module TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  details_json TEXT,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 3. Inventory & Warehouses (declared before quotation_items/bom FKs)
CREATE TABLE IF NOT EXISTS warehouses (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  location TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  UNIQUE(company_id, code)
);

CREATE TABLE IF NOT EXISTS items (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  barcode TEXT,
  qr_payload TEXT,
  name TEXT NOT NULL,
  category TEXT,
  item_type TEXT NOT NULL CHECK(item_type IN ('raw_material', 'finished_goods', 'wip', 'spare_parts')),
  unit TEXT NOT NULL DEFAULT 'PCS',
  hsn_code TEXT,
  reorder_level DOUBLE PRECISION NOT NULL DEFAULT 10,
  min_stock DOUBLE PRECISION NOT NULL DEFAULT 5,
  standard_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  selling_price DOUBLE PRECISION NOT NULL DEFAULT 0,
  gst_rate DOUBLE PRECISION NOT NULL DEFAULT 18,
  track_batch_serial INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, sku)
);

CREATE TABLE IF NOT EXISTS inventory_stock (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  batch_no TEXT DEFAULT '',
  serial_no TEXT DEFAULT '',
  qty_on_hand DOUBLE PRECISION NOT NULL DEFAULT 0,
  reserved_qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  unit_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, warehouse_id, item_id, batch_no, serial_no)
);

CREATE TABLE IF NOT EXISTS stock_movements (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  to_warehouse_id INTEGER REFERENCES warehouses(id),
  movement_type TEXT NOT NULL CHECK(movement_type IN ('receipt', 'issue', 'return', 'transfer', 'adjustment', 'production_consume', 'production_output')),
  qty DOUBLE PRECISION NOT NULL,
  unit_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  reference_type TEXT,
  reference_id TEXT,
  batch_no TEXT,
  serial_no TEXT,
  performed_by INTEGER REFERENCES users(id),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 4. CRM & Sales Management
CREATE TABLE IF NOT EXISTS customers (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  business_unit_id INTEGER REFERENCES business_units(id),
  customer_code TEXT NOT NULL,
  name TEXT NOT NULL,
  gstin TEXT,
  contact_person TEXT,
  email TEXT,
  phone TEXT,
  billing_address TEXT,
  city TEXT,
  state TEXT,
  credit_limit DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, customer_code)
);

CREATE TABLE IF NOT EXISTS leads (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  business_unit_id INTEGER REFERENCES business_units(id),
  branch_id INTEGER REFERENCES branches(id),
  lead_no TEXT NOT NULL,
  company_name TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  email TEXT,
  phone TEXT,
  source TEXT DEFAULT 'direct',
  stage TEXT NOT NULL DEFAULT 'new',
  estimated_value DOUBLE PRECISION NOT NULL DEFAULT 0,
  assigned_to INTEGER REFERENCES users(id),
  next_followup_date TEXT,
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, lead_no)
);

CREATE TABLE IF NOT EXISTS enquiries (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  lead_id INTEGER REFERENCES leads(id),
  customer_id INTEGER REFERENCES customers(id),
  business_unit_id INTEGER REFERENCES business_units(id),
  enquiry_no TEXT NOT NULL,
  subject TEXT NOT NULL,
  requirements TEXT,
  expected_close_date TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  assigned_to INTEGER REFERENCES users(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, enquiry_no)
);

CREATE TABLE IF NOT EXISTS customer_communications (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  customer_id INTEGER REFERENCES customers(id),
  lead_id INTEGER REFERENCES leads(id),
  channel TEXT NOT NULL DEFAULT 'call',
  summary TEXT NOT NULL,
  followup_date TEXT,
  logged_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS quotations (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  business_unit_id INTEGER REFERENCES business_units(id),
  quotation_no TEXT NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  enquiry_id INTEGER REFERENCES enquiries(id),
  quote_date TEXT NOT NULL,
  valid_until TEXT,
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  gst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  approved_by INTEGER REFERENCES users(id),
  approved_at TIMESTAMPTZ,
  created_by INTEGER REFERENCES users(id),
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, quotation_no)
);

CREATE TABLE IF NOT EXISTS quotation_items (
  id SERIAL PRIMARY KEY,
  quotation_id INTEGER NOT NULL REFERENCES quotations(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES items(id),
  description TEXT NOT NULL,
  hsn_code TEXT,
  qty DOUBLE PRECISION NOT NULL,
  unit_price DOUBLE PRECISION NOT NULL,
  gst_rate DOUBLE PRECISION NOT NULL DEFAULT 18,
  line_total DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS sales_orders (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  business_unit_id INTEGER REFERENCES business_units(id),
  so_no TEXT NOT NULL,
  quotation_id INTEGER REFERENCES quotations(id),
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  order_date TEXT NOT NULL,
  delivery_date TEXT,
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  gst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'confirmed',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  delivery_status TEXT NOT NULL DEFAULT 'pending',
  sales_person_id INTEGER REFERENCES users(id),
  created_by INTEGER REFERENCES users(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, so_no)
);

CREATE TABLE IF NOT EXISTS sales_order_items (
  id SERIAL PRIMARY KEY,
  sales_order_id INTEGER NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES items(id),
  description TEXT NOT NULL,
  qty DOUBLE PRECISION NOT NULL,
  unit_price DOUBLE PRECISION NOT NULL,
  gst_rate DOUBLE PRECISION NOT NULL DEFAULT 18,
  line_total DOUBLE PRECISION NOT NULL
);

-- 5. Purchase & Vendor Management
CREATE TABLE IF NOT EXISTS vendors (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  vendor_code TEXT NOT NULL,
  name TEXT NOT NULL,
  gstin TEXT,
  pan TEXT,
  contact_person TEXT,
  email TEXT,
  phone TEXT,
  category TEXT,
  address TEXT,
  verification_status TEXT NOT NULL DEFAULT 'pending',
  rating DOUBLE PRECISION NOT NULL DEFAULT 4.0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, vendor_code)
);

CREATE TABLE IF NOT EXISTS purchase_requisitions (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  department_id INTEGER REFERENCES departments(id),
  pr_no TEXT NOT NULL,
  requester_id INTEGER REFERENCES users(id),
  required_date TEXT,
  priority TEXT NOT NULL DEFAULT 'normal',
  status TEXT NOT NULL DEFAULT 'submitted',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, pr_no)
);

CREATE TABLE IF NOT EXISTS purchase_requisition_items (
  id SERIAL PRIMARY KEY,
  pr_id INTEGER NOT NULL REFERENCES purchase_requisitions(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES items(id),
  description TEXT NOT NULL,
  qty DOUBLE PRECISION NOT NULL,
  estimated_unit_cost DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vendor_quotes (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  pr_id INTEGER NOT NULL REFERENCES purchase_requisitions(id) ON DELETE CASCADE,
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  quote_ref TEXT,
  quoted_amount DOUBLE PRECISION NOT NULL,
  lead_time_days INTEGER NOT NULL DEFAULT 7,
  payment_terms TEXT DEFAULT 'Net 30',
  is_selected INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS purchase_orders (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  business_unit_id INTEGER REFERENCES business_units(id),
  po_no TEXT NOT NULL,
  pr_id INTEGER REFERENCES purchase_requisitions(id),
  vendor_id INTEGER NOT NULL REFERENCES vendors(id),
  po_date TEXT NOT NULL,
  expected_delivery TEXT,
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  gst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'draft',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  created_by INTEGER REFERENCES users(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, po_no)
);

CREATE TABLE IF NOT EXISTS purchase_order_items (
  id SERIAL PRIMARY KEY,
  po_id INTEGER NOT NULL REFERENCES purchase_orders(id) ON DELETE CASCADE,
  item_id INTEGER REFERENCES items(id),
  description TEXT NOT NULL,
  qty DOUBLE PRECISION NOT NULL,
  unit_price DOUBLE PRECISION NOT NULL,
  gst_rate DOUBLE PRECISION NOT NULL DEFAULT 18,
  line_total DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS goods_received_notes (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  grn_no TEXT NOT NULL,
  po_id INTEGER NOT NULL REFERENCES purchase_orders(id),
  warehouse_id INTEGER NOT NULL REFERENCES warehouses(id),
  received_date TEXT NOT NULL,
  qc_status TEXT NOT NULL DEFAULT 'pending',
  received_by INTEGER REFERENCES users(id),
  remarks TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, grn_no)
);

CREATE TABLE IF NOT EXISTS grn_items (
  id SERIAL PRIMARY KEY,
  grn_id INTEGER NOT NULL REFERENCES goods_received_notes(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id),
  ordered_qty DOUBLE PRECISION NOT NULL,
  received_qty DOUBLE PRECISION NOT NULL,
  accepted_qty DOUBLE PRECISION NOT NULL,
  rejected_qty DOUBLE PRECISION NOT NULL DEFAULT 0
);

-- 6. Machinery & Maintenance Management
CREATE TABLE IF NOT EXISTS machines (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  business_unit_id INTEGER REFERENCES business_units(id),
  machine_code TEXT NOT NULL,
  name TEXT NOT NULL,
  model TEXT,
  manufacturer TEXT,
  serial_no TEXT,
  install_date TEXT,
  specs_json TEXT,
  status TEXT NOT NULL DEFAULT 'operational' CHECK(status IN ('operational', 'maintenance', 'breakdown', 'idle')),
  last_service_date TEXT,
  next_service_date TEXT,
  runtime_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
  breakdown_count INTEGER NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, machine_code)
);

CREATE TABLE IF NOT EXISTS maintenance_logs (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  machine_id INTEGER NOT NULL REFERENCES machines(id) ON DELETE CASCADE,
  maintenance_type TEXT NOT NULL CHECK(maintenance_type IN ('preventive', 'breakdown', 'predictive')),
  reported_by INTEGER REFERENCES users(id),
  assigned_to INTEGER REFERENCES users(id),
  scheduled_date TEXT,
  completed_date TEXT,
  downtime_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
  spare_parts_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  labor_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  issue_description TEXT NOT NULL,
  resolution_notes TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'in_progress', 'completed')),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 7. Production & Manufacturing Management
CREATE TABLE IF NOT EXISTS boms (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  business_unit_id INTEGER REFERENCES business_units(id),
  bom_code TEXT NOT NULL,
  finished_item_id INTEGER NOT NULL REFERENCES items(id),
  name TEXT NOT NULL,
  version TEXT NOT NULL DEFAULT '1.0',
  standard_batch_qty DOUBLE PRECISION NOT NULL DEFAULT 1,
  labor_cost_per_unit DOUBLE PRECISION NOT NULL DEFAULT 0,
  overhead_cost_per_unit DOUBLE PRECISION NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, bom_code)
);

CREATE TABLE IF NOT EXISTS bom_components (
  id SERIAL PRIMARY KEY,
  bom_id INTEGER NOT NULL REFERENCES boms(id) ON DELETE CASCADE,
  item_id INTEGER NOT NULL REFERENCES items(id),
  qty_per_batch DOUBLE PRECISION NOT NULL,
  wastage_pct DOUBLE PRECISION NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS work_orders (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  business_unit_id INTEGER REFERENCES business_units(id),
  wo_no TEXT NOT NULL,
  bom_id INTEGER NOT NULL REFERENCES boms(id),
  sales_order_id INTEGER REFERENCES sales_orders(id),
  machine_id INTEGER REFERENCES machines(id),
  planned_qty DOUBLE PRECISION NOT NULL,
  actual_qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  rejected_qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  wastage_qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  planned_start TEXT,
  planned_end TEXT,
  actual_start TEXT,
  actual_end TEXT,
  labor_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
  labor_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  material_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'planned' CHECK(status IN ('planned', 'in_progress', 'qc_pending', 'completed', 'rework')),
  supervisor_id INTEGER REFERENCES users(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, wo_no)
);

-- 8. Project Management (Engineering & Water Treatment)
CREATE TABLE IF NOT EXISTS projects (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  business_unit_id INTEGER REFERENCES business_units(id),
  project_code TEXT NOT NULL,
  name TEXT NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  quotation_id INTEGER REFERENCES quotations(id),
  project_manager_id INTEGER REFERENCES users(id),
  start_date TEXT NOT NULL,
  target_end_date TEXT,
  contract_value DOUBLE PRECISION NOT NULL DEFAULT 0,
  approved_budget DOUBLE PRECISION NOT NULL DEFAULT 0,
  actual_expenditure DOUBLE PRECISION NOT NULL DEFAULT 0,
  material_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  labor_cost DOUBLE PRECISION NOT NULL DEFAULT 0,
  completion_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'planning' CHECK(status IN ('planning', 'active', 'on_hold', 'completed', 'closed')),
  budget_approval_status TEXT NOT NULL DEFAULT 'approved',
  completion_approved_by INTEGER REFERENCES users(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, project_code)
);

CREATE TABLE IF NOT EXISTS project_milestones (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  due_date TEXT,
  weight_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending',
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS project_tasks (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  milestone_id INTEGER REFERENCES project_milestones(id),
  title TEXT NOT NULL,
  assigned_to INTEGER REFERENCES users(id),
  priority TEXT NOT NULL DEFAULT 'medium',
  due_date TEXT,
  status TEXT NOT NULL DEFAULT 'todo',
  logged_hours DOUBLE PRECISION NOT NULL DEFAULT 0,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS project_expenses (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  expense_type TEXT NOT NULL CHECK(expense_type IN ('material', 'labor', 'contractor', 'site', 'transport')),
  description TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  expense_date TEXT NOT NULL,
  vendor_id INTEGER REFERENCES vendors(id),
  recorded_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS project_contractors (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  contractor_name TEXT NOT NULL,
  scope TEXT,
  contract_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  paid_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active'
);

CREATE TABLE IF NOT EXISTS site_progress_reports (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  report_date TEXT NOT NULL,
  reported_by INTEGER REFERENCES users(id),
  progress_pct DOUBLE PRECISION NOT NULL DEFAULT 0,
  summary TEXT NOT NULL,
  issues TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 9. Finance & Accounts
CREATE TABLE IF NOT EXISTS bank_accounts (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  account_name TEXT NOT NULL,
  bank_name TEXT,
  account_no_masked TEXT,
  ifsc TEXT,
  account_type TEXT NOT NULL DEFAULT 'bank' CHECK(account_type IN ('bank', 'cash')),
  current_balance DOUBLE PRECISION NOT NULL DEFAULT 0,
  is_demo INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS invoices (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  business_unit_id INTEGER REFERENCES business_units(id),
  invoice_no TEXT NOT NULL,
  invoice_type TEXT NOT NULL CHECK(invoice_type IN ('sales', 'purchase')),
  customer_id INTEGER REFERENCES customers(id),
  vendor_id INTEGER REFERENCES vendors(id),
  sales_order_id INTEGER REFERENCES sales_orders(id),
  po_id INTEGER REFERENCES purchase_orders(id),
  project_id INTEGER REFERENCES projects(id),
  invoice_date TEXT NOT NULL,
  due_date TEXT,
  subtotal DOUBLE PRECISION NOT NULL DEFAULT 0,
  cgst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  sgst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  igst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  total_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  paid_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unpaid' CHECK(status IN ('unpaid', 'partial', 'paid', 'overdue')),
  created_by INTEGER REFERENCES users(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, invoice_no)
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  payment_no TEXT NOT NULL,
  direction TEXT NOT NULL CHECK(direction IN ('receipt', 'voucher')),
  invoice_id INTEGER REFERENCES invoices(id),
  bank_account_id INTEGER REFERENCES bank_accounts(id),
  party_type TEXT NOT NULL CHECK(party_type IN ('customer', 'vendor', 'expense')),
  party_id INTEGER,
  amount DOUBLE PRECISION NOT NULL,
  payment_date TEXT NOT NULL,
  payment_mode TEXT NOT NULL DEFAULT 'NEFT',
  reference_no TEXT,
  status TEXT NOT NULL DEFAULT 'completed',
  recorded_by INTEGER REFERENCES users(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, payment_no)
);

CREATE TABLE IF NOT EXISTS expenses (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  department_id INTEGER REFERENCES departments(id),
  project_id INTEGER REFERENCES projects(id),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount DOUBLE PRECISION NOT NULL,
  gst_amount DOUBLE PRECISION NOT NULL DEFAULT 0,
  expense_date TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  submitted_by INTEGER REFERENCES users(id),
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 10. HR & Employee Management
CREATE TABLE IF NOT EXISTS employees (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id),
  branch_id INTEGER REFERENCES branches(id),
  department_id INTEGER REFERENCES departments(id),
  employee_code TEXT NOT NULL,
  full_name TEXT NOT NULL,
  designation TEXT,
  join_date TEXT,
  shift_name TEXT NOT NULL DEFAULT 'General (09:00-18:00)',
  base_salary DOUBLE PRECISION NOT NULL DEFAULT 0,
  hra DOUBLE PRECISION NOT NULL DEFAULT 0,
  allowances DOUBLE PRECISION NOT NULL DEFAULT 0,
  deductions DOUBLE PRECISION NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active',
  phone TEXT,
  email TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, employee_code)
);

CREATE TABLE IF NOT EXISTS attendance (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  attendance_date TEXT NOT NULL,
  check_in TEXT,
  check_out TEXT,
  status TEXT NOT NULL CHECK(status IN ('present', 'absent', 'half_day', 'leave', 'wfh')),
  shift_name TEXT,
  notes TEXT,
  UNIQUE(employee_id, attendance_date)
);

CREATE TABLE IF NOT EXISTS leave_requests (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  days DOUBLE PRECISION NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  approval_status TEXT NOT NULL DEFAULT 'pending',
  approved_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS payroll_runs (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id) ON DELETE CASCADE,
  pay_month TEXT NOT NULL,
  working_days DOUBLE PRECISION NOT NULL DEFAULT 26,
  present_days DOUBLE PRECISION NOT NULL DEFAULT 26,
  gross_salary DOUBLE PRECISION NOT NULL,
  deductions DOUBLE PRECISION NOT NULL DEFAULT 0,
  net_salary DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'processed',
  processed_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(employee_id, pay_month)
);

-- 11. Quality Management
CREATE TABLE IF NOT EXISTS quality_inspections (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  inspection_no TEXT NOT NULL,
  stage TEXT NOT NULL CHECK(stage IN ('incoming', 'in_process', 'finished')),
  reference_type TEXT,
  reference_id TEXT,
  item_id INTEGER REFERENCES items(id),
  inspector_id INTEGER REFERENCES users(id),
  inspection_date TEXT NOT NULL,
  sample_size DOUBLE PRECISION NOT NULL DEFAULT 1,
  passed_qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  failed_qty DOUBLE PRECISION NOT NULL DEFAULT 0,
  checklist_json TEXT,
  result TEXT NOT NULL CHECK(result IN ('pass', 'fail', 'conditional')),
  ncr_raised INTEGER NOT NULL DEFAULT 0,
  capa_action TEXT,
  approved_by INTEGER REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'open',
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, inspection_no)
);

-- 12. Service & Customer Support
CREATE TABLE IF NOT EXISTS service_tickets (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  branch_id INTEGER REFERENCES branches(id),
  business_unit_id INTEGER REFERENCES business_units(id),
  ticket_no TEXT NOT NULL,
  customer_id INTEGER NOT NULL REFERENCES customers(id),
  project_id INTEGER REFERENCES projects(id),
  ticket_type TEXT NOT NULL CHECK(ticket_type IN ('installation', 'complaint', 'preventive_service', 'warranty')),
  subject TEXT NOT NULL,
  description TEXT,
  priority TEXT NOT NULL DEFAULT 'medium',
  warranty_status TEXT NOT NULL DEFAULT 'in_warranty',
  assigned_engineer_id INTEGER REFERENCES users(id),
  visit_date TEXT,
  visit_report TEXT,
  spare_parts_used TEXT,
  feedback_rating INTEGER,
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open', 'assigned', 'in_progress', 'resolved', 'closed')),
  resolution_notes TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(company_id, ticket_no)
);

-- 13. Unified Approvals, Notifications & Documents
CREATE TABLE IF NOT EXISTS approvals (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  module TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  entity_ref TEXT NOT NULL,
  title TEXT NOT NULL,
  amount DOUBLE PRECISION DEFAULT 0,
  requester_id INTEGER REFERENCES users(id),
  approver_id INTEGER REFERENCES users(id),
  request_date TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
  comments TEXT,
  action_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id),
  channel TEXT NOT NULL DEFAULT 'in_app' CHECK(channel IN ('in_app', 'email', 'whatsapp')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link_module TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  delivery_status TEXT NOT NULL DEFAULT 'delivered',
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS documents (
  id SERIAL PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  module TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  file_name TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  mime_type TEXT,
  file_size INTEGER NOT NULL DEFAULT 0,
  uploaded_by INTEGER REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_audit_company_created ON audit_logs(company_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_company_type ON invoices(company_id, invoice_type, status);
CREATE INDEX IF NOT EXISTS idx_stock_company_item ON inventory_stock(company_id, item_id);
CREATE INDEX IF NOT EXISTS idx_projects_company_status ON projects(company_id, status);
CREATE INDEX IF NOT EXISTS idx_approvals_company_status ON approvals(company_id, status);
CREATE INDEX IF NOT EXISTS idx_attendance_company_date ON attendance(company_id, attendance_date);

-- Security: Enable Row Level Security (RLS) on all tables in omneity_erp
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT tablename FROM pg_tables WHERE schemaname = 'omneity_erp'
  LOOP
    EXECUTE format('ALTER TABLE omneity_erp.%I ENABLE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END $$;

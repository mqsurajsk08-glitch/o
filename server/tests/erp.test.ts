import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import type { Server } from 'node:http';

const tempDbPath = path.join(os.tmpdir(), `omneity-test-${Date.now()}.db`);
process.env.ERP_DB_PATH = tempDbPath;
process.env.ERP_ALLOW_DEMO_SEED = 'true';
process.env.ERP_JWT_SECRET = 'test-secret-omneity-ai7-verification-key';

let server: Server;
let baseUrl = '';

async function reqJson(urlPath: string, token = '', options: RequestInit = {}) {
  const headers = new Headers(options.headers || {});
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${baseUrl}${urlPath}`, { ...options, headers });
  const text = await res.text();
  let json: any = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: res.status, headers: res.headers, body: json };
}

async function loginAs(email: string): Promise<string> {
  const res = await reqJson('/api/auth/login', '', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'Omneity@2026' }),
  });
  assert.equal(res.status, 200, `Expected 200 login for ${email}, got ${res.status}`);
  assert.ok(res.body.token);
  return res.body.token;
}

describe('Omneity ERP — End-to-End API & Security Suite', () => {
  before(async () => {
    const { createApp } = await import('../src/app.js');
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    const { closeDb } = await import('../src/db/connection.js');
    try {
      await closeDb();
    } catch {
      // ignore if already closed
    }
    for (const suffix of ['', '-wal', '-shm']) {
      try {
        if (fs.existsSync(tempDbPath + suffix)) {
          fs.unlinkSync(tempDbPath + suffix);
        }
      } catch {
        // ignore Windows temp cleanup lock
      }
    }
  });

  it('1. Rejects unauthenticated access and invalid credentials', async () => {
    const unauth = await reqJson('/api/dashboard');
    assert.equal(unauth.status, 401);

    const badLogin = await reqJson('/api/auth/login', '', {
      method: 'POST',
      body: JSON.stringify({ email: 'director@omneity-demo.in', password: 'WrongPassword!' }),
    });
    assert.equal(badLogin.status, 401);
  });

  it('2. Enforces Role-Based Access Control (RBAC) and Employee HR self-scoping', async () => {
    const empToken = await loginAs('employee@omneity-demo.in');

    // Employee must NOT access Finance or Settings
    const finRes = await reqJson('/api/finance/overview', empToken);
    assert.equal(finRes.status, 403);

    const settingsRes = await reqJson('/api/settings/users', empToken);
    assert.equal(settingsRes.status, 403);

    // Employee HR view must be strictly scoped to their own record only
    const hrRes = await reqJson('/api/hr/employees', empToken);
    assert.equal(hrRes.status, 200);
    assert.equal(hrRes.body.scopedToSelf, true);
    assert.equal(hrRes.body.employees.length, 1);
    assert.equal(hrRes.body.employees[0].email, 'employee@omneity-demo.in');
  });

  it('3. Executes CRM Quotation -> Approval -> Sales Order -> Invoice -> Payment Receipt', async () => {
    const salesToken = await loginAs('sales@omneity-demo.in');
    const dirToken = await loginAs('director@omneity-demo.in');
    const accToken = await loginAs('accounts@omneity-demo.in');

    // Create quotation (auto-queues approval)
    const qtRes = await reqJson('/api/crm/quotations', salesToken, {
      method: 'POST',
      body: JSON.stringify({
        customer_id: 1,
        business_unit_id: 2,
        notes: 'Integration test quote',
        items: [{ description: 'RO High-Pressure Skid', qty: 1, unit_price: 200000, gst_rate: 18 }],
      }),
    });
    assert.equal(qtRes.status, 201);
    assert.equal(qtRes.body.total_amount, 236000);

    // Find pending approval
    const appList = await reqJson('/api/approvals?status=pending', dirToken);
    const matching = appList.body.approvals.find((a: any) => a.entity_ref === qtRes.body.quotation_no);
    assert.ok(matching, 'Quotation approval entry should exist');

    // Approve quotation
    const dec = await reqJson(`/api/approvals/${matching.id}/decision`, dirToken, {
      method: 'POST',
      body: JSON.stringify({ decision: 'approved', comments: 'Approved in test' }),
    });
    assert.equal(dec.status, 200);

    // Convert to Sales Order
    const soRes = await reqJson(`/api/crm/quotations/${qtRes.body.id}/convert-to-order`, salesToken, { method: 'POST' });
    assert.equal(soRes.status, 201);
    assert.ok(soRes.body.so_no.startsWith('SO-'));

    // Generate Sales Invoice
    const invRes = await reqJson(`/api/crm/sales-orders/${soRes.body.id}/create-invoice`, salesToken, { method: 'POST' });
    assert.equal(invRes.status, 201);

    // Record full Payment Receipt
    const payRes = await reqJson('/api/finance/payments', accToken, {
      method: 'POST',
      body: JSON.stringify({
        direction: 'receipt',
        invoice_id: invRes.body.id,
        bank_account_id: 1,
        amount: 236000,
        payment_mode: 'RTGS',
        reference_no: 'TEST-RTGS-001',
      }),
    });
    assert.equal(payRes.status, 201);
  });

  it('4. Executes Purchase Order -> Approval -> GRN -> Stock Inward & Rejects Over-Issue', async () => {
    const purToken = await loginAs('purchase@omneity-demo.in');
    const dirToken = await loginAs('director@omneity-demo.in');
    const invToken = await loginAs('inventory@omneity-demo.in');

    const poRes = await reqJson('/api/purchase/orders', purToken, {
      method: 'POST',
      body: JSON.stringify({
        vendor_id: 1,
        items: [{ item_id: 2, description: 'RO Membrane Element 8040', qty: 5, unit_price: 14500, gst_rate: 18 }],
      }),
    });
    assert.equal(poRes.status, 201);

    const appList = await reqJson('/api/approvals?status=pending', dirToken);
    const poApp = appList.body.approvals.find((a: any) => a.entity_ref === poRes.body.po_no);
    assert.ok(poApp);

    await reqJson(`/api/approvals/${poApp.id}/decision`, dirToken, {
      method: 'POST',
      body: JSON.stringify({ decision: 'approved' }),
    });

    const grnRes = await reqJson('/api/purchase/grns', purToken, {
      method: 'POST',
      body: JSON.stringify({
        po_id: poRes.body.id,
        warehouse_id: 1,
        items: [{ item_id: 2, ordered_qty: 5, received_qty: 5, accepted_qty: 5, unit_cost: 14500 }],
      }),
    });
    assert.equal(grnRes.status, 201);

    // Attempt over-issue (should reject cleanly with 400 INSUFFICIENT_STOCK)
    const badMove = await reqJson('/api/inventory/movements', invToken, {
      method: 'POST',
      body: JSON.stringify({
        item_id: 2,
        warehouse_id: 1,
        movement_type: 'issue',
        qty: 999999,
      }),
    });
    assert.equal(badMove.status, 400);
    assert.match(badMove.body.error, /INSUFFICIENT_STOCK/);
  });

  it('5. Enforces RBAC in AI7 Assistant & Generates Real Excel/PDF Reports', async () => {
    const dirToken = await loginAs('director@omneity-demo.in');
    const empToken = await loginAs('employee@omneity-demo.in');

    // Director receives verified facts + separated AI recommendations
    const aiDir = await reqJson('/api/ai/query', dirToken, {
      method: 'POST',
      body: JSON.stringify({ question: 'What is our total sales this month and which projects are exceeding their budgets?' }),
    });
    assert.equal(aiDir.status, 200);
    assert.ok(aiDir.body.verifiedFacts.length > 0);
    assert.ok(Array.isArray(aiDir.body.aiRecommendations));

    // Employee asking about monthly sales must have finance/crm blocked
    const aiEmp = await reqJson('/api/ai/query', empToken, {
      method: 'POST',
      body: JSON.stringify({ question: 'What is our total sales this month?' }),
    });
    assert.equal(aiEmp.status, 200);
    assert.ok(aiEmp.body.blockedModules.includes('finance'));

    // Excel export
    const xlsxRes = await fetch(`${baseUrl}/api/reports/project_profitability/export?format=xlsx`, {
      headers: { Authorization: `Bearer ${dirToken}` },
    });
    assert.equal(xlsxRes.status, 200);
    assert.match(xlsxRes.headers.get('content-type') || '', /spreadsheetml/);
    const xlsxBuf = await xlsxRes.arrayBuffer();
    assert.ok(xlsxBuf.byteLength > 1000);

    // PDF export
    const pdfRes = await fetch(`${baseUrl}/api/reports/daily_monthly_sales/export?format=pdf`, {
      headers: { Authorization: `Bearer ${dirToken}` },
    });
    assert.equal(pdfRes.status, 200);
    assert.match(pdfRes.headers.get('content-type') || '', /pdf/);
    const pdfBuf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdfBuf.subarray(0, 4).toString(), '%PDF');
  });

  it('6. Executes Approaching Customer Enquiry -> Quotation -> Send -> PDF & Project Milestones', async () => {
    const salesToken = await loginAs('sales@omneity-demo.in');
    const dirToken = await loginAs('director@omneity-demo.in');

    // Approaching new customer logs an enquiry inline
    const enqRes = await reqJson('/api/crm/enquiries', salesToken, {
      method: 'POST',
      body: JSON.stringify({
        business_unit_id: 2,
        subject: '150 KLD ETP + RO Turnkey Plant',
        requirements: 'Zero liquid discharge skid with PLC automation',
        new_customer: {
          name: 'Apex Textile Mills Pvt Ltd',
          contact_person: 'Vikram Patel',
          phone: '+91-9876501234',
          email: 'vikram@apextextiles.in',
          city: 'Surat',
        },
      }),
    });
    assert.equal(enqRes.status, 201);
    assert.ok(enqRes.body.enquiry_no.startsWith('ENQ-'));
    assert.ok(enqRes.body.customer_id);

    // Prepare Quotation directly from Enquiry
    const qtRes = await reqJson('/api/crm/quotations', salesToken, {
      method: 'POST',
      body: JSON.stringify({
        customer_id: enqRes.body.customer_id,
        business_unit_id: 2,
        enquiry_id: enqRes.body.id,
        notes: '30% advance, 60 days delivery',
        items: [{ description: '150 KLD ETP + RO Skid', qty: 1, unit_price: 1200000, gst_rate: 18 }],
      }),
    });
    assert.equal(qtRes.status, 201);

    // Verify enquiry transitioned to 'quoted'
    const enqList = await reqJson('/api/crm/enquiries', salesToken);
    const updatedEnq = enqList.body.enquiries.find((e: any) => e.id === enqRes.body.id);
    assert.equal(updatedEnq.status, 'quoted');

    // Approve & Send Quotation
    const appList = await reqJson('/api/approvals?status=pending', dirToken);
    const qtApp = appList.body.approvals.find((a: any) => a.entity_ref === qtRes.body.quotation_no);
    assert.ok(qtApp);
    await reqJson(`/api/approvals/${qtApp.id}/decision`, dirToken, {
      method: 'POST',
      body: JSON.stringify({ decision: 'approved' }),
    });

    const sendRes = await reqJson(`/api/crm/quotations/${qtRes.body.id}/send`, salesToken, {
      method: 'POST',
      body: JSON.stringify({ channel: 'email', recipient: 'vikram@apextextiles.in' }),
    });
    assert.equal(sendRes.status, 200);
    assert.equal(sendRes.body.status, 'sent');

    // Download Quotation PDF
    const qtPdfRes = await fetch(`${baseUrl}/api/crm/quotations/${qtRes.body.id}/pdf`, {
      headers: { Authorization: `Bearer ${salesToken}` },
    });
    assert.equal(qtPdfRes.status, 200);
    assert.match(qtPdfRes.headers.get('content-type') || '', /pdf/);
    const qtPdfBuf = Buffer.from(await qtPdfRes.arrayBuffer());
    assert.equal(qtPdfBuf.subarray(0, 4).toString(), '%PDF');

    // Project Milestone & Contractor endpoints
    const milRes = await reqJson('/api/projects/1/milestones', dirToken, {
      method: 'POST',
      body: JSON.stringify({ title: 'Site Commissioning Sign-off', weight_pct: 15 }),
    });
    assert.equal(milRes.status, 201);

    const contrRes = await reqJson('/api/projects/1/contractors', dirToken, {
      method: 'POST',
      body: JSON.stringify({ contractor_name: 'Narmada Piping Engineers', scope: 'SS316 Header Piping', contract_amount: 145000 }),
    });
    assert.equal(contrRes.status, 201);
  });
});

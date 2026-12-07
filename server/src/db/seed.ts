import { db, runInTransaction } from './connection.js';
import { ROLE_DEFINITIONS, ERP_MODULES } from './permissions.js';
import { hashPassword } from '../security/crypto.js';

export async function seedDemoDatabaseIfEmpty(): Promise<void> {
  const existingCompany = await db.get<{ id: number }>('SELECT id FROM companies LIMIT 1');
  if (existingCompany) {
    return;
  }

  await runInTransaction(async (tx) => {
    const compRes = await tx.run(
      `INSERT INTO companies (code, name, gstin, pan, address, currency)
       VALUES (?, ?, ?, ?, ?, ?)`,
      'OMN-GRP',
      'Omneity Group (Demo Workspace)',
      '27AABCO1234F1Z5',
      'AABCO1234F',
      'Plot 42, Industrial Estate, Pune, Maharashtra 411019',
      'INR'
    );
    const companyId = compRes.lastInsertRowid;

    const branchMain = (
      await tx.run(
        `INSERT INTO branches (company_id, code, name, city, state, address) VALUES (?, ?, ?, ?, ?, ?)`,
        companyId,
        'BR-PUNE',
        'Pune HQ & Plant 1',
        'Pune',
        'Maharashtra',
        'MIDC Chakan Phase II, Pune'
      )
    ).lastInsertRowid;
    const branchWest = (
      await tx.run(
        `INSERT INTO branches (company_id, code, name, city, state, address) VALUES (?, ?, ?, ?, ?, ?)`,
        companyId,
        'BR-AHM',
        'Ahmedabad Regional Branch',
        'Ahmedabad',
        'Gujarat',
        'GIDC Vatva, Ahmedabad'
      )
    ).lastInsertRowid;

    const buRoad = (
      await tx.run(
        `INSERT INTO business_units (company_id, code, name, description) VALUES (?, ?, ?, ?)`,
        companyId,
        'BU-ROAD',
        'Road Safety Products & Manufacturing',
        'Crash barriers, signage, thermoplastic road markings and safety hardware'
      )
    ).lastInsertRowid;
    const buWater = (
      await tx.run(
        `INSERT INTO business_units (company_id, code, name, description) VALUES (?, ?, ?, ?)`,
        companyId,
        'BU-WTP',
        'Water Treatment Projects (WTP/STP/ETP/RO)',
        'Turnkey water, sewage, effluent treatment and RO plants'
      )
    ).lastInsertRowid;
    const buEng = (
      await tx.run(
        `INSERT INTO business_units (company_id, code, name, description) VALUES (?, ?, ?, ?)`,
        companyId,
        'BU-ENG',
        'Engineering & Machinery Manufacturing',
        'Precision fabricated industrial assemblies and heavy machinery'
      )
    ).lastInsertRowid;
    const buSpm = (
      await tx.run(
        `INSERT INTO business_units (company_id, code, name, description) VALUES (?, ?, ?, ?)`,
        companyId,
        'BU-SPM',
        'SPM, Hydraulics & Conveyor Systems',
        'Special-purpose machines, hydraulic power packs and automated conveyors'
      )
    ).lastInsertRowid;
    const buService = (
      await tx.run(
        `INSERT INTO business_units (company_id, code, name, description) VALUES (?, ?, ?, ?)`,
        companyId,
        'BU-SRV',
        'Projects, Installation & After-Sales Services',
        'Field commissioning, AMC, warranty and spare parts support'
      )
    ).lastInsertRowid;

    const deptMgmt = (await tx.run(`INSERT INTO departments (company_id, branch_id, code, name) VALUES (?, ?, ?, ?)`, companyId, branchMain, 'DEPT-MGT', 'Executive Management')).lastInsertRowid;
    const deptSales = (await tx.run(`INSERT INTO departments (company_id, branch_id, code, name) VALUES (?, ?, ?, ?)`, companyId, branchMain, 'DEPT-SLS', 'Sales & CRM')).lastInsertRowid;
    const deptProd = (await tx.run(`INSERT INTO departments (company_id, branch_id, code, name) VALUES (?, ?, ?, ?)`, companyId, branchMain, 'DEPT-PRD', 'Manufacturing & Production')).lastInsertRowid;
    const deptProj = (await tx.run(`INSERT INTO departments (company_id, branch_id, code, name) VALUES (?, ?, ?, ?)`, companyId, branchMain, 'DEPT-PRJ', 'Engineering Projects')).lastInsertRowid;
    const deptProc = (await tx.run(`INSERT INTO departments (company_id, branch_id, code, name) VALUES (?, ?, ?, ?)`, companyId, branchMain, 'DEPT-PRC', 'Procurement & Stores')).lastInsertRowid;
    const deptFin = (await tx.run(`INSERT INTO departments (company_id, branch_id, code, name) VALUES (?, ?, ?, ?)`, companyId, branchMain, 'DEPT-FIN', 'Finance & Accounts')).lastInsertRowid;
    const deptHr = (await tx.run(`INSERT INTO departments (company_id, branch_id, code, name) VALUES (?, ?, ?, ?)`, companyId, branchMain, 'DEPT-HR', 'Human Resources')).lastInsertRowid;
    const deptSvc = (await tx.run(`INSERT INTO departments (company_id, branch_id, code, name) VALUES (?, ?, ?, ?)`, companyId, branchWest, 'DEPT-SVC', 'Field Service & Quality')).lastInsertRowid;

    const roleIds: Record<string, number> = {};
    for (const def of ROLE_DEFINITIONS) {
      const rId = (
        await tx.run(
          `INSERT INTO roles (company_id, code, name, description, is_system) VALUES (?, ?, ?, ?, 1)`,
          companyId,
          def.code,
          def.name,
          def.description
        )
      ).lastInsertRowid;
      roleIds[def.code] = rId;
      for (const mod of ERP_MODULES) {
        const [v, c, e, a, ex, d] = def.permissions[mod];
        await tx.run(
          `INSERT INTO role_permissions (role_id, module, can_view, can_create, can_edit, can_approve, can_export, can_delete)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          rId,
          mod,
          v,
          c,
          e,
          a,
          ex,
          d
        );
      }
    }

    const demoPass = hashPassword('Omneity@2026');
    const createDemoUser = async (
      roleCode: string,
      branchId: number,
      deptId: number,
      empCode: string,
      fullName: string,
      email: string,
      phone: string
    ): Promise<number> => {
      const r = await tx.run(
        `INSERT INTO users (company_id, branch_id, department_id, role_id, employee_code, full_name, email, phone, password_hash, password_salt, is_active, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1)`,
        companyId,
        branchId,
        deptId,
        roleIds[roleCode],
        empCode,
        fullName,
        email,
        phone,
        demoPass.hash,
        demoPass.salt
      );
      return r.lastInsertRowid;
    };

    const uAdmin = await createDemoUser('super_admin', branchMain, deptMgmt, 'AI7-001', '[DEMO] AI7 System Admin', 'admin@omneity-demo.in', '+91-9000000001');
    const uDirector = await createDemoUser('owner_director', branchMain, deptMgmt, 'OMN-001', '[DEMO] Managing Director', 'director@omneity-demo.in', '+91-9000000002');
    await createDemoUser('general_manager', branchMain, deptMgmt, 'OMN-002', '[DEMO] General Manager', 'gm@omneity-demo.in', '+91-9000000003');
    const uSales = await createDemoUser('sales_manager', branchMain, deptSales, 'OMN-010', '[DEMO] Sales Manager', 'sales@omneity-demo.in', '+91-9000000010');
    const uPurchase = await createDemoUser('purchase_manager', branchMain, deptProc, 'OMN-011', '[DEMO] Purchase Manager', 'purchase@omneity-demo.in', '+91-9000000011');
    const uInventory = await createDemoUser('inventory_manager', branchMain, deptProc, 'OMN-012', '[DEMO] Inventory Manager', 'inventory@omneity-demo.in', '+91-9000000012');
    const uProduction = await createDemoUser('production_manager', branchMain, deptProd, 'OMN-013', '[DEMO] Production Manager', 'production@omneity-demo.in', '+91-9000000013');
    const uProject = await createDemoUser('project_manager', branchMain, deptProj, 'OMN-014', '[DEMO] Project Manager', 'projects@omneity-demo.in', '+91-9000000014');
    const uAccounts = await createDemoUser('accounts_manager', branchMain, deptFin, 'OMN-015', '[DEMO] Accounts Manager', 'accounts@omneity-demo.in', '+91-9000000015');
    const uHr = await createDemoUser('hr_manager', branchMain, deptHr, 'OMN-016', '[DEMO] HR Manager', 'hr@omneity-demo.in', '+91-9000000016');
    const uService = await createDemoUser('service_manager', branchWest, deptSvc, 'OMN-017', '[DEMO] Service Manager', 'service@omneity-demo.in', '+91-9000000017');
    const uDeptHead = await createDemoUser('department_head', branchMain, deptProd, 'OMN-018', '[DEMO] Plant Dept Head', 'depthead@omneity-demo.in', '+91-9000000018');
    const uEmployee = await createDemoUser('employee', branchMain, deptProj, 'OMN-101', '[DEMO] Site Engineer', 'employee@omneity-demo.in', '+91-9000000101');

    const whMain = (await tx.run(`INSERT INTO warehouses (company_id, branch_id, code, name, location) VALUES (?, ?, ?, ?, ?)`, companyId, branchMain, 'WH-PUNE-01', 'Pune Central Stores', 'Chakan Plant Bay A')).lastInsertRowid;
    const whFg = (await tx.run(`INSERT INTO warehouses (company_id, branch_id, code, name, location) VALUES (?, ?, ?, ?, ?)`, companyId, branchMain, 'WH-FG-01', 'Finished Goods Dispatch Yard', 'Chakan Plant Bay C')).lastInsertRowid;
    const whWest = (await tx.run(`INSERT INTO warehouses (company_id, branch_id, code, name, location) VALUES (?, ?, ?, ?, ?)`, companyId, branchWest, 'WH-AHM-01', 'Ahmedabad Spares Hub', 'Vatva GIDC')).lastInsertRowid;

    const addItem = async (
      sku: string,
      name: string,
      category: string,
      type: 'raw_material' | 'finished_goods' | 'wip' | 'spare_parts',
      unit: string,
      hsn: string,
      reorder: number,
      minStock: number,
      cost: number,
      price: number,
      trackBatch = 0
    ): Promise<number> => {
      const r = await tx.run(
        `INSERT INTO items (company_id, sku, barcode, qr_payload, name, category, item_type, unit, hsn_code, reorder_level, min_stock, standard_cost, selling_price, gst_rate, track_batch_serial, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 18, ?, 1)`,
        companyId,
        sku,
        `890${sku.replace(/\D/g, '').padStart(9, '0')}`,
        JSON.stringify({ sku, company: 'OMN-GRP' }),
        name,
        category,
        type,
        unit,
        hsn,
        reorder,
        minStock,
        cost,
        price,
        trackBatch
      );
      return r.lastInsertRowid;
    };

    const itSheet = await addItem('RM-1001', '[DEMO] Galvanized Steel Coil 3mm', 'Metals', 'raw_material', 'KG', '7210', 1200, 800, 74, 0, 1);
    const itMembrane = await addItem('RM-1002', '[DEMO] RO Membrane Element 8040', 'Water Filtration', 'raw_material', 'PCS', '8421', 25, 15, 14500, 0, 1);
    const itHydPump = await addItem('RM-1003', '[DEMO] Hydraulic Piston Pump 45cc', 'Hydraulics', 'raw_material', 'PCS', '8413', 10, 6, 18200, 0, 1);
    const itBeads = await addItem('RM-1004', '[DEMO] Reflective Glass Beads (Road Marking)', 'Road Safety', 'raw_material', 'KG', '7018', 500, 300, 92, 0, 1);
    const itBarrier = await addItem('FG-2001', '[DEMO] W-Beam Highway Crash Barrier 4m', 'Road Safety', 'finished_goods', 'PCS', '7308', 80, 40, 2950, 4200, 0);
    const itRoSkid = await addItem('FG-2002', '[DEMO] Industrial RO Skid 5000 LPH', 'Water Treatment', 'finished_goods', 'SET', '8421', 2, 1, 385000, 525000, 1);
    const itConveyor = await addItem('FG-2003', '[DEMO] Modular Roller Conveyor 6m', 'SPM & Conveyors', 'finished_goods', 'SET', '8428', 3, 2, 112000, 162000, 1);
    const itWipFrame = await addItem('WIP-3001', '[DEMO] Welded Skid Chassis Frame', 'Sub-Assembly', 'wip', 'PCS', '7308', 5, 2, 24000, 0, 0);
    const itSealKit = await addItem('SP-4001', '[DEMO] High-Pressure Pump Seal Kit', 'Spares', 'spare_parts', 'SET', '8484', 20, 12, 1850, 2900, 0);
    const itDosing = await addItem('SP-4002', '[DEMO] Dosing Valve Solenoid 24V', 'Spares', 'spare_parts', 'PCS', '8481', 15, 10, 2400, 3600, 0);

    const seedStock = async (wh: number, item: number, qty: number, cost: number, batch = 'B2026-01') => {
      await tx.run(
        `INSERT INTO inventory_stock (company_id, warehouse_id, item_id, batch_no, serial_no, qty_on_hand, unit_cost)
         VALUES (?, ?, ?, ?, '', ?, ?)`,
        companyId,
        wh,
        item,
        batch,
        qty,
        cost
      );
      await tx.run(
        `INSERT INTO stock_movements (company_id, item_id, warehouse_id, movement_type, qty, unit_cost, reference_type, reference_id, batch_no, performed_by, notes)
         VALUES (?, ?, ?, 'receipt', ?, ?, 'opening_demo', 'INIT-2026', ?, ?, 'Initial demo stock balance')`,
        companyId,
        item,
        wh,
        qty,
        cost,
        batch,
        uInventory
      );
    };

    await seedStock(whMain, itSheet, 3400, 74, 'B26-GC01');
    await seedStock(whMain, itMembrane, 11, 14500, 'B26-RO09');
    await seedStock(whMain, itHydPump, 14, 18200, 'B26-HY04');
    await seedStock(whMain, itBeads, 260, 92, 'B26-GB02');
    await seedStock(whFg, itBarrier, 145, 2950, 'B26-WB12');
    await seedStock(whFg, itRoSkid, 3, 385000, 'SN-RO-104');
    await seedStock(whFg, itConveyor, 4, 112000, 'SN-CV-208');
    await seedStock(whMain, itWipFrame, 7, 24000, 'WIP-01');
    await seedStock(whWest, itSealKit, 8, 1850, 'SP-01');
    await seedStock(whWest, itDosing, 22, 2400, 'SP-02');

    const cust1 = (
      await tx.run(
        `INSERT INTO customers (company_id, business_unit_id, customer_code, name, gstin, contact_person, email, phone, billing_address, city, state, credit_limit, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        buWater,
        'CUST-001',
        '[DEMO] Apex Infra Water Works Ltd',
        '27AAACA5511K1Z2',
        'Rajesh Kulkarni',
        'procurement@apexwater-demo.in',
        '+91-9822001101',
        'Bhosari MIDC, Pune',
        'Pune',
        'Maharashtra',
        5000000
      )
    ).lastInsertRowid;
    const cust2 = (
      await tx.run(
        `INSERT INTO customers (company_id, business_unit_id, customer_code, name, gstin, contact_person, email, phone, billing_address, city, state, credit_limit, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        buRoad,
        'CUST-002',
        '[DEMO] Western Highway Contractors',
        '24AAACW2290D1Z8',
        'Meera Patel',
        'contracts@westernhwy-demo.in',
        '+91-9825002202',
        'SG Highway, Ahmedabad',
        'Ahmedabad',
        'Gujarat',
        3500000
      )
    ).lastInsertRowid;
    const cust3 = (
      await tx.run(
        `INSERT INTO customers (company_id, business_unit_id, customer_code, name, gstin, contact_person, email, phone, billing_address, city, state, credit_limit, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        buSpm,
        'CUST-003',
        '[DEMO] Bharat Precision Auto Components',
        '27AAACB8812M1Z4',
        'Vikram Deshmukh',
        'eng@bharatprecision-demo.in',
        '+91-9890003303',
        'Waluj MIDC, Aurangabad',
        'Aurangabad',
        'Maharashtra',
        4000000
      )
    ).lastInsertRowid;

    const vend1 = (
      await tx.run(
        `INSERT INTO vendors (company_id, vendor_code, name, gstin, pan, contact_person, email, phone, category, address, verification_status, rating, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        'VEND-001',
        '[DEMO] Deccan Steel & Alloys Pvt Ltd',
        '27AAACD1122P1Z1',
        'AAACD1122P',
        'Suresh Nair',
        'sales@deccansteel-demo.in',
        '+91-9811004401',
        'Raw Materials',
        'Kalamboli Steel Market, Navi Mumbai',
        'verified',
        4.6
      )
    ).lastInsertRowid;
    const vend2 = (
      await tx.run(
        `INSERT INTO vendors (company_id, vendor_code, name, gstin, pan, contact_person, email, phone, category, address, verification_status, rating, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        'VEND-002',
        '[DEMO] HydroPure Membranes & Valves',
        '24AAACH7733Q1Z9',
        'AAACH7733Q',
        'Anita Shah',
        'orders@hydropure-demo.in',
        '+91-9824005502',
        'Filtration & Pumps',
        'Naroda GIDC, Ahmedabad',
        'verified',
        4.8
      )
    ).lastInsertRowid;
    const vend3 = (
      await tx.run(
        `INSERT INTO vendors (company_id, vendor_code, name, gstin, pan, contact_person, email, phone, category, address, verification_status, rating, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        'VEND-003',
        '[DEMO] FluidTech Hydraulics India',
        '29AAACF9944R1Z3',
        'AAACF9944R',
        'Karthik Rao',
        'support@fluidtech-demo.in',
        '+91-9845006603',
        'Hydraulics & SPM',
        'Peenya Industrial Area, Bengaluru',
        'pending',
        4.2
      )
    ).lastInsertRowid;

    const lead1 = (
      await tx.run(
        `INSERT INTO leads (company_id, business_unit_id, branch_id, lead_no, company_name, contact_name, email, phone, source, stage, estimated_value, assigned_to, next_followup_date, notes, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        buWater,
        branchMain,
        'LD-2026-001',
        '[DEMO] Metro Textile Dyeing Park',
        'Arun Mehta',
        'arun@metrotextile-demo.in',
        '+91-9820112233',
        'website',
        'proposal',
        4200000,
        uSales,
        '2026-12-12',
        '250 KLD ETP + Zero Liquid Discharge enquiry'
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO leads (company_id, business_unit_id, branch_id, lead_no, company_name, contact_name, email, phone, source, stage, estimated_value, assigned_to, next_followup_date, notes, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      companyId,
      buRoad,
      branchWest,
      'LD-2026-002',
      '[DEMO] NH-48 Expressway Maintainers',
      'Deepak Joshi',
      'deepak@nh48maint-demo.in',
      '+91-9825998877',
      'tender',
      'qualified',
      1850000,
      uSales,
      '2026-12-10',
      '400 units W-beam barriers + thermoplastic paint'
    );

    const enq1 = (
      await tx.run(
        `INSERT INTO enquiries (company_id, lead_id, customer_id, business_unit_id, enquiry_no, subject, requirements, expected_close_date, status, assigned_to, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        lead1,
        cust1,
        buWater,
        'ENQ-2026-001',
        '5000 LPH Industrial RO Skid + Pre-treatment',
        'SS316 skid, PLC automation, TDS < 50 ppm',
        '2026-12-20',
        'quoted',
        uSales
      )
    ).lastInsertRowid;

    await tx.run(
      `INSERT INTO customer_communications (company_id, customer_id, lead_id, channel, summary, followup_date, logged_by) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      companyId,
      cust1,
      lead1,
      'meeting',
      'Technical site review completed with plant utility team; shared layout drawings.',
      '2026-12-11',
      uSales
    );

    const qt1 = (
      await tx.run(
        `INSERT INTO quotations (company_id, branch_id, business_unit_id, quotation_no, customer_id, enquiry_id, quote_date, valid_until, subtotal, gst_amount, total_amount, status, approval_status, approved_by, approved_at, created_by, notes, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?, ?, 1)`,
        companyId,
        branchMain,
        buWater,
        'QT-2026-014',
        cust1,
        enq1,
        '2026-12-01',
        '2026-12-31',
        1050000,
        189000,
        1239000,
        'sent',
        'approved',
        uDirector,
        uSales,
        'Includes commissioning & 12-month warranty'
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO quotation_items (quotation_id, item_id, description, hsn_code, qty, unit_price, gst_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      qt1,
      itRoSkid,
      'Industrial RO Skid 5000 LPH (SS316)',
      '8421',
      2,
      525000,
      18,
      1239000
    );

    const qt2 = (
      await tx.run(
        `INSERT INTO quotations (company_id, branch_id, business_unit_id, quotation_no, customer_id, quote_date, valid_until, subtotal, gst_amount, total_amount, status, approval_status, created_by, notes, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchWest,
        buRoad,
        'QT-2026-015',
        cust2,
        '2026-12-05',
        '2026-12-28',
        840000,
        151200,
        991200,
        'draft',
        'pending',
        uSales,
        'Pending management discount approval (8%)'
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO quotation_items (quotation_id, item_id, description, hsn_code, qty, unit_price, gst_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      qt2,
      itBarrier,
      'W-Beam Highway Crash Barrier 4m',
      '7308',
      200,
      4200,
      18,
      991200
    );

    const so1 = (
      await tx.run(
        `INSERT INTO sales_orders (company_id, branch_id, business_unit_id, so_no, quotation_id, customer_id, order_date, delivery_date, subtotal, gst_amount, total_amount, status, approval_status, delivery_status, sales_person_id, created_by, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buWater,
        'SO-2026-008',
        qt1,
        cust1,
        '2026-12-02',
        '2026-12-22',
        1050000,
        189000,
        1239000,
        'confirmed',
        'approved',
        'in_production',
        uSales,
        uSales
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO sales_order_items (sales_order_id, item_id, description, qty, unit_price, gst_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      so1,
      itRoSkid,
      'Industrial RO Skid 5000 LPH (SS316)',
      2,
      525000,
      18,
      1239000
    );

    const so2 = (
      await tx.run(
        `INSERT INTO sales_orders (company_id, branch_id, business_unit_id, so_no, customer_id, order_date, delivery_date, subtotal, gst_amount, total_amount, status, approval_status, delivery_status, sales_person_id, created_by, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buSpm,
        'SO-2026-009',
        cust3,
        '2026-12-04',
        '2026-12-24',
        486000,
        87480,
        573480,
        'confirmed',
        'approved',
        'dispatched',
        uSales,
        uSales
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO sales_order_items (sales_order_id, item_id, description, qty, unit_price, gst_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      so2,
      itConveyor,
      'Modular Roller Conveyor 6m',
      3,
      162000,
      18,
      573480
    );

    const pr1 = (
      await tx.run(
        `INSERT INTO purchase_requisitions (company_id, branch_id, department_id, pr_no, requester_id, required_date, priority, status, approval_status, notes, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        deptProd,
        'PR-2026-021',
        uProduction,
        '2026-12-14',
        'high',
        'approved',
        'approved',
        'Urgent replenishment for RO 8040 membranes & steel coils'
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO purchase_requisition_items (pr_id, item_id, description, qty, estimated_unit_cost) VALUES (?, ?, ?, ?, ?)`,
      pr1,
      itMembrane,
      'RO Membrane Element 8040',
      30,
      14500
    );
    await tx.run(
      `INSERT INTO vendor_quotes (company_id, pr_id, vendor_id, quote_ref, quoted_amount, lead_time_days, payment_terms, is_selected, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      companyId,
      pr1,
      vend2,
      'HP-Q-882',
      435000,
      4,
      'Net 30',
      1,
      'Lowest lead time & OEM warranty'
    );
    await tx.run(
      `INSERT INTO vendor_quotes (company_id, pr_id, vendor_id, quote_ref, quoted_amount, lead_time_days, payment_terms, is_selected, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      companyId,
      pr1,
      vend3,
      'FT-Q-119',
      452000,
      9,
      '50% Advance',
      0,
      'Alternate supplier quote'
    );

    const po1 = (
      await tx.run(
        `INSERT INTO purchase_orders (company_id, branch_id, business_unit_id, po_no, pr_id, vendor_id, po_date, expected_delivery, subtotal, gst_amount, total_amount, status, approval_status, created_by, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buWater,
        'PO-2026-031',
        pr1,
        vend2,
        '2026-12-03',
        '2026-12-11',
        435000,
        78300,
        513300,
        'issued',
        'approved',
        uPurchase
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO purchase_order_items (po_id, item_id, description, qty, unit_price, gst_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      po1,
      itMembrane,
      'RO Membrane Element 8040',
      30,
      14500,
      18,
      513300
    );

    const po2 = (
      await tx.run(
        `INSERT INTO purchase_orders (company_id, branch_id, business_unit_id, po_no, vendor_id, po_date, expected_delivery, subtotal, gst_amount, total_amount, status, approval_status, created_by, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buRoad,
        'PO-2026-032',
        vend1,
        '2026-12-06',
        '2026-12-16',
        296000,
        53280,
        349280,
        'pending_approval',
        'pending',
        uPurchase
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO purchase_order_items (po_id, item_id, description, qty, unit_price, gst_rate, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      po2,
      itSheet,
      'Galvanized Steel Coil 3mm (4000 KG)',
      4000,
      74,
      18,
      349280
    );

    const grn1 = (
      await tx.run(
        `INSERT INTO goods_received_notes (company_id, branch_id, grn_no, po_id, warehouse_id, received_date, qc_status, received_by, remarks, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        'GRN-2026-019',
        po1,
        whMain,
        '2026-12-05',
        'passed',
        uInventory,
        'Partial batch 10 units inspected and accepted'
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO grn_items (grn_id, item_id, ordered_qty, received_qty, accepted_qty, rejected_qty) VALUES (?, ?, ?, ?, ?, ?)`,
      grn1,
      itMembrane,
      30,
      10,
      10,
      0
    );

    const mc1 = (
      await tx.run(
        `INSERT INTO machines (company_id, branch_id, business_unit_id, machine_code, name, model, manufacturer, serial_no, install_date, specs_json, status, last_service_date, next_service_date, runtime_hours, breakdown_count, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buRoad,
        'MC-ROLL-01',
        '[DEMO] Roll Forming Line 12-Station',
        'RF-1200HD',
        'Mehta Machinery',
        'MM-2022-881',
        '2022-04-15',
        JSON.stringify({ power_kw: 45, max_thickness_mm: 4 }),
        'operational',
        '2026-11-18',
        '2026-12-18',
        4820,
        1
      )
    ).lastInsertRowid;
    const mc2 = (
      await tx.run(
        `INSERT INTO machines (company_id, branch_id, business_unit_id, machine_code, name, model, manufacturer, serial_no, install_date, specs_json, status, last_service_date, next_service_date, runtime_hours, breakdown_count, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buEng,
        'MC-CNC-02',
        '[DEMO] CNC Plasma & Laser Cutter',
        'PL-3015X',
        'LaserTech India',
        'LT-2021-409',
        '2021-09-10',
        JSON.stringify({ power_kw: 60, bed_size: '3000x1500mm' }),
        'maintenance',
        '2026-10-05',
        '2026-12-05',
        6940,
        4
      )
    ).lastInsertRowid;
    const mc3 = (
      await tx.run(
        `INSERT INTO machines (company_id, branch_id, business_unit_id, machine_code, name, model, manufacturer, serial_no, install_date, specs_json, status, last_service_date, next_service_date, runtime_hours, breakdown_count, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buSpm,
        'MC-HYD-03',
        '[DEMO] Hydraulic Test Bench 350 Bar',
        'HTB-350',
        'FluidTech',
        'FT-2023-112',
        '2023-02-01',
        JSON.stringify({ max_pressure_bar: 350 }),
        'operational',
        '2026-11-25',
        '2027-01-25',
        2190,
        0
      )
    ).lastInsertRowid;

    await tx.run(
      `INSERT INTO maintenance_logs (company_id, machine_id, maintenance_type, reported_by, assigned_to, scheduled_date, completed_date, downtime_hours, spare_parts_cost, labor_cost, total_cost, issue_description, resolution_notes, status, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      companyId,
      mc2,
      'breakdown',
      uProduction,
      uEmployee,
      '2026-12-06',
      null,
      11.5,
      14500,
      4200,
      18700,
      'Servo drive thermal fault on Y-axis gantry during 8mm plate cut',
      'Drive cooling fan & encoder cable replacement in progress',
      'in_progress'
    );
    await tx.run(
      `INSERT INTO maintenance_logs (company_id, machine_id, maintenance_type, reported_by, assigned_to, scheduled_date, completed_date, downtime_hours, spare_parts_cost, labor_cost, total_cost, issue_description, resolution_notes, status, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      companyId,
      mc1,
      'preventive',
      uProduction,
      uEmployee,
      '2026-11-18',
      '2026-11-18',
      2.0,
      2800,
      1500,
      4300,
      'Quarterly gearbox oil change and roller alignment check',
      'Completed within schedule; tolerances verified',
      'completed'
    );

    const bom1 = (
      await tx.run(
        `INSERT INTO boms (company_id, business_unit_id, bom_code, finished_item_id, name, version, standard_batch_qty, labor_cost_per_unit, overhead_cost_per_unit, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        buRoad,
        'BOM-WB-01',
        itBarrier,
        'W-Beam Crash Barrier 4m Standard BOM',
        '1.2',
        10,
        320,
        180
      )
    ).lastInsertRowid;
    await tx.run(`INSERT INTO bom_components (bom_id, item_id, qty_per_batch, wastage_pct) VALUES (?, ?, ?, ?)`, bom1, itSheet, 320, 2.5);

    const bom2 = (
      await tx.run(
        `INSERT INTO boms (company_id, business_unit_id, bom_code, finished_item_id, name, version, standard_batch_qty, labor_cost_per_unit, overhead_cost_per_unit, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        buWater,
        'BOM-RO-01',
        itRoSkid,
        'Industrial RO Skid 5000 LPH Assembly',
        '2.0',
        1,
        32000,
        18000
      )
    ).lastInsertRowid;
    await tx.run(`INSERT INTO bom_components (bom_id, item_id, qty_per_batch, wastage_pct) VALUES (?, ?, ?, ?)`, bom2, itWipFrame, 1, 0);
    await tx.run(`INSERT INTO bom_components (bom_id, item_id, qty_per_batch, wastage_pct) VALUES (?, ?, ?, ?)`, bom2, itMembrane, 6, 0);
    await tx.run(`INSERT INTO bom_components (bom_id, item_id, qty_per_batch, wastage_pct) VALUES (?, ?, ?, ?)`, bom2, itHydPump, 2, 0);

    await tx.run(
      `INSERT INTO work_orders (company_id, branch_id, business_unit_id, wo_no, bom_id, sales_order_id, machine_id, planned_qty, actual_qty, rejected_qty, wastage_qty, planned_start, planned_end, actual_start, labor_hours, labor_cost, material_cost, total_cost, status, supervisor_id, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      companyId,
      branchMain,
      buRoad,
      'WO-2026-101',
      bom1,
      null,
      mc1,
      100,
      96,
      2,
      18,
      '2026-12-01',
      '2026-12-05',
      '2026-12-01',
      64,
      30720,
      236800,
      285520,
      'completed',
      uProduction
    );
    await tx.run(
      `INSERT INTO work_orders (company_id, branch_id, business_unit_id, wo_no, bom_id, sales_order_id, machine_id, planned_qty, actual_qty, rejected_qty, wastage_qty, planned_start, planned_end, actual_start, labor_hours, labor_cost, material_cost, total_cost, status, supervisor_id, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      companyId,
      branchMain,
      buWater,
      'WO-2026-102',
      bom2,
      so1,
      mc3,
      2,
      1,
      0,
      0,
      '2026-12-03',
      '2026-12-15',
      '2026-12-03',
      42,
      32000,
      294800,
      344800,
      'in_progress',
      uProduction
    );

    const prj1 = (
      await tx.run(
        `INSERT INTO projects (company_id, branch_id, business_unit_id, project_code, name, customer_id, quotation_id, project_manager_id, start_date, target_end_date, contract_value, approved_budget, actual_expenditure, material_cost, labor_cost, completion_pct, status, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buWater,
        'PRJ-WTP-041',
        '[DEMO] 500 KLD Effluent Treatment Plant (ETP)',
        cust1,
        qt1,
        uProject,
        '2026-10-15',
        '2027-01-30',
        6800000,
        5200000,
        4120000,
        2950000,
        1170000,
        74,
        'active'
      )
    ).lastInsertRowid;
    const prj2 = (
      await tx.run(
        `INSERT INTO projects (company_id, branch_id, business_unit_id, project_code, name, customer_id, project_manager_id, start_date, target_end_date, contract_value, approved_budget, actual_expenditure, material_cost, labor_cost, completion_pct, status, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchWest,
        buRoad,
        'PRJ-HWY-042',
        '[DEMO] NH-48 Crash Barrier & Signage Package',
        cust2,
        uProject,
        '2026-11-01',
        '2026-12-28',
        3200000,
        2400000,
        2580000,
        1890000,
        690000,
        82,
        'active'
      )
    ).lastInsertRowid;

    const ms1 = (
      await tx.run(
        `INSERT INTO project_milestones (project_id, title, due_date, weight_pct, status, completed_at) VALUES (?, ?, ?, ?, ?, ?)`,
        prj1,
        'Civil Tank & Foundation Readiness',
        '2026-11-15',
        25,
        'completed',
        '2026-11-14'
      )
    ).lastInsertRowid;
    const ms2 = (
      await tx.run(
        `INSERT INTO project_milestones (project_id, title, due_date, weight_pct, status) VALUES (?, ?, ?, ?, ?)`,
        prj1,
        'Electro-Mechanical Piping & RO Skid Installation',
        '2026-12-20',
        45,
        'in_progress'
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO project_tasks (project_id, milestone_id, title, assigned_to, priority, due_date, status, logged_hours, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      prj1,
      ms2,
      'Install SS316 high-pressure header & pressure transmitters',
      uEmployee,
      'high',
      '2026-12-12',
      'in_progress',
      28,
      'Hydro-testing scheduled for Dec 13'
    );
    await tx.run(
      `INSERT INTO project_tasks (project_id, milestone_id, title, assigned_to, priority, due_date, status, logged_hours, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      prj1,
      ms1,
      'Sign-off civil sump curing checklist',
      uEmployee,
      'medium',
      '2026-11-14',
      'done',
      12,
      'Approved by client QA'
    );
    await tx.run(
      `INSERT INTO project_contractors (project_id, contractor_name, scope, contract_amount, paid_amount, status) VALUES (?, ?, ?, ?, ?, ?)`,
      prj1,
      '[DEMO] Sahyadri Civil & Piping Associates',
      'SS Piping & Valve Erection',
      650000,
      420000,
      'active'
    );
    await tx.run(
      `INSERT INTO project_expenses (project_id, company_id, expense_type, description, amount, expense_date, vendor_id, recorded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      prj2,
      companyId,
      'transport',
      'Emergency flatbed logistics for Gujarat site mobilization',
      185000,
      '2026-12-02',
      null,
      uProject
    );
    await tx.run(
      `INSERT INTO site_progress_reports (project_id, report_date, reported_by, progress_pct, summary, issues) VALUES (?, ?, ?, ?, ?, ?)`,
      prj1,
      '2026-12-06',
      uEmployee,
      74,
      'Aeration blowers mounted; VFD panel wiring 80% complete.',
      'Awaiting 2 dosing valves from Ahmedabad hub'
    );

    const bank1 = (
      await tx.run(
        `INSERT INTO bank_accounts (company_id, account_name, bank_name, account_no_masked, ifsc, account_type, current_balance, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        'Omneity Operating Current A/C',
        'HDFC Bank',
        'XXXX-XXXX-8841',
        'HDFC0000124',
        'bank',
        4850000
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO bank_accounts (company_id, account_name, bank_name, account_no_masked, ifsc, account_type, current_balance, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
      companyId,
      'Pune Plant Petty Cash',
      'Cash Imprest',
      'CASH-PUNE-01',
      '',
      'cash',
      145000
    );

    const invS1 = (
      await tx.run(
        `INSERT INTO invoices (company_id, branch_id, business_unit_id, invoice_no, invoice_type, customer_id, sales_order_id, project_id, invoice_date, due_date, subtotal, cgst_amount, sgst_amount, igst_amount, total_amount, paid_amount, status, created_by, is_demo) VALUES (?, ?, ?, ?, 'sales', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buWater,
        'INV-2026-1001',
        cust1,
        so1,
        prj1,
        '2026-12-02',
        '2026-12-17',
        1050000,
        94500,
        94500,
        0,
        1239000,
        750000,
        'partial',
        uAccounts
      )
    ).lastInsertRowid;
    const invS2 = (
      await tx.run(
        `INSERT INTO invoices (company_id, branch_id, business_unit_id, invoice_no, invoice_type, customer_id, sales_order_id, invoice_date, due_date, subtotal, cgst_amount, sgst_amount, igst_amount, total_amount, paid_amount, status, created_by, is_demo) VALUES (?, ?, ?, ?, 'sales', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buSpm,
        'INV-2026-1002',
        cust3,
        so2,
        '2026-12-04',
        '2026-12-19',
        486000,
        43740,
        43740,
        0,
        573480,
        573480,
        'paid',
        uAccounts
      )
    ).lastInsertRowid;
    await tx.run(
      `INSERT INTO invoices (company_id, branch_id, business_unit_id, invoice_no, invoice_type, customer_id, project_id, invoice_date, due_date, subtotal, cgst_amount, sgst_amount, igst_amount, total_amount, paid_amount, status, created_by, is_demo) VALUES (?, ?, ?, ?, 'sales', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      companyId,
      branchWest,
      buRoad,
      'INV-2026-1003',
      cust2,
      prj2,
      '2026-11-18',
      '2026-12-03',
      920000,
      0,
      0,
      165600,
      1085600,
      0,
      'overdue',
      uAccounts
    );
    const invP1 = (
      await tx.run(
        `INSERT INTO invoices (company_id, branch_id, business_unit_id, invoice_no, invoice_type, vendor_id, po_id, invoice_date, due_date, subtotal, cgst_amount, sgst_amount, igst_amount, total_amount, paid_amount, status, created_by, is_demo) VALUES (?, ?, ?, ?, 'purchase', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        buWater,
        'PINV-2026-401',
        vend2,
        po1,
        '2026-12-05',
        '2027-01-04',
        435000,
        0,
        0,
        78300,
        513300,
        200000,
        'partial',
        uAccounts
      )
    ).lastInsertRowid;

    await tx.run(
      `INSERT INTO payments (company_id, payment_no, direction, invoice_id, bank_account_id, party_type, party_id, amount, payment_date, payment_mode, reference_no, recorded_by, is_demo) VALUES (?, ?, 'receipt', ?, ?, 'customer', ?, ?, ?, 'RTGS', ?, ?, 1)`,
      companyId,
      'RCPT-2026-301',
      invS1,
      bank1,
      cust1,
      750000,
      '2026-12-03',
      'HDFC-RTGS-99182',
      uAccounts
    );
    await tx.run(
      `INSERT INTO payments (company_id, payment_no, direction, invoice_id, bank_account_id, party_type, party_id, amount, payment_date, payment_mode, reference_no, recorded_by, is_demo) VALUES (?, ?, 'receipt', ?, ?, 'customer', ?, ?, ?, 'NEFT', ?, ?, 1)`,
      companyId,
      'RCPT-2026-302',
      invS2,
      bank1,
      cust3,
      573480,
      '2026-12-05',
      'HDFC-NEFT-44510',
      uAccounts
    );
    await tx.run(
      `INSERT INTO payments (company_id, payment_no, direction, invoice_id, bank_account_id, party_type, party_id, amount, payment_date, payment_mode, reference_no, recorded_by, is_demo) VALUES (?, ?, 'voucher', ?, ?, 'vendor', ?, ?, ?, 'NEFT', ?, ?, 1)`,
      companyId,
      'PAY-2026-201',
      invP1,
      bank1,
      vend2,
      200000,
      '2026-12-06',
      'HDFC-NEFT-77312',
      uAccounts
    );

    await tx.run(
      `INSERT INTO expenses (company_id, branch_id, department_id, project_id, category, description, amount, gst_amount, expense_date, status, approval_status, submitted_by, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      companyId,
      branchMain,
      deptProj,
      prj1,
      'Site Travel & Logistics',
      'Crane mobilization for RO skid unloading at client ETP',
      64000,
      11520,
      '2026-12-04',
      'approved',
      'approved',
      uProject
    );
    const exp2 = (
      await tx.run(
        `INSERT INTO expenses (company_id, branch_id, department_id, project_id, category, description, amount, gst_amount, expense_date, status, approval_status, submitted_by, is_demo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        companyId,
        branchMain,
        deptProd,
        null,
        'Plant Utilities',
        'Industrial nitrogen gas cylinders & plasma consumables',
        48500,
        8730,
        '2026-12-06',
        'submitted',
        'pending',
        uProduction
      )
    ).lastInsertRowid;

    const addEmp = async (
      userId: number,
      branchId: number,
      deptId: number,
      code: string,
      name: string,
      desig: string,
      base: number,
      hra: number,
      allow: number,
      ded: number,
      email: string,
      phone: string
    ): Promise<number> => {
      const r = await tx.run(
        `INSERT INTO employees (company_id, user_id, branch_id, department_id, employee_code, full_name, designation, join_date, shift_name, base_salary, hra, allowances, deductions, status, phone, email, is_demo)
         VALUES (?, ?, ?, ?, ?, ?, ?, '2024-04-01', 'General (09:00-18:00)', ?, ?, ?, ?, 'active', ?, ?, 1)`,
        companyId,
        userId,
        branchId,
        deptId,
        code,
        name,
        desig,
        base,
        hra,
        allow,
        ded,
        phone,
        email
      );
      return r.lastInsertRowid;
    };

    const emp1 = await addEmp(uSales, branchMain, deptSales, 'OMN-010', '[DEMO] Sales Manager', 'Head of Industrial Sales', 72000, 28800, 12000, 4200, 'sales@omneity-demo.in', '+91-9000000010');
    await addEmp(uProduction, branchMain, deptProd, 'OMN-013', '[DEMO] Production Manager', 'Plant Production Lead', 68000, 27200, 10000, 3800, 'production@omneity-demo.in', '+91-9000000013');
    await addEmp(uProject, branchMain, deptProj, 'OMN-014', '[DEMO] Project Manager', 'Lead WTP/ETP Project Engineer', 74000, 29600, 14000, 4400, 'projects@omneity-demo.in', '+91-9000000014');
    const emp4 = await addEmp(uEmployee, branchMain, deptProj, 'OMN-101', '[DEMO] Site Engineer', 'Commissioning & Site Engineer', 42000, 16800, 6500, 2400, 'employee@omneity-demo.in', '+91-9000000101');
    const emp5 = await addEmp(uService, branchWest, deptSvc, 'OMN-017', '[DEMO] Service Manager', 'Regional After-Sales Manager', 58000, 23200, 9000, 3200, 'service@omneity-demo.in', '+91-9000000017');

    for (const [eid, st] of [
      [emp1, 'present'],
      [emp4, 'wfh'],
      [emp5, 'present'],
    ] as const) {
      await tx.run(
        `INSERT INTO attendance (company_id, employee_id, attendance_date, check_in, check_out, status, shift_name) VALUES (?, ?, '2026-12-07', '09:05', '18:10', ?, 'General (09:00-18:00)')`,
        companyId,
        eid,
        st
      );
    }

    const lv1 = (
      await tx.run(
        `INSERT INTO leave_requests (company_id, employee_id, leave_type, start_date, end_date, days, reason, status, approval_status) VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', 'pending')`,
        companyId,
        emp4,
        'Privilege Leave',
        '2026-12-18',
        '2026-12-19',
        2,
        'Family function in Nashik'
      )
    ).lastInsertRowid;

    await tx.run(
      `INSERT INTO payroll_runs (company_id, employee_id, pay_month, working_days, present_days, gross_salary, deductions, net_salary, status, processed_by) VALUES (?, ?, '2026-11', 26, 26, 112800, 4200, 108600, 'processed', ?)`,
      companyId,
      emp1,
      uHr
    );
    await tx.run(
      `INSERT INTO payroll_runs (company_id, employee_id, pay_month, working_days, present_days, gross_salary, deductions, net_salary, status, processed_by) VALUES (?, ?, '2026-11', 26, 25, 65300, 2400, 62900, 'processed', ?)`,
      companyId,
      emp4,
      uHr
    );

    await tx.run(
      `INSERT INTO quality_inspections (company_id, branch_id, inspection_no, stage, reference_type, reference_id, item_id, inspector_id, inspection_date, sample_size, passed_qty, failed_qty, checklist_json, result, ncr_raised, capa_action, approved_by, status, is_demo) VALUES (?, ?, ?, 'incoming', 'grn', 'GRN-2026-019', ?, ?, '2026-12-05', 10, 10, 0, ?, 'pass', 0, '', ?, 'approved', 1)`,
      companyId,
      branchMain,
      'QC-2026-071',
      itMembrane,
      uDeptHead,
      JSON.stringify([{ check: 'Serial & vacuum seal intact', ok: true }, { check: 'Permeate test certificate attached', ok: true }]),
      uProduction
    );
    await tx.run(
      `INSERT INTO quality_inspections (company_id, branch_id, inspection_no, stage, reference_type, reference_id, item_id, inspector_id, inspection_date, sample_size, passed_qty, failed_qty, checklist_json, result, ncr_raised, capa_action, status, is_demo) VALUES (?, ?, ?, 'in_process', 'work_order', 'WO-2026-101', ?, ?, '2026-12-04', 20, 18, 2, ?, 'conditional', 1, 'Recalibrate roll forming guide #4 before next batch', 'open', 1)`,
      companyId,
      branchMain,
      'QC-2026-072',
      itBarrier,
      uDeptHead,
      JSON.stringify([{ check: 'Galvanizing micron thickness > 85um', ok: true }, { check: 'Slot punch tolerance +/- 0.5mm', ok: false }])
    );

    await tx.run(
      `INSERT INTO service_tickets (company_id, branch_id, business_unit_id, ticket_no, customer_id, project_id, ticket_type, subject, description, priority, warranty_status, assigned_engineer_id, visit_date, visit_report, spare_parts_used, feedback_rating, status, resolution_notes, is_demo) VALUES (?, ?, ?, ?, ?, ?, 'complaint', ?, ?, 'high', 'in_warranty', ?, '2026-12-08', ?, ?, null, 'assigned', ?, 1)`,
      companyId,
      branchMain,
      buService,
      'SRV-2026-051',
      cust1,
      prj1,
      'High differential pressure alarm on RO Stage 1',
      'Client reported 2.4 bar pressure drop across cartridge housing.',
      uService,
      'Initial remote diagnostics done; site visit scheduled',
      'SP-4001 Seal Kit',
      'Inspect pre-filter cartridges and replace O-ring seal'
    );
    await tx.run(
      `INSERT INTO service_tickets (company_id, branch_id, business_unit_id, ticket_no, customer_id, ticket_type, subject, description, priority, warranty_status, assigned_engineer_id, visit_date, visit_report, feedback_rating, status, resolution_notes, is_demo) VALUES (?, ?, ?, ?, ?, 'installation', ?, ?, 'medium', 'in_warranty', ?, '2026-12-04', ?, 5, 'resolved', ?, 1)`,
      companyId,
      branchMain,
      buService,
      'SRV-2026-052',
      cust3,
      'Roller Conveyor Line Commissioning & Operator Training',
      '3x 6m modular conveyor installation at Aurangabad bay.',
      uEmployee,
      'Commissioned and ran 4-hour load test at 800 kg/hr.',
      'Handed over SOP & maintenance checklist'
    );

    const addApproval = async (module: string, entityType: string, entityId: number, ref: string, title: string, amount: number, reqId: number) => {
      await tx.run(
        `INSERT INTO approvals (company_id, module, entity_type, entity_id, entity_ref, title, amount, requester_id, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
        companyId,
        module,
        entityType,
        entityId,
        ref,
        title,
        amount,
        reqId
      );
    };

    await addApproval('purchase', 'purchase_order', po2, 'PO-2026-032', 'Purchase Order to Deccan Steel & Alloys (4000 KG Coils)', 349280, uPurchase);
    await addApproval('crm', 'quotation', qt2, 'QT-2026-015', 'Quotation to Western Highway Contractors (8% Discount)', 991200, uSales);
    await addApproval('finance', 'expense', exp2, 'EXP-2026-002', 'Plant Utilities & Plasma Consumables Claim', 57230, uProduction);
    await addApproval('hr', 'leave_request', lv1, 'LV-2026-001', 'Privilege Leave Request (2 Days) - Site Engineer', 0, uEmployee);

    await tx.run(
      `INSERT INTO notifications (company_id, user_id, channel, title, message, link_module) VALUES (?, ?, 'in_app', ?, ?, ?)`,
      companyId,
      uDirector,
      '4 Approvals Awaiting Review',
      'PO-2026-032, QT-2026-015, Expense Claim and Leave Request are pending approval.',
      'approvals'
    );
    await tx.run(
      `INSERT INTO notifications (company_id, user_id, channel, title, message, link_module) VALUES (?, ?, 'in_app', ?, ?, ?)`,
      companyId,
      uDirector,
      'Project Budget Alert: PRJ-HWY-042',
      'Actual expenditure (₹25.80L) exceeds approved budget (₹24.00L) by 7.5%.',
      'projects'
    );
    await tx.run(
      `INSERT INTO notifications (company_id, user_id, channel, title, message, link_module) VALUES (?, ?, 'in_app', ?, ?, ?)`,
      companyId,
      uInventory,
      'Low Stock Alert (3 SKUs)',
      'RO Membrane 8040, Reflective Glass Beads, and Pump Seal Kit are below reorder level.',
      'inventory'
    );

    await tx.run(
      `INSERT INTO audit_logs (company_id, user_id, user_email, role_code, module, action, entity_type, entity_id, details_json)
       VALUES (?, ?, ?, ?, 'settings', 'DEMO_SEED_INITIALIZED', 'company', ?, ?)`,
      companyId,
      uAdmin,
      'admin@omneity-demo.in',
      'super_admin',
      String(companyId),
      JSON.stringify({ note: 'Demonstration workspace initialized with clearly labeled [DEMO] records' })
    );
  });
}

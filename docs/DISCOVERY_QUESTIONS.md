# Missing Business Requirements & Management Discovery Questionnaire
**Prepared by AI7 – Control Intelligence for Omneity Group**

Before production cutover and live data migration, the following operational, financial, and compliance requirements must be confirmed with Omneity Group's management and department heads:

---

## 1. Corporate Structure & Business Units
1. Please confirm the exact legal entities (GSTINs, PANs, registered addresses) under Omneity Group — do all 5 business units operate under one GSTIN or separate legal companies?
2. Confirm the exact branch/plant locations (manufacturing plants, regional warehouses, project site offices) and whether inter-branch stock transfers require GST e-Way Bill / Delivery Challan generation.
3. Confirm whether additional business units (beyond Road Safety, WTP/STP/ETP/RO, Engineering & Machinery, SPM/Hydraulics/Conveyors, and After-Sales Services) are planned for the next 12–24 months.

## 2. Finance, GST & Accounting Integration
4. Which existing accounting software (e.g., TallyPrime, Zoho Books, Busy, SAP) is currently in use, and do you require bi-directional sync or Tally XML/Excel export?
5. Please confirm your GST invoice series conventions, HSN/SAC master codes, TDS deduction rules (194C/194J/194Q), and reverse-charge (RCM) requirements.
6. Confirm bank integration scope (manual bank statement reconciliation vs. HDFC/ICICI corporate APIs).

## 3. Approval Thresholds & Workflow Matrix
7. Define monetary approval slabs for Purchase Requisitions, Purchase Orders, Quotations (discount %), and Expense Claims (e.g., up to ₹50,000 → Dept Head; ₹50,001–₹5,00,000 → GM; > ₹5,00,000 → Director).
8. Confirm WhatsApp Business API provider (e.g., Gupshup, Interakt, Twilio) and corporate SMTP/Microsoft 365 credentials for automated email and WhatsApp notifications.

## 4. Production, Inventory & Quality
9. For Road Safety and Engineering manufacturing, confirm standard BOM wastage tolerances, scrap valuation rules, and whether serial/batch tracking is mandatory for finished RO skids, hydraulic packs, and W-beam batches.
10. Do you require physical barcode/QR label printer integration (Zebra/TSC thermal printers) at Goods Receipt (GRN) and Finished Goods dispatch?
11. Confirm QC inspection sampling plans (AQL levels) and mandatory hold rules before GRN stock becomes issuable to production.

## 5. Engineering & Water Treatment Projects
12. How are project revenues recognized — milestone billing (advance, dispatch, erection, commissioning) or percentage-of-completion?
13. Confirm contractor retention money percentages (e.g., 5%–10% held until Defect Liability Period) and site imprest cash workflows.

## 6. HR, Attendance & Statutory Payroll
14. Do factory plants use biometric/RFID attendance machines (e.g., eSSL/ZKTeco) that need API/CSV sync into the ERP?
15. Confirm statutory payroll rules applicable to your workforce: PF, ESIC, Professional Tax (state-specific), LWF, Gratuity, and overtime calculation formulas.

## 7. Data Migration & Go-Live Readiness
16. Provide clean master templates (Customers, Vendors, Item SKUs, Opening Stock Balances, Open Projects, Employee Master) and confirm historical cut-off date for opening balances.

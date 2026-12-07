import React, { useCallback, useEffect, useState } from 'react';
import { Plus, ArrowLeftRight, QrCode, AlertTriangle } from 'lucide-react';
import { api, can, formatInr } from '../lib/api';
import type { AuthUser } from '../types/erp';
import { Modal, SectionCard, StatusBadge } from '../components/UiKit';

export const InventoryPage: React.FC<{ user: AuthUser }> = ({ user }) => {
  const [tab, setTab] = useState<'items' | 'stock' | 'movements' | 'warehouses'>('items');
  const [items, setItems] = useState<any[]>([]);
  const [stock, setStock] = useState<any[]>([]);
  const [movements, setMovements] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [typeFilter, setTypeFilter] = useState('');
  const [msg, setMsg] = useState('');

  const [showItemModal, setShowItemModal] = useState(false);
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [showWhModal, setShowWhModal] = useState(false);
  const [qrItem, setQrItem] = useState<any | null>(null);

  const [itemForm, setItemForm] = useState({ sku: '', name: '', category: '', item_type: 'raw_material', unit: 'PCS', hsn_code: '', reorder_level: 10, min_stock: 5, standard_cost: 0, selling_price: 0 });
  const [moveForm, setMoveForm] = useState({ item_id: '', warehouse_id: '', to_warehouse_id: '', movement_type: 'transfer', qty: 1, batch_no: '', notes: '' });
  const [whForm, setWhForm] = useState({ code: '', name: '', location: '' });

  const loadAll = useCallback(async () => {
    const [it, st, mv, wh] = await Promise.all([
      api<{ items: any[] }>(`/inventory/items?item_type=${encodeURIComponent(typeFilter)}`),
      api<{ stock: any[] }>('/inventory/stock'),
      api<{ movements: any[] }>('/inventory/movements'),
      api<{ warehouses: any[] }>('/inventory/warehouses'),
    ]);
    setItems(it.items);
    setStock(st.stock);
    setMovements(mv.movements);
    setWarehouses(wh.warehouses);
  }, [typeFilter]);

  useEffect(() => {
    loadAll().catch(() => {});
  }, [loadAll]);

  const notify = (t: string) => {
    setMsg(t);
    setTimeout(() => setMsg(''), 4000);
  };

  const createItem = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/inventory/items', { method: 'POST', body: JSON.stringify(itemForm) });
    setShowItemModal(false);
    notify('Item SKU created with barcode & QR payload.');
    loadAll();
  };

  const createWarehouse = async (e: React.FormEvent) => {
    e.preventDefault();
    await api('/inventory/warehouses', { method: 'POST', body: JSON.stringify(whForm) });
    setShowWhModal(false);
    setWhForm({ code: '', name: '', location: '' });
    notify('Warehouse registered.');
    loadAll();
  };

  const postMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api('/inventory/movements', {
        method: 'POST',
        body: JSON.stringify({
          item_id: Number(moveForm.item_id),
          warehouse_id: Number(moveForm.warehouse_id),
          to_warehouse_id: moveForm.to_warehouse_id ? Number(moveForm.to_warehouse_id) : null,
          movement_type: moveForm.movement_type,
          qty: Number(moveForm.qty),
          batch_no: moveForm.batch_no,
          notes: moveForm.notes,
        }),
      });
      setShowMoveModal(false);
      notify(`Stock ${moveForm.movement_type} recorded successfully.`);
      loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Stock movement failed');
    }
  };

  return (
    <div className="space-y-5">
      {msg && <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-2.5 text-xs font-medium text-sky-900">{msg}</div>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5 rounded-xl bg-slate-200/70 p-1">
          {(['items', 'stock', 'movements', 'warehouses'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                tab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t === 'items' ? 'Item Master & Alerts' : t === 'stock' ? 'Warehouse Balances' : t}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap gap-2">
          {can(user, 'inventory', 'create') && (
            <>
              <button onClick={() => setShowWhModal(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Plus className="h-3.5 w-3.5" /> Add Warehouse
              </button>
              <button onClick={() => setShowItemModal(true)} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                <Plus className="h-3.5 w-3.5" /> Add SKU
              </button>
            </>
          )}
          {can(user, 'inventory', 'edit') && (
            <button onClick={() => setShowMoveModal(true)} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
              <ArrowLeftRight className="h-3.5 w-3.5" /> Transfer / Issue / Adjust
            </button>
          )}
        </div>
      </div>

      {tab === 'items' && (
        <SectionCard
          title="Inventory Catalogue (Raw Material, WIP, Finished Goods, Spares)"
          actions={
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs bg-white">
              <option value="">All Item Types</option>
              <option value="raw_material">Raw Material</option>
              <option value="finished_goods">Finished Goods</option>
              <option value="wip">Work-in-Progress</option>
              <option value="spare_parts">Spare Parts</option>
            </select>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">SKU</th>
                  <th className="py-2.5 pr-3">Item Name</th>
                  <th className="py-2.5 pr-3">Type</th>
                  <th className="py-2.5 pr-3 text-right">On Hand</th>
                  <th className="py-2.5 pr-3 text-right">Reorder Level</th>
                  <th className="py-2.5 pr-3 text-right">Stock Value</th>
                  <th className="py-2.5">Barcode / QR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((it) => {
                  const low = it.total_qty <= it.reorder_level;
                  return (
                    <tr key={it.id} className={low ? 'bg-rose-50/40' : ''}>
                      <td className="py-2.5 pr-3 font-semibold">{it.sku}</td>
                      <td className="py-2.5 pr-3 font-medium text-slate-900">
                        {it.name}
                        {low && (
                          <span className="ml-2 inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                            <AlertTriangle className="h-3 w-3" /> LOW STOCK
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3"><StatusBadge status={it.item_type} /></td>
                      <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{it.total_qty} {it.unit}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-slate-500">{it.reorder_level} {it.unit}</td>
                      <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{formatInr(it.total_value)}</td>
                      <td className="py-2.5">
                        <button onClick={() => setQrItem(it)} className="inline-flex items-center gap-1 rounded bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-200">
                          <QrCode className="h-3 w-3" /> {it.barcode}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'stock' && (
        <SectionCard title="Warehouse-Wise Batch & Serial Stock">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Warehouse</th>
                  <th className="py-2.5 pr-3">SKU</th>
                  <th className="py-2.5 pr-3">Item</th>
                  <th className="py-2.5 pr-3">Batch / Serial</th>
                  <th className="py-2.5 pr-3 text-right">Qty On Hand</th>
                  <th className="py-2.5 text-right">Valuation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stock.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 pr-3 font-medium">{s.warehouse_name}</td>
                    <td className="py-2.5 pr-3 font-semibold">{s.sku}</td>
                    <td className="py-2.5 pr-3">{s.item_name}</td>
                    <td className="py-2.5 pr-3 font-mono text-[11px]">{s.batch_no || s.serial_no || '-'}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{s.qty_on_hand} {s.unit}</td>
                    <td className="py-2.5 text-right tabular-nums">{formatInr(s.qty_on_hand * s.unit_cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'movements' && (
        <SectionCard title="Stock Movement Audit History">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2.5 pr-3">Timestamp</th>
                  <th className="py-2.5 pr-3">Type</th>
                  <th className="py-2.5 pr-3">SKU / Item</th>
                  <th className="py-2.5 pr-3">Warehouse</th>
                  <th className="py-2.5 pr-3 text-right">Qty</th>
                  <th className="py-2.5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {movements.map((m) => (
                  <tr key={m.id}>
                    <td className="py-2.5 pr-3 text-slate-500 tabular-nums">{m.created_at}</td>
                    <td className="py-2.5 pr-3"><StatusBadge status={m.movement_type} /></td>
                    <td className="py-2.5 pr-3 font-medium">{m.sku} — {m.item_name}</td>
                    <td className="py-2.5 pr-3">{m.warehouse_name}{m.to_warehouse_name ? ` → ${m.to_warehouse_name}` : ''}</td>
                    <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">{m.qty} {m.unit}</td>
                    <td className="py-2.5 text-slate-600">{m.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </SectionCard>
      )}

      {tab === 'warehouses' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {warehouses.map((w) => (
            <div key={w.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
              <div className="text-xs font-bold text-sky-700">{w.code}</div>
              <div className="mt-1 text-sm font-semibold text-slate-900">{w.name}</div>
              <div className="text-xs text-slate-500">{w.location} • {w.branch_name}</div>
              <div className="mt-3 pt-3 border-t border-slate-100 flex justify-between text-xs">
                <span className="text-slate-500">Total Stock Value</span>
                <span className="font-bold text-slate-900 tabular-nums">{formatInr(w.stock_value)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      <Modal open={showItemModal} onClose={() => setShowItemModal(false)} title="Create Inventory SKU">
        <form onSubmit={createItem} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="SKU Code (e.g. RM-1099)" value={itemForm.sku} onChange={(e) => setItemForm({ ...itemForm, sku: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <select value={itemForm.item_type} onChange={(e) => setItemForm({ ...itemForm, item_type: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="raw_material">Raw Material</option>
              <option value="finished_goods">Finished Goods</option>
              <option value="wip">Work-in-Progress</option>
              <option value="spare_parts">Spare Parts</option>
            </select>
          </div>
          <input required placeholder="Item Name" value={itemForm.name} onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <div className="grid grid-cols-3 gap-3">
            <input placeholder="Unit (PCS/KG/SET)" value={itemForm.unit} onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" placeholder="Reorder Level" value={itemForm.reorder_level} onChange={(e) => setItemForm({ ...itemForm, reorder_level: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input type="number" placeholder="Standard Cost" value={itemForm.standard_cost} onChange={(e) => setItemForm({ ...itemForm, standard_cost: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Create Item</button>
        </form>
      </Modal>

      <Modal open={showMoveModal} onClose={() => setShowMoveModal(false)} title="Stock Transfer / Issue / Reconciliation">
        <form onSubmit={postMovement} className="space-y-3 text-xs">
          <select value={moveForm.movement_type} onChange={(e) => setMoveForm({ ...moveForm, movement_type: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="transfer">Warehouse Transfer</option>
            <option value="issue">Material Issue</option>
            <option value="return">Material Return</option>
            <option value="receipt">Direct Stock Receipt</option>
            <option value="adjustment">Physical Reconciliation Adjustment (+)</option>
          </select>
          <select required value={moveForm.item_id} onChange={(e) => setMoveForm({ ...moveForm, item_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Select Item</option>
            {items.map((it) => <option key={it.id} value={it.id}>{it.sku} — {it.name} ({it.total_qty} {it.unit})</option>)}
          </select>
          <select required value={moveForm.warehouse_id} onChange={(e) => setMoveForm({ ...moveForm, warehouse_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
            <option value="">Source / Target Warehouse</option>
            {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </select>
          {moveForm.movement_type === 'transfer' && (
            <select required value={moveForm.to_warehouse_id} onChange={(e) => setMoveForm({ ...moveForm, to_warehouse_id: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2 bg-white">
              <option value="">Destination Warehouse</option>
              {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
            </select>
          )}
          <div className="grid grid-cols-2 gap-3">
            <input type="number" min={1} required placeholder="Quantity" value={moveForm.qty} onChange={(e) => setMoveForm({ ...moveForm, qty: Number(e.target.value) })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input placeholder="Batch No (optional)" value={moveForm.batch_no} onChange={(e) => setMoveForm({ ...moveForm, batch_no: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <input placeholder="Reason / Reference Notes" value={moveForm.notes} onChange={(e) => setMoveForm({ ...moveForm, notes: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Post Stock Movement</button>
        </form>
      </Modal>

      <Modal open={Boolean(qrItem)} onClose={() => setQrItem(null)} title="Barcode & QR Tag">
        {qrItem && (
          <div className="space-y-3 text-center">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm font-bold text-slate-900">{qrItem.name}</p>
              <p className="text-xs text-slate-500 mt-1">SKU: {qrItem.sku} | HSN: {qrItem.hsn_code || 'N/A'}</p>
              <div className="my-4 font-mono text-lg tracking-widest bg-white border border-slate-200 py-2 rounded">
                ||| || ||| {qrItem.barcode} || |||
              </div>
              <pre className="text-left text-[11px] bg-slate-900 text-emerald-300 p-3 rounded-lg overflow-x-auto">
                {qrItem.qr_payload}
              </pre>
            </div>
          </div>
        )}
      </Modal>

      <Modal open={showWhModal} onClose={() => setShowWhModal(false)} title="Register Warehouse">
        <form onSubmit={createWarehouse} className="space-y-3 text-xs">
          <div className="grid grid-cols-2 gap-3">
            <input required placeholder="Code (e.g. WH-BLR-02)" value={whForm.code} onChange={(e) => setWhForm({ ...whForm, code: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
            <input required placeholder="Warehouse Name" value={whForm.name} onChange={(e) => setWhForm({ ...whForm, name: e.target.value })} className="rounded-lg border border-slate-300 px-3 py-2" />
          </div>
          <input placeholder="Location / City" value={whForm.location} onChange={(e) => setWhForm({ ...whForm, location: e.target.value })} className="w-full rounded-lg border border-slate-300 px-3 py-2" />
          <button type="submit" className="w-full rounded-lg bg-slate-900 py-2 font-semibold text-white">Save Warehouse</button>
        </form>
      </Modal>
    </div>
  );
};

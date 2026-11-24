import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, useAsync } from '../api.js';
import { PRINT_LABELS, fdate, money, qty, today } from '../format.js';
import DataTable, { sortHandlers } from '../components/DataTable.jsx';
import { Badge, ConfirmDialog, ErrorBox, Field, Modal, PageHeader, Panel, useForm, useSubmit, useToast } from '../components/ui.jsx';
import { useAuth } from '../auth.jsx';

export default function Orders() {
  const nav = useNavigate();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [del, setDel] = useState(null);
  const [q, setQ] = useState({ page: 1, sort: 'orderDate', order: 'desc', q: '', status: '', printType: '' });
  const [creating, setCreating] = useState(false);
  const { data, loading, error, reload } = useAsync(() => api('/orders', { params: { ...q, limit: 25 } }), [JSON.stringify(q)]);
  const h = sortHandlers(q, setQ);
  const set = (k) => (e) => setQ((s) => ({ ...s, page: 1, [k]: e.target.value }));

  const columns = [
    { key: 'orderNumber', label: 'Order #', sortable: true, render: (r) => <strong>{r.orderNumber}</strong> },
    { key: 'orderDate', label: 'Date', sortable: true, render: (r) => fdate(r.orderDate) },
    { key: 'quantity', label: 'Bottles', sortable: true, align: 'right', render: (r) => qty(r.quantity) },
    { key: 'sellingPrice', label: 'Price / bottle', sortable: true, align: 'right', render: (r) => money(r.sellingPrice) },
    { key: 'revenue', label: 'Sales', sortable: true, align: 'right', render: (r) => money(r.revenue) },
    { key: 'printType', label: 'Print', render: (r) => PRINT_LABELS[r.printType] },
    { key: 'printingCost', label: 'Printing cost', sortable: true, align: 'right', render: (r) => money(r.printingCost) },
    { key: 'status', label: 'Status', sortable: true, render: (r) => <Badge>{r.status}</Badge> },
    { key: 'profit', label: 'Gross profit', align: 'right', render: (r) => (r.profit ? money(r.profit.grossProfit) : '—') },
    ...(isAdmin ? [{ key: 'del', label: '', align: 'right', render: (r) => <button className="btn btn-sm btn-danger" onClick={(e) => { e.stopPropagation(); setDel(r); }}>Delete</button> }] : []),
  ];

  return (
    <>
      <PageHeader title="Production orders" subtitle="Orders are entered manually after a quotation is confirmed">
        <button className="btn btn-primary" onClick={() => setCreating(true)}>+ New order</button>
      </PageHeader>
      <Panel>
        <div className="filters">
          <input placeholder="Search order number, notes…" value={q.q} onChange={set('q')} />
          <select value={q.status} onChange={set('status')}>
            <option value="">All statuses</option>
            {['Confirmed', 'Reserved', 'Production', 'Completed', 'Delivered'].map((s) => <option key={s}>{s}</option>)}
          </select>
          <select value={q.printType} onChange={set('printType')}>
            <option value="">All print types</option>
            {Object.entries(PRINT_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <ErrorBox error={error} onRetry={reload} />
        <DataTable columns={columns} rows={data?.data} loading={loading} meta={data?.meta} {...h}
          onRowClick={(r) => nav(`/orders/${r._id}`)} empty="No orders yet." />
      </Panel>
      {del && (
        <ConfirmDialog
          title={`Delete ${del.orderNumber}?`}
          onClose={() => setDel(null)}
          onConfirm={async () => {
            await api(`/orders/${del._id}`, { method: 'DELETE' });
            toast.success(`${del.orderNumber} deleted`);
            setDel(null);
            reload();
          }}
        >
          This removes the order from every list and total{del.status === 'Reserved' || del.status === 'Production' ? ', and returns its reserved bottles to available stock' : ''}. Completed and delivered orders, and orders with damage records, cannot be deleted.
        </ConfirmDialog>
      )}
      {creating && <NewOrder onClose={() => setCreating(false)} onDone={(o) => nav(`/orders/${o._id}`)} />}
    </>
  );
}

function NewOrder({ onClose, onDone }) {
  const toast = useToast();
  const settings = useAsync(() => api('/settings').then((r) => r.data), []);
  const types = useAsync(() => api('/bottle-types').then((r) => r.data), []);
  const [v, bind] = useForm({ orderDate: today(), quantity: '', sellingPrice: '', printType: 'single', bottleType: '', notes: '', reserveNow: true });
  const [busy, run] = useSubmit();

  const rate = settings.data?.printingRates?.[v.printType] ?? 0;
  const q = Number(v.quantity) || 0;
  const printing = q * rate;
  const sales = q * (Number(v.sellingPrice) || 0);

  const submit = async (e) => {
    e.preventDefault();
    const res = await run(() => api('/orders', { method: 'POST', body: v }), 'Order created');
    if (res?.data) {
      if (res.warning) toast.warn(res.warning);
      onDone(res.data);
    }
  };

  return (
    <Modal title="New production order" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Order date"><input type="date" required {...bind('orderDate')} /></Field>
          <Field label="Bottle quantity" hint="Cannot be changed after confirmation"><input type="number" min="1" step="1" required {...bind('quantity')} /></Field>
          <Field label="Selling price per bottle (Rs.)"><input type="number" min="0" step="0.01" required {...bind('sellingPrice')} /></Field>
          <Field label="Print type">
            <select {...bind('printType')}>
              {Object.entries(PRINT_LABELS).map(([k, l]) => (
                <option key={k} value={k}>{l}{settings.data ? ` — ${money(settings.data.printingRates[k])}` : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="Bottle type (optional)" hint="Only draw stock from this type; leave blank for any" span={2}>
            <select {...bind('bottleType')}>
              <option value="">Any bottle type</option>
              {types.data?.map((t) => <option key={t._id} value={t._id}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="Notes" span={2}><textarea {...bind('notes')} /></Field>
          <label className="check span-2">
            <input type="checkbox" checked={v.reserveNow} onChange={bind('reserveNow').onChange} />
            Reserve stock immediately (FIFO) after confirming
          </label>
        </div>
        <div className="preview">
          <dl className="kv">
            <dt>Sales</dt><dd>{money(sales)}</dd>
            <dt>Printing cost ({qty(q)} × {money(rate)}, locked on the order)</dt><dd>{money(printing)}</dd>
          </dl>
        </div>
        <div className="form-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Confirm order'}</button>
        </div>
      </form>
    </Modal>
  );
}

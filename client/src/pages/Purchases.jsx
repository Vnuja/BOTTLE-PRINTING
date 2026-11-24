import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, useAsync } from '../api.js';
import { EXPENSE_LABELS, fdate, money, qty, today } from '../format.js';
import DataTable, { sortHandlers } from '../components/DataTable.jsx';
import { Badge, ConfirmDialog, ErrorBox, Field, Modal, PageHeader, Panel, useForm, useSubmit, useToast } from '../components/ui.jsx';
import { useAuth } from '../auth.jsx';

export default function Purchases() {
  const nav = useNavigate();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [del, setDel] = useState(null);
  const [params] = useSearchParams();
  const [q, setQ] = useState({ page: 1, sort: 'purchaseDate', order: 'desc', q: params.get('q') || '', status: '', paymentStatus: '', supplier: '' });
  const [creating, setCreating] = useState(false);
  const suppliers = useAsync(() => api('/suppliers').then((r) => r.data), []);
  const { data, loading, error, reload } = useAsync(() => api('/purchases', { params: { ...q, limit: 25 } }), [JSON.stringify(q)]);
  const h = sortHandlers(q, setQ);
  const set = (k) => (e) => setQ((s) => ({ ...s, page: 1, [k]: e.target.value }));

  const columns = [
    { key: 'purchaseNumber', label: 'Purchase #', sortable: true, render: (r) => <strong>{r.purchaseNumber}</strong> },
    { key: 'purchaseDate', label: 'Date', sortable: true, render: (r) => fdate(r.purchaseDate) },
    { key: 'supplier', label: 'Supplier', render: (r) => r.supplier?.name },
    { key: 'bottleType', label: 'Bottle type', render: (r) => r.bottleType?.name },
    { key: 'orderedQty', label: 'Qty', sortable: true, align: 'right', render: (r) => qty(r.orderedQty) },
    { key: 'totalPayable', label: 'Total payable', sortable: true, align: 'right', render: (r) => money(r.totalPayable) },
    { key: 'balance', label: 'Balance', align: 'right', render: (r) => money(r.balance) },
    { key: 'paymentStatus', label: 'Payment', sortable: true, render: (r) => <Badge>{r.paymentStatus}</Badge> },
    { key: 'status', label: 'Receiving', sortable: true, render: (r) => <Badge>{r.status}</Badge> },
    {
      key: 'expectedDeliveryDate', label: 'Expected', sortable: true,
      render: (r) => (<>{fdate(r.expectedDeliveryDate)} {r.overdue && <Badge tone="danger">Overdue</Badge>}</>),
    },
    ...(isAdmin ? [{ key: 'del', label: '', align: 'right', render: (r) => <button className="btn btn-sm btn-danger" onClick={(e) => { e.stopPropagation(); setDel(r); }}>Delete</button> }] : []),
  ];

  return (
    <>
      <PageHeader title="Purchases" subtitle="Bottle purchase orders, supplier payments and receiving">
        <button className="btn btn-primary" onClick={() => setCreating(true)}>+ New purchase</button>
      </PageHeader>
      <Panel>
        <div className="filters">
          <input placeholder="Search PO number, supplier, notes…" value={q.q} onChange={set('q')} />
          <select value={q.supplier} onChange={set('supplier')}>
            <option value="">All suppliers</option>
            {suppliers.data?.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
          </select>
          <select value={q.status} onChange={set('status')}>
            <option value="">All receiving statuses</option>
            {['Waiting', 'Partial', 'Completed'].map((s) => <option key={s}>{s}</option>)}
          </select>
          <select value={q.paymentStatus} onChange={set('paymentStatus')}>
            <option value="">All payment statuses</option>
            {['Unpaid', 'Partially Paid', 'Paid'].map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        <ErrorBox error={error} onRetry={reload} />
        <DataTable columns={columns} rows={data?.data} loading={loading} meta={data?.meta} {...h}
          onRowClick={(r) => nav(`/purchases/${r._id}`)} empty="No purchases yet. Create your first purchase order." />
      </Panel>
      {del && (
        <ConfirmDialog
          title={`Delete ${del.purchaseNumber}?`}
          onClose={() => setDel(null)}
          onConfirm={async () => {
            await api(`/purchases/${del._id}`, { method: 'DELETE' });
            toast.success(`${del.purchaseNumber} deleted`);
            setDel(null);
            reload();
          }}
        >
          This removes the purchase order and its empty batch from every list and total. It is only allowed when nothing has been paid, received or used.
        </ConfirmDialog>
      )}
      {creating && <NewPurchase onClose={() => setCreating(false)} onDone={(p) => nav(`/purchases/${p._id}`)} />}
    </>
  );
}

function NewPurchase({ onClose, onDone }) {
  const suppliers = useAsync(() => api('/suppliers').then((r) => r.data), []);
  const types = useAsync(() => api('/bottle-types').then((r) => r.data), []);
  const [v, bind] = useForm({ purchaseDate: today(), supplier: '', bottleType: '', orderedQty: '', unitPrice: '', expectedDeliveryDate: '', notes: '' });
  const [expenses, setExpenses] = useState([]);
  const [busy, run] = useSubmit();

  const preview = useMemo(() => {
    const bottle = (Number(v.orderedQty) || 0) * (Number(v.unitPrice) || 0);
    const extra = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const finalCost = bottle + extra;
    return { bottle, extra, finalCost, unit: Number(v.orderedQty) > 0 ? finalCost / Number(v.orderedQty) : 0 };
  }, [v.orderedQty, v.unitPrice, expenses]);

  const upd = (i, k, val) => setExpenses((x) => x.map((e, j) => (j === i ? { ...e, [k]: val } : e)));

  const submit = async (e) => {
    e.preventDefault();
    const body = { ...v, expenses: expenses.filter((x) => Number(x.amount) > 0) };
    const res = await run(() => api('/purchases', { method: 'POST', body }), 'Purchase created');
    if (res?.data) onDone(res.data);
  };

  return (
    <Modal title="New purchase order" onClose={onClose} wide>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Purchase date"><input type="date" required {...bind('purchaseDate')} /></Field>
          <Field label="Expected delivery date"><input type="date" {...bind('expectedDeliveryDate')} /></Field>
          <Field label="Supplier" hint={suppliers.data?.length === 0 ? 'Add suppliers under Suppliers & Types first' : undefined}>
            <select required {...bind('supplier')}>
              <option value="">Select supplier…</option>
              {suppliers.data?.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Bottle type" hint={types.data?.length === 0 ? 'Add bottle types under Suppliers & Types first' : undefined}>
            <select required {...bind('bottleType')}>
              <option value="">Select type…</option>
              {types.data?.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Ordered quantity"><input type="number" min="1" step="1" required {...bind('orderedQty')} /></Field>
          <Field label="Unit purchase price (Rs.)"><input type="number" min="0" step="0.01" required {...bind('unitPrice')} /></Field>
          <Field label="Notes" span={2}><textarea {...bind('notes')} /></Field>
        </div>

        <h2 style={{ margin: '18px 0 8px' }}>Additional expenses</h2>
        {expenses.map((x, i) => (
          <div className="expense-row" key={i}>
            <select value={x.type} onChange={(e) => upd(i, 'type', e.target.value)}>
              {Object.entries(EXPENSE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <input type="number" min="0" step="0.01" placeholder="Amount" value={x.amount} onChange={(e) => upd(i, 'amount', e.target.value)} />
            <input placeholder="Notes" value={x.notes} onChange={(e) => upd(i, 'notes', e.target.value)} />
            <button type="button" className="icon-btn" onClick={() => setExpenses((l) => l.filter((_, j) => j !== i))} aria-label="Remove expense">✕</button>
          </div>
        ))}
        <button type="button" className="btn btn-sm" onClick={() => setExpenses((l) => [...l, { type: 'delivery', amount: '', notes: '' }])}>+ Add expense</button>

        <div className="preview">
          <dl className="kv">
            <dt>Bottle cost</dt><dd>{money(preview.bottle)}</dd>
            <dt>Additional expenses</dt><dd>{money(preview.extra)}</dd>
            <dt className="total">Final batch cost</dt><dd className="total">{money(preview.finalCost)}</dd>
            <dt>Unit cost (final ÷ quantity)</dt><dd>{money(preview.unit)}</dd>
          </dl>
          <p className="muted">Expenses added later are also added to the batch cost and unit cost (every change is kept in the batch cost history).</p>
        </div>

        <div className="form-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Create purchase'}</button>
        </div>
      </form>
    </Modal>
  );
}

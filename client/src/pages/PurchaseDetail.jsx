import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, useAsync } from '../api.js';
import { EXPENSE_LABELS, fdate, money, qty, today } from '../format.js';
import { Badge, ErrorBox, Field, Modal, PageHeader, Panel, Spinner, StatCard, Timeline, useForm, useSubmit } from '../components/ui.jsx';

const METHODS = ['Cash', 'Bank transfer', 'Cheque', 'Card', 'Online payment', 'Other'];

export default function PurchaseDetail() {
  const { id } = useParams();
  const { data: p, loading, error, reload } = useAsync(() => api(`/purchases/${id}`).then((r) => r.data), [id]);
  const [modal, setModal] = useState(null); // 'payment' | 'receipt' | 'replacement' | 'expense'

  if (loading && !p) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  const done = () => {
    setModal(null);
    reload();
  };
  const completed = p.status === 'Completed';
  const b = p.batch;

  return (
    <>
      <PageHeader
        title={`${p.purchaseNumber}`}
        subtitle={`${p.supplier?.name} · ${p.bottleType?.name} · purchased ${fdate(p.purchaseDate)}`}
      >
        <Badge>{p.status}</Badge>
        <Badge>{p.paymentStatus}</Badge>
        {p.overdue && <Badge tone="danger">Delivery overdue</Badge>}
        <Link className="btn" to="/purchases">← All purchases</Link>
      </PageHeader>

      <div className="row gap wrap" style={{ marginBottom: 16 }}>
        <button className="btn btn-primary" disabled={p.balance <= 0.005} onClick={() => setModal('payment')}>+ Add payment</button>
        <button className="btn btn-primary" disabled={completed || p.outstandingQty <= 0} onClick={() => setModal('receipt')}>Receive goods</button>
        <button className="btn" disabled={p.replacementPending <= 0} onClick={() => setModal('replacement')}>Receive replacement ({p.replacementPending})</button>
        <button className="btn" onClick={() => setModal('expense')}>+ Add expense</button>
      </div>

      <div className="grid grid-4">
        <StatCard label="Ordered" value={qty(p.orderedQty)} sub={`Expected ${fdate(p.expectedDeliveryDate)}`} />
        <StatCard label="Accepted into stock" value={qty(p.acceptedQty)} sub={`${qty(p.receivedQty)} received · ${qty(p.rejectedQty)} rejected`} />
        <StatCard label="Replacement pending" value={qty(p.replacementPending)} tone={p.replacementPending > 0 ? 'danger' : undefined} sub={p.waivedQty ? `${p.waivedQty} written off` : undefined} />
        <StatCard label="Still to be delivered" value={qty(Math.max(0, p.outstandingQty))} />
      </div>

      <div className="grid grid-2">
        <Panel title="Cost & payment">
          <dl className="kv">
            <dt>Bottle cost ({qty(p.orderedQty)} × {money(p.unitPrice)})</dt><dd>{money(p.bottleCost)}</dd>
            <dt>Additional expenses</dt><dd>{money(p.expensesTotal)}</dd>
            <dt className="total">Total payable</dt><dd className="total">{money(p.totalPayable)}</dd>
            <dt>Paid</dt><dd>{money(p.paidTotal)}</dd>
            <dt className="total">Pending balance</dt><dd className="total">{money(p.balance)}</dd>
          </dl>
        </Panel>

        <Panel title={b ? `Inventory batch ${b.batchNumber}` : 'Inventory batch'}>
          {b && (
            <>
              <dl className="kv">
                <dt>Frozen final batch cost</dt><dd>{money(b.finalCost)}</dd>
                <dt>Frozen unit cost</dt><dd>{money(b.unitCost)}</dd>
                <dt>Purchased / accepted</dt><dd>{qty(b.purchasedQty)} / {qty(b.acceptedQty)}</dd>
                <dt>Reserved · Used · Damaged</dt><dd>{qty(b.stock.reserved)} · {qty(b.stock.used)} · {qty(b.stock.damaged)}</dd>
                <dt className="total">Available · Remaining</dt><dd className="total">{qty(b.stock.available)} · {qty(b.stock.remaining)}</dd>
              </dl>
              <p className="muted" style={{ marginTop: 8 }}>Batch costs never change after the purchase is created.</p>
            </>
          )}
        </Panel>
      </div>

      <div className="grid grid-2">
        <Panel title={`Payments (${p.payments.length})`}>
          <table className="table">
            <thead><tr><th>Date</th><th>Type</th><th>Method</th><th>Reference</th><th className="right">Amount</th></tr></thead>
            <tbody>
              {p.payments.map((x) => (
                <tr key={x._id}><td>{fdate(x.paymentDate)}</td><td>{x.type}</td><td>{x.method}</td><td>{x.reference || '—'}</td><td className="right">{money(x.amount)}</td></tr>
              ))}
              {p.payments.length === 0 && <tr><td colSpan="5" className="muted">No payments recorded.</td></tr>}
            </tbody>
          </table>
        </Panel>

        <Panel title={`Receipts (${p.receipts.length})`}>
          <table className="table">
            <thead><tr><th>Date</th><th>Kind</th><th className="right">Received</th><th className="right">Rejected</th><th className="right">Accepted</th></tr></thead>
            <tbody>
              {p.receipts.map((x) => (
                <tr key={x._id}><td>{fdate(x.receivedDate)}</td><td>{x.kind}</td><td className="right">{qty(x.receivedQty)}</td><td className="right">{qty(x.rejectedQty)}</td><td className="right">{qty(x.acceptedQty)}</td></tr>
              ))}
              {p.receipts.length === 0 && <tr><td colSpan="5" className="muted">Nothing received yet.</td></tr>}
            </tbody>
          </table>
        </Panel>
      </div>

      <Panel title={`Expenses (${p.expenses.length})`}>
        <table className="table">
          <thead><tr><th>Date</th><th>Type</th><th>Notes</th><th>In batch cost?</th><th className="right">Amount</th></tr></thead>
          <tbody>
            {p.expenses.map((x) => (
              <tr key={x._id}>
                <td>{fdate(x.date)}</td><td>{EXPENSE_LABELS[x.type]}</td><td>{x.notes || '—'}</td>
                <td>{x.afterBatch ? <Badge tone="warn">No — added after batch creation</Badge> : <Badge tone="ok">Yes</Badge>}</td>
                <td className="right">{money(x.amount)}</td>
              </tr>
            ))}
            {p.expenses.length === 0 && <tr><td colSpan="5" className="muted">No additional expenses.</td></tr>}
          </tbody>
        </table>
      </Panel>

      {p.notes && <Panel title="Notes"><p style={{ whiteSpace: 'pre-wrap' }}>{p.notes}</p></Panel>}

      <Panel title="Purchase timeline"><Timeline items={p.timeline} /></Panel>

      {modal === 'payment' && <PaymentModal p={p} onClose={() => setModal(null)} onDone={done} />}
      {(modal === 'receipt' || modal === 'replacement') && <ReceiptModal p={p} replacement={modal === 'replacement'} onClose={() => setModal(null)} onDone={done} />}
      {modal === 'expense' && <ExpenseModal p={p} onClose={() => setModal(null)} onDone={done} />}
    </>
  );
}

function PaymentModal({ p, onClose, onDone }) {
  const [v, bind] = useForm({ type: p.paidTotal > 0 ? 'partial' : 'advance', amount: '', paymentDate: today(), method: 'Bank transfer', reference: '', notes: '' });
  const [busy, run] = useSubmit();
  const submit = async (e) => {
    e.preventDefault();
    if (await run(() => api(`/purchases/${p._id}/payments`, { method: 'POST', body: v }), 'Payment recorded')) onDone();
  };
  const fillBalance = () => bind('amount').onChange({ target: { value: String(p.balance) } });
  return (
    <Modal title={`Add payment — ${p.purchaseNumber}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted" style={{ marginBottom: 12 }}>Pending balance: <strong>{money(p.balance)}</strong></p>
        <div className="form-grid">
          <Field label="Payment type">
            <select {...bind('type')}>
              <option value="advance">Advance payment</option>
              <option value="partial">Partial payment</option>
              <option value="full">Full payment (settles balance)</option>
            </select>
          </Field>
          <Field label="Date"><input type="date" required {...bind('paymentDate')} /></Field>
          <Field label="Amount (Rs.)">
            <input type="number" min="0.01" step="0.01" required {...bind('amount')} />
            <button type="button" className="btn btn-sm" onClick={fillBalance}>Use full balance</button>
          </Field>
          <Field label="Payment method">
            <input list="methods" required {...bind('method')} />
            <datalist id="methods">{METHODS.map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <Field label="Reference number" span={2}><input {...bind('reference')} /></Field>
          <Field label="Notes" span={2}><textarea {...bind('notes')} /></Field>
        </div>
        <div className="form-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Save payment</button>
        </div>
      </form>
    </Modal>
  );
}

function ReceiptModal({ p, replacement, onClose, onDone }) {
  const [v, bind] = useForm({ receivedQty: '', rejectedQty: '0', replacementExpected: true, receivedDate: today(), notes: '' });
  const [busy, run] = useSubmit();
  const max = replacement ? p.replacementPending : p.outstandingQty;
  const accepted = Math.max(0, (Number(v.receivedQty) || 0) - (Number(v.rejectedQty) || 0));
  const submit = async (e) => {
    e.preventDefault();
    const body = { ...v, kind: replacement ? 'replacement' : 'normal' };
    if (await run(() => api(`/purchases/${p._id}/receipts`, { method: 'POST', body }), replacement ? 'Replacement received' : 'Goods received')) onDone();
  };
  return (
    <Modal title={`${replacement ? 'Receive replacement' : 'Receive goods'} — ${p.purchaseNumber}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted" style={{ marginBottom: 12 }}>
          {replacement ? `Replacement pending: ${qty(p.replacementPending)}` : `Outstanding to receive: ${qty(p.outstandingQty)}`}
        </p>
        <div className="form-grid">
          <Field label="Received quantity"><input type="number" min="1" max={max} step="1" required {...bind('receivedQty')} /></Field>
          <Field label="Rejected quantity"><input type="number" min="0" step="1" {...bind('rejectedQty')} /></Field>
          <Field label="Received date"><input type="date" required {...bind('receivedDate')} /></Field>
          <Field label="Accepted into stock"><input value={qty(accepted)} readOnly /></Field>
          {Number(v.rejectedQty) > 0 && (
            <label className="check span-2">
              <input type="checkbox" checked={v.replacementExpected} onChange={bind('replacementExpected').onChange} />
              Supplier will send replacements (untick to write the rejected bottles off)
            </label>
          )}
          <Field label="Notes" span={2}><textarea {...bind('notes')} /></Field>
        </div>
        <div className="form-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Save receipt</button>
        </div>
      </form>
    </Modal>
  );
}

function ExpenseModal({ p, onClose, onDone }) {
  const [v, bind] = useForm({ type: 'delivery', amount: '', date: today(), notes: '' });
  const [busy, run] = useSubmit();
  const submit = async (e) => {
    e.preventDefault();
    if (await run(() => api(`/purchases/${p._id}/expenses`, { method: 'POST', body: v }), 'Expense added')) onDone();
  };
  return (
    <Modal title={`Add expense — ${p.purchaseNumber}`} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="alert alert-warn">The batch cost is frozen. This expense will be added to what you owe, but it will NOT change the batch unit cost.</div>
        <div className="form-grid">
          <Field label="Expense type">
            <select {...bind('type')}>{Object.entries(EXPENSE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Field>
          <Field label="Date"><input type="date" {...bind('date')} /></Field>
          <Field label="Amount (Rs.)" span={2}><input type="number" min="0.01" step="0.01" required {...bind('amount')} /></Field>
          <Field label="Notes" span={2}><textarea {...bind('notes')} /></Field>
        </div>
        <div className="form-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Add expense</button>
        </div>
      </form>
    </Modal>
  );
}

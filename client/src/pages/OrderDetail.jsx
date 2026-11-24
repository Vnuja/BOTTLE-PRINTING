import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, useAsync } from '../api.js';
import { PRINT_LABELS, fdate, fdatetime, money, qty, today } from '../format.js';
import { Badge, ConfirmDialog, ErrorBox, Field, Modal, PageHeader, Panel, Spinner, StatCard, Timeline, useForm, useSubmit, useToast } from '../components/ui.jsx';
import { useAuth } from '../auth.jsx';

const FLOW = ['Confirmed', 'Reserved', 'Production', 'Completed', 'Delivered'];
const NEXT = {
  Confirmed: { label: 'Reserve stock (FIFO)', path: 'reserve', ok: 'Stock reserved' },
  Reserved: { label: 'Start production', path: 'start-production', ok: 'Production started' },
  Production: { label: 'Complete production', path: 'complete', ok: 'Production completed' },
  Completed: { label: 'Mark delivered', path: 'deliver', ok: 'Order delivered — profit calculated' },
};

export default function OrderDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [confirmDel, setConfirmDel] = useState(false);
  const { data: o, loading, error, reload } = useAsync(() => api(`/orders/${id}`).then((r) => r.data), [id]);
  const [busy, run] = useSubmit();
  const [damage, setDamage] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const [addExp, setAddExp] = useState(false);
  const [delExp, setDelExp] = useState(null);
  const [payExp, setPayExp] = useState(false);
  const [delPay, setDelPay] = useState(null);

  if (loading && !o) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;

  const idx = FLOW.indexOf(o.status);
  const next = NEXT[o.status];
  const advance = async () => {
    if (o.status === 'Completed') return setDelivering(true); // delivery cost is asked first
    if (await run(() => api(`/orders/${id}/${next.path}`, { method: 'POST' }), next.ok)) reload();
  };

  const p = o.profit;
  const expBalance = Math.round(((o.expensesTotal || 0) - (o.expensePaidTotal || 0)) * 100) / 100;
  return (
    <>
      <PageHeader title={o.orderNumber} subtitle={`Ordered ${fdate(o.orderDate)}${o.bottleType ? ` · ${o.bottleType.name}` : ''}${o.externalRef ? ` · ref ${o.externalRef}` : ''}`}>
        <Badge>{o.status}</Badge>
        {isAdmin && <button className="btn btn-danger" onClick={() => setConfirmDel(true)}>Delete</button>}
        <Link className="btn" to="/orders">← All orders</Link>
      </PageHeader>

      <div className="stepper">
        {FLOW.map((s, i) => <div key={s} className={`step ${i < idx || o.status === 'Delivered' ? 'done' : i === idx ? 'current' : ''}`}>{s}</div>)}
      </div>

      <div className="row gap wrap" style={{ marginBottom: 16 }}>
        {next && <button className="btn btn-primary" disabled={busy} onClick={advance}>{next.label}</button>}
        {['Production', 'Completed', 'Delivered'].includes(o.status) && <button className="btn" onClick={() => setDamage(true)}>Record damage</button>}
      </div>

      <div className="grid grid-4">
        <StatCard label="Bottle quantity" value={qty(o.quantity)} sub="Fixed after confirmation" />
        <StatCard label="Sales" value={money(o.revenue)} sub={`${money(o.sellingPrice)} per bottle`} />
        <StatCard label="Printing cost" value={money(o.printingCost)} sub={`${PRINT_LABELS[o.printType]} @ ${money(o.printingRate)} (rate locked)`} />
        <StatCard label="Damage" value={qty(o.damageQty)} sub={`Company loss ${money(o.damageCost)}`} tone={o.damageQty ? 'danger' : undefined} />
      </div>

      <div className="grid grid-2">
        <Panel title="FIFO bottle allocation">
          {o.allocations.length === 0 ? (
            <p className="muted">No stock reserved yet. Reservation uses the oldest batch first.</p>
          ) : (
            <table className="table">
              <thead><tr><th>Batch</th><th className="right">Bottles</th><th className="right">Unit cost</th><th className="right">Cost</th></tr></thead>
              <tbody>
                {o.allocations.map((a) => (
                  <tr key={a.batchNumber}><td>{a.batchNumber}</td><td className="right">{qty(a.qty)}</td><td className="right">{money(a.unitCost)}</td><td className="right">{money(a.cost)}</td></tr>
                ))}
                <tr><td><strong>Bottle cost (FIFO)</strong></td><td /><td /><td className="right"><strong>{money(o.bottleCost)}</strong></td></tr>
              </tbody>
            </table>
          )}
        </Panel>

        <Panel title="Profit">
          {p ? (
            <dl className="kv">
              <dt>Sales revenue</dt><dd>{money(p.revenue)}</dd>
              <dt>− Bottle cost (FIFO)</dt><dd>{money(p.bottleCost)}</dd>
              <dt>− Printing cost</dt><dd>{money(p.printingCost)}</dd>
              <dt>− Damage cost</dt><dd>{money(p.damageCost)}</dd>
              <dt>− Delivery cost</dt><dd>{money(p.deliveryCost || 0)}</dd>
              <dt>− Expenses paid (after delivery)</dt><dd>{money(p.expensesTotal || 0)}</dd>
              <dt className="muted">&nbsp;&nbsp;Expenses still unpaid (not yet deducted)</dt><dd className="muted">{money(expBalance)}</dd>
              <dt className="total">Gross profit</dt><dd className="total">{money(p.grossProfit)}</dd>
              <dt>Profit %</dt><dd>{p.profitPct}%</dd>
            </dl>
          ) : (
            <p className="muted">Profit is calculated only after the order is delivered.</p>
          )}
        </Panel>
      </div>

      <Panel title={`Damage records (${o.damageRecords.length})`}>
        <table className="table">
          <thead><tr><th>When</th><th>Reason</th><th>Batches</th><th className="right">Bottles</th><th className="right">Cost</th></tr></thead>
          <tbody>
            {o.damageRecords.map((d) => (
              <tr key={d._id}>
                <td>{fdatetime(d.createdAt)}</td><td>{d.reason}</td>
                <td>{d.allocations.map((a) => `${a.batchNumber} ×${a.qty}`).join(', ')}</td>
                <td className="right">{qty(d.quantity)}</td><td className="right">{money(d.cost)}</td>
              </tr>
            ))}
            {o.damageRecords.length === 0 && <tr><td colSpan="5" className="muted">No damage recorded.</td></tr>}
          </tbody>
        </table>
        <p className="muted" style={{ marginTop: 8 }}>Damage reduces only available stock. Reserved stock and the customer quantity are never reduced. It can be recorded during production, after completion and after delivery (after delivery the profit is recalculated).</p>
      </Panel>

      {o.notes && <Panel title="Notes"><p style={{ whiteSpace: 'pre-wrap' }}>{o.notes}</p></Panel>}
      <Panel title="Order timeline"><Timeline items={o.timeline} /></Panel>

      {o.status === 'Delivered' && (
        <div className="grid grid-2">
        <Panel title={`Expenses after delivery (${o.expenses?.length || 0})`} actions={<button className="btn btn-primary btn-sm" onClick={() => setAddExp(true)}>+ Add expense</button>}>
          <table className="table">
            <thead><tr><th>Date</th><th>Type</th><th>Notes</th><th className="right">Amount</th>{isAdmin && <th />}</tr></thead>
            <tbody>
              {o.expenses?.map((x) => (
                <tr key={x._id}>
                  <td>{fdate(x.date)}</td><td>{ORDER_EXPENSE_LABELS[x.type]}</td><td>{x.notes || '—'}</td>
                  <td className="right">{money(x.amount)}</td>
                  {isAdmin && <td className="right"><button className="btn btn-sm btn-danger" onClick={() => setDelExp(x)}>Delete</button></td>}
                </tr>
              ))}
              {!o.expenses?.length && <tr><td colSpan={isAdmin ? 5 : 4} className="muted">No expenses after delivery.</td></tr>}
            </tbody>
          </table>
          <p className="muted" style={{ marginTop: 8 }}>An expense reduces this order's gross profit as it is paid. Unpaid expenses are shown but not yet deducted.</p>
        </Panel>
        <Panel
          title={`Payments for expenses (${o.expensePayments?.length || 0})`}
          actions={<button className="btn btn-primary btn-sm" disabled={expBalance <= 0.005} onClick={() => setPayExp(true)}>+ Add payment</button>}
        >
          <dl className="kv" style={{ marginBottom: 12 }}>
            <dt>Expenses total</dt><dd>{money(o.expensesTotal)}</dd>
            <dt>Paid</dt><dd>{money(o.expensePaidTotal || 0)}</dd>
            <dt className="total">Balance</dt><dd className="total">{money(expBalance)} {o.expensesTotal > 0 && <Badge>{expBalance <= 0.005 ? 'Paid' : (o.expensePaidTotal || 0) > 0 ? 'Partially Paid' : 'Unpaid'}</Badge>}</dd>
          </dl>
          <table className="table">
            <thead><tr><th>Date</th><th>Type</th><th>Method</th><th>Reference</th><th className="right">Amount</th>{isAdmin && <th />}</tr></thead>
            <tbody>
              {o.expensePayments?.map((x) => (
                <tr key={x._id}>
                  <td>{fdate(x.paymentDate)}</td><td>{x.type}</td><td>{x.method}</td><td>{x.reference || '—'}</td>
                  <td className="right">{money(x.amount)}</td>
                  {isAdmin && <td className="right"><button className="btn btn-sm btn-danger" onClick={() => setDelPay(x)}>Delete</button></td>}
                </tr>
              ))}
              {!o.expensePayments?.length && <tr><td colSpan={isAdmin ? 6 : 5} className="muted">No payments yet.</td></tr>}
            </tbody>
          </table>
          <p className="muted" style={{ marginTop: 8 }}>Each payment reduces this order's gross profit. Payments cannot exceed the balance; administrators can delete a payment entered by mistake.</p>
        </Panel>
        </div>
      )}
      {delPay && (
        <ConfirmDialog
          title="Delete this payment?"
          onClose={() => setDelPay(null)}
          onConfirm={async () => {
            await api(`/orders/${id}/expense-payments/${delPay._id}`, { method: 'DELETE' });
            toast.success('Payment deleted');
            setDelPay(null);
            reload();
          }}
        >
          The payment of <strong>{money(delPay.amount)}</strong> ({delPay.method}) will be removed, the unpaid balance goes back up and this order's gross profit increases by that amount. The deletion is recorded in the timeline.
        </ConfirmDialog>
      )}
      {payExp && <ExpensePaymentModal o={o} balance={expBalance} onClose={() => setPayExp(false)} onDone={() => { setPayExp(false); reload(); }} />}
      {addExp && <OrderExpenseModal id={id} onClose={() => setAddExp(false)} onDone={() => { setAddExp(false); reload(); }} />}
      {delExp && (
        <ConfirmDialog
          title="Delete this expense?"
          onClose={() => setDelExp(null)}
          onConfirm={async () => {
            await api(`/orders/${id}/expenses/${delExp._id}`, { method: 'DELETE' });
            toast.success('Expense deleted');
            setDelExp(null);
            reload();
          }}
        >
          <strong>{ORDER_EXPENSE_LABELS[delExp.type]}</strong> ({money(delExp.amount)}) will be removed from what is owed. Profit only changes through payments, and an expense that has been paid for cannot be deleted below the paid amount.
        </ConfirmDialog>
      )}
      {delivering && <DeliverModal id={id} onClose={() => setDelivering(false)} onDone={() => { setDelivering(false); reload(); }} />}
      {damage && <DamageModal id={id} onClose={() => setDamage(false)} onDone={() => { setDamage(false); reload(); }} />}
      {confirmDel && (
        <ConfirmDialog
          title={`Delete ${o.orderNumber}?`}
          onClose={() => setConfirmDel(false)}
          onConfirm={async () => {
            await api(`/orders/${id}`, { method: 'DELETE' });
            toast.success(`${o.orderNumber} deleted`);
            nav('/orders');
          }}
        >
          This removes the order from every list and total{o.status === 'Reserved' || o.status === 'Production' ? ', and returns its reserved bottles to available stock' : ''}. Completed and delivered orders, and orders with damage records, cannot be deleted.
        </ConfirmDialog>
      )}
    </>
  );
}

const ORDER_EXPENSE_LABELS = { return_delivery: 'Return delivery', compensation: 'Customer compensation', repair: 'Repair / rework', other: 'Other' };

const METHODS = ['Cash', 'Bank transfer', 'Cheque', 'Card', 'Online payment', 'Other'];

function ExpensePaymentModal({ o, balance, onClose, onDone }) {
  const [v, bind] = useForm({ type: (o.expensePaidTotal || 0) > 0 ? 'partial' : 'advance', amount: '', paymentDate: today(), method: 'Cash', reference: '', notes: '' });
  const [busy, run] = useSubmit();
  const submit = async (e) => {
    e.preventDefault();
    if (await run(() => api(`/orders/${o._id}/expense-payments`, { method: 'POST', body: v }), 'Payment recorded')) onDone();
  };
  return (
    <Modal title={`Pay expenses — ${o.orderNumber}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="muted" style={{ marginBottom: 12 }}>Pending balance: <strong>{money(balance)}</strong></p>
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
            <button type="button" className="btn btn-sm" onClick={() => bind('amount').onChange({ target: { value: String(balance) } })}>Use full balance</button>
          </Field>
          <Field label="Payment method">
            <input list="exp-methods" required {...bind('method')} />
            <datalist id="exp-methods">{METHODS.map((m) => <option key={m} value={m} />)}</datalist>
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

function OrderExpenseModal({ id, onClose, onDone }) {
  const [v, bind] = useForm({ type: 'return_delivery', amount: '', notes: '', date: new Date().toISOString().slice(0, 10) });
  const [busy, run] = useSubmit();
  const submit = async (e) => {
    e.preventDefault();
    if (await run(() => api(`/orders/${id}/expenses`, { method: 'POST', body: v }), 'Expense added')) onDone();
  };
  return (
    <Modal title="Add expense after delivery" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Type"><select {...bind('type')}>{Object.entries(ORDER_EXPENSE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Amount (Rs.)"><input type="number" min="0.01" step="0.01" required autoFocus {...bind('amount')} /></Field>
          <Field label="Date"><input type="date" required {...bind('date')} /></Field>
          <Field label="Notes"><input {...bind('notes')} /></Field>
        </div>
        <p className="muted" style={{ marginTop: 12 }}>The expense is owed from now on. It reduces this order's gross profit as you pay it.</p>
        <div className="form-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Add expense</button>
        </div>
      </form>
    </Modal>
  );
}

function DeliverModal({ id, onClose, onDone }) {
  const [v, bind] = useForm({ deliveryCost: '' });
  const [busy, run] = useSubmit();
  const submit = async (e) => {
    e.preventDefault();
    if (await run(() => api(`/orders/${id}/deliver`, { method: 'POST', body: v }), 'Order delivered — profit calculated')) onDone();
  };
  return (
    <Modal title="Mark as delivered" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Delivery cost (Rs.)" span={2} hint="Enter 0 if this delivery cost nothing."><input type="number" min="0" step="0.01" required autoFocus {...bind('deliveryCost')} /></Field>
        </div>
        <p className="muted" style={{ marginTop: 12 }}>The delivery cost is deducted from this order's profit. Profit is calculated now and the order becomes final.</p>
        <div className="form-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Mark delivered</button>
        </div>
      </form>
    </Modal>
  );
}

function DamageModal({ id, onClose, onDone }) {
  const [v, bind] = useForm({ quantity: '', reason: '' });
  const [busy, run] = useSubmit();
  const submit = async (e) => {
    e.preventDefault();
    if (await run(() => api(`/orders/${id}/damage`, { method: 'POST', body: v }), 'Damage recorded')) onDone();
  };
  return (
    <Modal title="Record damage" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <Field label="Damaged quantity"><input type="number" min="1" step="1" required {...bind('quantity')} /></Field>
          <Field label="Damage reason"><input required list="reasons" {...bind('reason')} />
            <datalist id="reasons">{['Printing defect', 'Cracked / broken', 'Misprint', 'Handling damage', 'Machine error'].map((r) => <option key={r} value={r} />)}</datalist>
          </Field>
        </div>
        <p className="muted" style={{ marginTop: 12 }}>The loss is taken from available stock (oldest batch first) and belongs to the company. It is deducted from this order's profit.</p>
        <div className="form-foot">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>Record damage</button>
        </div>
      </form>
    </Modal>
  );
}

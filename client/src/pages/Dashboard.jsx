import { Link } from 'react-router-dom';
import { api, useAsync } from '../api.js';
import { money, qty } from '../format.js';
import { Badge, ErrorBox, PageHeader, Panel, Spinner, StatCard, Timeline, Empty } from '../components/ui.jsx';

const alertLink = (a) => (a.entityId ? `/purchases/${a.entityId}` : '/batches');

export default function Dashboard() {
  const { data, loading, error, reload } = useAsync(() => api('/dashboard').then((r) => r.data), []);

  if (loading && !data) return <Spinner />;
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  const { stock, lowStock, orders, damage, profit, alerts, recentActivity } = data;

  const base = Math.max(1, stock.totalStock);
  const pct = (n) => `${Math.max(0, Math.min(100, (n / base) * 100))}%`;

  return (
    <>
      <PageHeader title="Dashboard" subtitle="Live overview of bottle stock, purchasing and production">
        <button className="btn" onClick={reload}>Refresh</button>
      </PageHeader>

      <div className="grid grid-4">
        <StatCard label="Current Stock" value={qty(stock.totalStock)} sub="Total bottles on hand" />
        <StatCard label="Reserved Stock" value={qty(stock.reservedStock)} sub="Held for confirmed orders" />
        <StatCard label="Available Stock" value={qty(stock.availableStock)} sub={`Low-stock threshold ${qty(lowStock.threshold)}`} tone={lowStock.isLow ? 'danger' : 'ok'} />
        <StatCard label="Inventory Value" value={money(stock.inventoryValue)} sub="Usable bottles at FIFO batch cost" />
      </div>

      <div className="grid grid-4">
        <StatCard label="Open Purchase Orders" value={qty(data.openPurchaseOrders)} />
        <StatCard label="Pending Deliveries" value={qty(data.pendingDeliveries.bottles)} sub={`${data.pendingDeliveries.purchases} purchase(s) · bottles outstanding`} />
        <StatCard label="Orders in Production" value={qty(orders.inProduction)} sub={`${orders.confirmed} confirmed · ${orders.reserved} reserved`} />
        <StatCard label="Completed Orders" value={qty(orders.completed)} sub={`${orders.delivered} delivered`} />
      </div>

      <div className="grid grid-2">
        <Panel title="Stock position">
          <div className="stockbar" title="Available / Reserved / Damaged">
            <i className="sb-avail" style={{ width: pct(Math.max(0, stock.availableStock)) }} />
            <i className="sb-res" style={{ width: pct(stock.reservedStock) }} />
            <i className="sb-dmg" style={{ width: pct(stock.damagedStock) }} />
          </div>
          <div className="legend">
            <span><b style={{ background: 'var(--ok)' }} />Available {qty(stock.availableStock)}</span>
            <span><b style={{ background: 'var(--primary)' }} />Reserved {qty(stock.reservedStock)}</span>
            <span><b style={{ background: 'var(--danger)' }} />Damaged {qty(stock.damagedStock)}</span>
            <span>Used {qty(stock.usedStock)}</span>
          </div>
          <p className="muted" style={{ marginTop: 10 }}>Available = Total − Reserved − Damaged</p>
        </Panel>

        <Panel title="Damage summary">
          <dl className="kv">
            <dt>Damaged bottles</dt><dd>{qty(damage.quantity)}</dd>
            <dt>Company loss</dt><dd>{money(damage.cost)}</dd>
          </dl>
          {damage.byReason.length > 0 && (
            <table className="table" style={{ marginTop: 10 }}>
              <tbody>
                {damage.byReason.slice(0, 5).map((d) => (
                  <tr key={d.reason}><td>{d.reason}</td><td className="right">{qty(d.quantity)}</td><td className="right">{money(d.cost)}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>

      <Panel title="Gross profit (delivered orders)" actions={<span className="muted">{profit.orders} delivered order(s)</span>}>
        <div className="grid grid-3" style={{ marginBottom: 0 }}>
          <StatCard label="Sales" value={money(profit.sales)} />
          <StatCard label="Bottle Cost (FIFO)" value={money(profit.bottleCost)} />
          <StatCard label="Printing Cost" value={money(profit.printingCost)} />
          <StatCard label="Damage Cost" value={money(profit.damageCost)} />
          <StatCard label="Delivery Cost" value={money(profit.deliveryCost)} />
          <StatCard label="Order Expenses (after delivery)" value={money(profit.expensesTotal)} sub={`Paid ${money(profit.expensesTotal - profit.expensesUnpaid)} · Unpaid ${money(profit.expensesUnpaid)}`} />
        </div>
        <div className="grid grid-2" style={{ margin: '16px 0 0' }}>
          <StatCard label="Gross Profit" value={money(profit.grossProfit)} tone={profit.grossProfit < 0 ? 'danger' : 'ok'} />
          <StatCard label="Profit %" value={`${profit.profitPct}%`} tone={profit.profitPct < 0 ? 'danger' : 'ok'} />
        </div>
      </Panel>

      <div className="grid grid-2">
        <Panel title={`Alerts (${alerts.length})`}>
          {alerts.length === 0 && <Empty>No alerts. Everything is on track.</Empty>}
          {alerts.slice(0, 12).map((a, i) => (
            <div className="alert-item" key={`${a.type}-${a.ref || i}`}>
              <Badge tone={a.severity}>{a.severity === 'danger' ? 'Action' : a.severity === 'warning' ? 'Warning' : 'Info'}</Badge>
              <div>
                <strong>{a.title}</strong>{a.ref && <> · <Link to={alertLink(a)}>{a.ref}</Link></>}
                <div className="muted">{a.supplier ? `${a.supplier} — ` : ''}{a.detail}</div>
              </div>
            </div>
          ))}
          {alerts.length > 12 && <p className="muted">+ {alerts.length - 12} more</p>}
        </Panel>

        <Panel title="Recent activity">
          <Timeline items={recentActivity} />
        </Panel>
      </div>
    </>
  );
}

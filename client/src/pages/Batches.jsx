import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, useAsync } from '../api.js';
import { fdate, money, qty } from '../format.js';
import DataTable, { sortHandlers } from '../components/DataTable.jsx';
import { ConfirmDialog, ErrorBox, PageHeader, Panel, useToast } from '../components/ui.jsx';
import { useAuth } from '../auth.jsx';

export default function Batches() {
  const [params] = useSearchParams();
  const { isAdmin } = useAuth();
  const toast = useToast();
  const [del, setDel] = useState(null);
  const [q, setQ] = useState({ page: 1, sort: 'purchaseDate', order: 'asc', q: params.get('q') || '', inStock: '', supplier: '' });
  const suppliers = useAsync(() => api('/suppliers').then((r) => r.data), []);
  const { data, loading, error, reload } = useAsync(() => api('/batches', { params: { ...q, limit: 25 } }), [JSON.stringify(q)]);
  const h = sortHandlers(q, setQ);

  const columns = [
    { key: 'batchNumber', label: 'Batch', sortable: true, render: (r) => <strong>{r.batchNumber}</strong> },
    { key: 'purchaseDate', label: 'Purchase date', sortable: true, render: (r) => fdate(r.purchaseDate) },
    { key: 'supplier', label: 'Supplier', render: (r) => r.supplier?.name },
    { key: 'purchase', label: 'Purchase', render: (r) => <Link to={`/purchases/${r.purchase?._id}`} onClick={(e) => e.stopPropagation()}>{r.purchase?.purchaseNumber}</Link> },
    { key: 'purchasedQty', label: 'Purchased', sortable: true, align: 'right', render: (r) => qty(r.purchasedQty) },
    { key: 'reserved', label: 'Reserved', align: 'right', render: (r) => qty(r.stock.reserved) },
    { key: 'available', label: 'Available', align: 'right', render: (r) => <strong>{qty(r.stock.available)}</strong> },
    { key: 'used', label: 'Used', align: 'right', render: (r) => qty(r.stock.used) },
    { key: 'damaged', label: 'Damaged', align: 'right', render: (r) => qty(r.stock.damaged) },
    { key: 'remaining', label: 'Remaining', align: 'right', render: (r) => qty(r.stock.remaining) },
    { key: 'finalCost', label: 'Batch cost', sortable: true, align: 'right', render: (r) => money(r.finalCost) },
    { key: 'unitCost', label: 'Unit cost', sortable: true, align: 'right', render: (r) => money(r.unitCost) },
    ...(isAdmin ? [{ key: 'del', label: '', align: 'right', render: (r) => <button className="btn btn-sm btn-danger" onClick={(e) => { e.stopPropagation(); setDel(r); }}>Delete</button> }] : []),
  ];

  return (
    <>
      <PageHeader title="Inventory batches" subtitle="Every purchase is its own FIFO batch with its own unit cost (all purchase expenses included). Oldest batch is reserved first." />
      <Panel>
        <div className="filters">
          <input placeholder="Search batch or supplier…" value={q.q} onChange={(e) => setQ((s) => ({ ...s, page: 1, q: e.target.value }))} />
          <select value={q.supplier} onChange={(e) => setQ((s) => ({ ...s, page: 1, supplier: e.target.value }))}>
            <option value="">All suppliers</option>
            {suppliers.data?.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
          </select>
          <select value={q.inStock} onChange={(e) => setQ((s) => ({ ...s, page: 1, inStock: e.target.value }))}>
            <option value="">All batches</option>
            <option value="true">With stock remaining</option>
          </select>
        </div>
        <ErrorBox error={error} onRetry={reload} />
        <DataTable columns={columns} rows={data?.data} loading={loading} meta={data?.meta} {...h} empty="No batches yet. A batch is created with every purchase." />
      </Panel>
      {del && (
        <ConfirmDialog
          title={`Delete ${del.batchNumber}?`}
          onClose={() => setDel(null)}
          onConfirm={async () => {
            await api(`/batches/${del._id}`, { method: 'DELETE' });
            toast.success(`${del.batchNumber} and purchase ${del.purchase?.purchaseNumber} deleted`);
            setDel(null);
            reload();
          }}
        >
          A batch exists only with its purchase, so this also deletes purchase <strong>{del.purchase?.purchaseNumber}</strong>. It is only allowed when nothing has been paid, received or used.
        </ConfirmDialog>
      )}
    </>
  );
}

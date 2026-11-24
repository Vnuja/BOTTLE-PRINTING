import { Router } from 'express';
import { Purchase } from '../../models/Purchase.js';
import { Order } from '../../models/Order.js';
import { Batch } from '../../models/Batch.js';
import { Supplier } from '../../models/Supplier.js';
import { Activity } from '../../models/Activity.js';
import { h } from '../../lib/errors.js';
import { escapeRegex } from '../../lib/query.js';
import { isOid } from '../../lib/validate.js';

const r = Router();

// Global search across purchases, orders, batches and suppliers.
r.get('/search', h(async (req, res) => {
  const term = String(req.query.q || '').trim();
  if (term.length < 2) return res.json({ data: [] });
  const rx = new RegExp(escapeRegex(term), 'i');
  const suppliers = await Supplier.find({ name: rx }).limit(5).lean();
  const supplierIds = suppliers.map((s) => s._id);
  const [purchases, orders, batches] = await Promise.all([
    Purchase.find({ deletedAt: null, $or: [{ purchaseNumber: rx }, { notes: rx }, { supplier: { $in: supplierIds } }] }).sort({ purchaseDate: -1 }).limit(6).populate('supplier', 'name').lean(),
    Order.find({ deletedAt: null, $or: [{ orderNumber: rx }, { notes: rx }, { externalRef: rx }] }).sort({ orderDate: -1 }).limit(6).lean(),
    Batch.find({ deletedAt: null, $or: [{ batchNumber: rx }, { supplier: { $in: supplierIds } }] }).sort({ purchaseDate: -1 }).limit(6).populate('purchase', 'purchaseNumber').lean(),
  ]);
  res.json({
    data: [
      ...purchases.map((p) => ({ type: 'purchase', id: p._id, title: p.purchaseNumber, subtitle: `${p.supplier?.name || ''} · ${p.status}`, to: `/purchases/${p._id}` })),
      ...orders.map((o) => ({ type: 'order', id: o._id, title: o.orderNumber, subtitle: `${o.quantity} bottles · ${o.status}`, to: `/orders/${o._id}` })),
      ...batches.map((b) => ({ type: 'batch', id: b._id, title: b.batchNumber, subtitle: `from ${b.purchase?.purchaseNumber || ''}`, to: `/batches?q=${encodeURIComponent(b.batchNumber)}` })),
      ...suppliers.map((s) => ({ type: 'supplier', id: s._id, title: s.name, subtitle: 'Supplier', to: `/purchases?q=${encodeURIComponent(s.name)}` })),
    ],
  });
}));

// Activity feed (optionally for one entity)
r.get('/activity', h(async (req, res) => {
  const filter = {};
  if (req.query.entityType) filter.entityType = req.query.entityType;
  if (isOid(req.query.entityId || '')) filter.entityId = req.query.entityId;
  const limit = Math.min(200, parseInt(req.query.limit, 10) || 30);
  res.json({ data: await Activity.find(filter).sort({ at: -1 }).limit(limit).lean() });
}));

export default r;

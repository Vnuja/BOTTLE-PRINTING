import { Router } from 'express';
import { Batch } from '../../models/Batch.js';
import { Order } from '../../models/Order.js';
import { h, notFound } from '../../lib/errors.js';
import { oid, isOid } from '../../lib/validate.js';
import { escapeRegex, pageParams, sortParam } from '../../lib/query.js';
import { stockOf } from '../../core/fifo.js';
import { Supplier } from '../../models/Supplier.js';

const r = Router();

const view = (b) => ({ ...b, stock: stockOf(b) });

// Batch history: purchased / reserved / available / used / damaged / remaining, cost, date, supplier.
r.get('/', h(async (req, res) => {
  const q = req.query;
  const filter = {};
  if (isOid(q.supplier || '')) filter.supplier = q.supplier;
  if (isOid(q.bottleType || '')) filter.bottleType = q.bottleType;
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), 'i');
    const sup = await Supplier.find({ name: rx }).select('_id').lean();
    filter.$or = [{ batchNumber: rx }, { supplier: { $in: sup.map((s) => s._id) } }];
  }
  if (q.inStock === 'true') filter.$expr = { $gt: [{ $subtract: [{ $subtract: ['$acceptedQty', '$usedQty'] }, '$damagedQty'] }, 0] };
  const { page, limit, skip } = pageParams(q);
  const sort = sortParam(q, ['purchaseDate', 'batchNumber', 'unitCost', 'finalCost', 'purchasedQty', 'acceptedQty'], ['purchaseDate', -1]);
  const [rows, total] = await Promise.all([
    Batch.find(filter).sort(sort).skip(skip).limit(limit).populate('supplier', 'name').populate('bottleType', 'name').populate('purchase', 'purchaseNumber').lean(),
    Batch.countDocuments(filter),
  ]);
  res.json({ data: rows.map(view), meta: { total, page, limit } });
}));

r.get('/:id', h(async (req, res) => {
  oid(req.params.id, 'Batch id');
  const b = await Batch.findById(req.params.id).populate('supplier', 'name').populate('bottleType', 'name').populate('purchase', 'purchaseNumber').lean();
  if (!b) throw notFound('Batch not found');
  const orders = await Order.find({ 'allocations.batch': b._id })
    .select('orderNumber status quantity allocations orderDate')
    .sort({ orderDate: 1 })
    .lean();
  res.json({
    data: {
      ...view(b),
      orders: orders.map((o) => ({
        _id: o._id,
        orderNumber: o.orderNumber,
        status: o.status,
        orderDate: o.orderDate,
        qty: o.allocations.filter((a) => String(a.batch) === String(b._id)).reduce((s, a) => s + a.qty, 0),
      })),
    },
  });
}));

export default r;

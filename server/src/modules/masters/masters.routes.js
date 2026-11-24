import { Router } from 'express';
import { Supplier } from '../../models/Supplier.js';
import { BottleType } from '../../models/BottleType.js';
import { h, notFound } from '../../lib/errors.js';
import { str, oid } from '../../lib/validate.js';
import { requireRole } from '../../middleware/auth.js';
import { Purchase } from '../../models/Purchase.js';
import { Batch } from '../../models/Batch.js';
import { Order } from '../../models/Order.js';
import { logActivity } from '../../lib/activity.js';
import { conflict } from '../../lib/errors.js';

// Simple master data: suppliers and bottle types. Deleted only when nothing uses them; otherwise deactivate.
function masterRouter(Model, label, fields, usageField) {
  const r = Router();

  r.get('/', h(async (req, res) => {
    const filter = req.query.all === 'true' ? {} : { active: true };
    const rows = await Model.find(filter).collation({ locale: 'en', strength: 2 }).sort({ name: 1 }).lean();
    res.json({ data: rows });
  }));

  r.post('/', h(async (req, res) => {
    const doc = { name: str(req.body.name, `${label} name`, { required: true, max: 120 }) };
    for (const f of fields) doc[f] = str(req.body[f], f, { max: 500 });
    const created = await Model.create(doc);
    res.status(201).json({ data: created.toObject() });
  }));

  r.put('/:id', h(async (req, res) => {
    oid(req.params.id, `${label} id`);
    const doc = await Model.findById(req.params.id);
    if (!doc) throw notFound(`${label} not found`);
    if (req.body.name !== undefined) doc.name = str(req.body.name, `${label} name`, { required: true, max: 120 });
    for (const f of fields) if (req.body[f] !== undefined) doc[f] = str(req.body[f], f, { max: 500 });
    if (req.body.active !== undefined) doc.active = !!req.body.active;
    await doc.save();
    res.json({ data: doc.toObject() });
  }));

  r.delete('/:id', requireRole('admin'), h(async (req, res) => {
    oid(req.params.id, `${label} id`);
    const doc = await Model.findById(req.params.id);
    if (!doc) throw notFound(`${label} not found`);
    const where = { [usageField]: doc._id };
    const [purchases, batches, orders] = await Promise.all([
      Purchase.countDocuments(where), // archived purchases count too: they still point here
      Batch.countDocuments(where),
      usageField === 'bottleType' ? Order.countDocuments(where) : 0,
    ]);
    if (purchases + batches + orders > 0) {
      throw conflict(`${doc.name} is used by ${purchases} purchase(s)${orders ? ` and ${orders} order(s)` : ''} and cannot be deleted. Deactivate it instead.`);
    }
    await doc.deleteOne();
    await logActivity({ entityType: 'system', entityRef: doc.name, action: `${usageField}.deleted`, message: `${label} "${doc.name}" deleted`, user: req.user });
    res.json({ data: { _id: doc._id } });
  }));

  return r;
}

export const suppliersRoutes = masterRouter(Supplier, 'Supplier', ['phone', 'email', 'address', 'notes'], 'supplier');
export const bottleTypesRoutes = masterRouter(BottleType, 'Bottle type', ['description'], 'bottleType');

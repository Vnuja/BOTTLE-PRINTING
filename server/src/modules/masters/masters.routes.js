import { Router } from 'express';
import { Supplier } from '../../models/Supplier.js';
import { BottleType } from '../../models/BottleType.js';
import { h, notFound } from '../../lib/errors.js';
import { str, oid } from '../../lib/validate.js';

// Simple master data: suppliers and bottle types (never hard-deleted, only deactivated).
function masterRouter(Model, label, fields) {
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

  return r;
}

export const suppliersRoutes = masterRouter(Supplier, 'Supplier', ['phone', 'email', 'address', 'notes']);
export const bottleTypesRoutes = masterRouter(BottleType, 'Bottle type', ['description']);

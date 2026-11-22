import { Router } from 'express';
import { Setting, getSettings } from '../../models/Setting.js';
import { h } from '../../lib/errors.js';
import { num } from '../../lib/validate.js';
import { requireRole } from '../../middleware/auth.js';
import { logActivity } from '../../lib/activity.js';

const r = Router();

r.get('/', h(async (_req, res) => res.json({ data: await getSettings(null) })));

// Administrator only. Changing a rate affects NEW orders only; existing orders keep the rate they stored.
r.put('/', requireRole('admin'), h(async (req, res) => {
  const current = await getSettings(null);
  const rates = req.body.printingRates ?? {};
  const next = {
    single: num(rates.single ?? current.printingRates.single, 'Single side rate', { min: 0 }),
    double: num(rates.double ?? current.printingRates.double, 'Double side rate', { min: 0 }),
    full: num(rates.full ?? current.printingRates.full, 'Full bottle rate', { min: 0 }),
  };
  const lowStockThreshold = num(req.body.lowStockThreshold ?? current.lowStockThreshold, 'Low stock threshold', { min: 0, int: true });
  const updated = await Setting.findByIdAndUpdate(
    'main',
    { $set: { printingRates: next, lowStockThreshold, updatedBy: req.user._id } },
    { new: true },
  ).lean();
  await logActivity({
    entityType: 'system',
    action: 'settings.updated',
    message: `Settings updated: printing Single Rs. ${next.single}, Double Rs. ${next.double}, Full Rs. ${next.full}; low stock threshold ${lowStockThreshold}`,
    user: req.user,
  });
  res.json({ data: updated });
}));

export default r;

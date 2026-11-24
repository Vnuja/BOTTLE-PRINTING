import { Router } from 'express';
import { h } from '../../lib/errors.js';
import { requireRole } from '../../middleware/auth.js';
import * as svc from './purchases.service.js';

const r = Router();

r.get('/', h(async (req, res) => res.json(await svc.listPurchases(req.query))));
r.post('/', h(async (req, res) => res.status(201).json({ data: await svc.createPurchase(req.body, req.user) })));
r.get('/:id', h(async (req, res) => res.json({ data: await svc.getPurchase(req.params.id) })));
r.patch('/:id', h(async (req, res) => res.json({ data: await svc.updatePurchaseInfo(req.params.id, req.body, req.user) })));
r.delete('/:id', requireRole('admin'), h(async (req, res) => res.json({ data: await svc.deletePurchase(req.params.id, req.user) })));
r.post('/:id/expenses', h(async (req, res) => res.status(201).json({ data: await svc.addExpense(req.params.id, req.body, req.user) })));
r.delete('/:id/expenses/:expenseId', requireRole('admin'), h(async (req, res) => res.json({ data: await svc.deleteExpense(req.params.id, req.params.expenseId, req.user) })));
r.delete('/:id/payments/:paymentId', requireRole('admin'), h(async (req, res) => res.json({ data: await svc.deletePayment(req.params.id, req.params.paymentId, req.user) })));
r.post('/:id/payments', h(async (req, res) => res.status(201).json({ data: await svc.addPayment(req.params.id, req.body, req.user) })));
r.post('/:id/receipts', h(async (req, res) => res.status(201).json({ data: await svc.addReceipt(req.params.id, req.body, req.user) })));

export default r;

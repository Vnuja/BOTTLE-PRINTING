import { Router } from 'express';
import { h } from '../../lib/errors.js';
import { requireRole } from '../../middleware/auth.js';
import * as svc from './orders.service.js';

const r = Router();

r.get('/', h(async (req, res) => res.json(await svc.listOrders(req.query))));
r.post('/', h(async (req, res) => {
  const { order, warning } = await svc.createOrder(req.body, req.user);
  res.status(201).json({ data: order, warning });
}));
r.get('/:id', h(async (req, res) => res.json({ data: await svc.getOrder(req.params.id) })));
r.patch('/:id', h(async (req, res) => res.json({ data: await svc.updateOrderNotes(req.params.id, req.body, req.user) })));
r.delete('/:id', requireRole('admin'), h(async (req, res) => res.json({ data: await svc.deleteOrder(req.params.id, req.user) })));
r.post('/:id/expenses', h(async (req, res) => res.status(201).json({ data: await svc.addOrderExpense(req.params.id, req.body, req.user) })));
r.post('/:id/expense-payments', h(async (req, res) => res.status(201).json({ data: await svc.addOrderExpensePayment(req.params.id, req.body, req.user) })));
r.delete('/:id/expense-payments/:paymentId', requireRole('admin'), h(async (req, res) => res.json({ data: await svc.deleteOrderExpensePayment(req.params.id, req.params.paymentId, req.user) })));
r.delete('/:id/expenses/:expenseId', requireRole('admin'), h(async (req, res) => res.json({ data: await svc.deleteOrderExpense(req.params.id, req.params.expenseId, req.user) })));
r.post('/:id/reserve', h(async (req, res) => res.json({ data: await svc.reserveOrder(req.params.id, req.user) })));
r.post('/:id/start-production', h(async (req, res) => res.json({ data: await svc.startProduction(req.params.id, req.user) })));
r.post('/:id/damage', h(async (req, res) => res.status(201).json({ data: await svc.recordDamage(req.params.id, req.body, req.user) })));
r.post('/:id/complete', h(async (req, res) => res.json({ data: await svc.completeOrder(req.params.id, req.user) })));
r.post('/:id/deliver', h(async (req, res) => res.json({ data: await svc.deliverOrder(req.params.id, req.body, req.user) })));

export default r;

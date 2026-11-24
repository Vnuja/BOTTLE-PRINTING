import { Router } from 'express';
import { Batch } from '../../models/Batch.js';
import { Purchase } from '../../models/Purchase.js';
import { Order } from '../../models/Order.js';
import { DamageRecord } from '../../models/DamageRecord.js';
import { Activity } from '../../models/Activity.js';
import { getSettings } from '../../models/Setting.js';
import { h } from '../../lib/errors.js';
import { round2, EPS } from '../../lib/money.js';
import { outstandingQty } from '../../core/purchaseState.js';
import { decoratePurchase } from '../purchases/purchases.service.js';

const r = Router();

async function stockSummary() {
  const [s] = await Batch.aggregate([
    { $match: { deletedAt: null } },
    {
      $group: {
        _id: null,
        accepted: { $sum: '$acceptedQty' },
        used: { $sum: '$usedQty' },
        damaged: { $sum: '$damagedQty' },
        reserved: { $sum: '$reservedQty' },
        value: {
          $sum: {
            $multiply: [{ $subtract: [{ $subtract: ['$acceptedQty', '$usedQty'] }, '$damagedQty'] }, '$unitCost'],
          },
        },
      },
    },
  ]);
  const a = s || { accepted: 0, used: 0, damaged: 0, reserved: 0, value: 0 };
  const total = a.accepted - a.used;
  return {
    totalStock: total, // Total
    reservedStock: a.reserved, // Reserved
    damagedStock: a.damaged, // Damaged
    usedStock: a.used, // Used
    availableStock: total - a.reserved - a.damaged, // Available = Total - Reserved - Damaged
    inventoryValue: round2(a.value), // remaining (usable) bottles x their batch unit cost
  };
}

async function buildAlerts() {
  const settings = await getSettings(null);
  const stock = await stockSummary();
  const open = await Purchase.find({ deletedAt: null, $or: [{ status: { $ne: 'Completed' } }, { replacementPending: { $gt: 0 } }, { paymentStatus: { $ne: 'Paid' } }] })
    .populate('supplier', 'name')
    .lean();
  const alerts = [];
  for (const raw of open) {
    const p = decoratePurchase(raw);
    const base = { entityId: p._id, ref: p.purchaseNumber, supplier: p.supplier?.name };
    if (p.paidTotal > EPS && p.status === 'Waiting') {
      alerts.push({ ...base, type: 'paid_not_received', severity: 'warning', title: 'Paid but goods not received', detail: `Rs. ${p.paidTotal} paid, nothing received yet` });
    }
    if (p.overdue) {
      alerts.push({ ...base, type: 'delivery_overdue', severity: 'danger', title: 'Delivery overdue', detail: `${p.outstandingQty} bottles outstanding, expected ${new Date(p.expectedDeliveryDate).toISOString().slice(0, 10)}` });
    }
    if (p.replacementPending > 0) {
      alerts.push({ ...base, type: 'replacement_pending', severity: 'warning', title: 'Replacement pending', detail: `${p.replacementPending} replacement bottles pending from supplier` });
    }
    if (p.balance > EPS && p.paymentStatus === 'Partially Paid') {
      alerts.push({ ...base, type: 'partially_paid', severity: 'info', title: 'Partially paid', detail: `Paid Rs. ${p.paidTotal} of Rs. ${p.totalPayable}` });
    }
    if (p.balance > EPS) {
      alerts.push({ ...base, type: 'pending_balance', severity: 'info', title: 'Pending supplier balance', detail: `Rs. ${p.balance} still to be paid` });
    }
  }
  if (stock.availableStock < settings.lowStockThreshold) {
    alerts.unshift({ type: 'low_stock', severity: 'danger', title: 'Low stock', detail: `${stock.availableStock} bottles available (threshold ${settings.lowStockThreshold})` });
  }
  return alerts;
}

r.get('/alerts', h(async (_req, res) => res.json({ data: await buildAlerts() })));

r.get('/dashboard', h(async (_req, res) => {
  const settings = await getSettings(null);
  const [stock, alerts, openPurchases, orderCounts, damageByReason, profitAgg, recent] = await Promise.all([
    stockSummary(),
    buildAlerts(),
    Purchase.find({ deletedAt: null, status: { $ne: 'Completed' } }).select('orderedQty acceptedQty replacementPending waivedQty status').lean(),
    Order.aggregate([{ $match: { deletedAt: null } }, { $group: { _id: '$status', count: { $sum: 1 } } }]),
    DamageRecord.aggregate([{ $group: { _id: '$reason', quantity: { $sum: '$quantity' }, cost: { $sum: '$cost' } } }, { $sort: { cost: -1 } }]),
    Order.aggregate([
      { $match: { status: 'Delivered', deletedAt: null } },
      {
        $group: {
          _id: null,
          orders: { $sum: 1 },
          sales: { $sum: '$profit.revenue' },
          bottleCost: { $sum: '$profit.bottleCost' },
          printingCost: { $sum: '$profit.printingCost' },
          damageCost: { $sum: '$profit.damageCost' },
          deliveryCost: { $sum: '$profit.deliveryCost' },
          expensesTotal: { $sum: '$profit.expensesTotal' },
          expensesUnpaid: { $sum: { $subtract: [{ $ifNull: ['$expensesTotal', 0] }, { $ifNull: ['$expensePaidTotal', 0] }] } },
          grossProfit: { $sum: '$profit.grossProfit' },
        },
      },
    ]),
    Activity.find().sort({ at: -1 }).limit(15).lean(),
  ]);

  const byStatus = Object.fromEntries(orderCounts.map((o) => [o._id, o.count]));
  const p = profitAgg[0] || { orders: 0, sales: 0, bottleCost: 0, printingCost: 0, damageCost: 0, deliveryCost: 0, expensesTotal: 0, expensesUnpaid: 0, grossProfit: 0 };
  const damageTotals = damageByReason.reduce((t, d) => ({ quantity: t.quantity + d.quantity, cost: round2(t.cost + d.cost) }), { quantity: 0, cost: 0 });

  res.json({
    data: {
      stock,
      lowStock: { threshold: settings.lowStockThreshold, isLow: stock.availableStock < settings.lowStockThreshold },
      openPurchaseOrders: openPurchases.length,
      pendingDeliveries: {
        purchases: openPurchases.filter((x) => x.status !== 'Completed' && outstandingQty(x) + x.replacementPending > 0).length,
        bottles: openPurchases.reduce((s, x) => s + Math.max(0, outstandingQty(x)) + x.replacementPending, 0),
      },
      orders: {
        confirmed: byStatus.Confirmed || 0,
        reserved: byStatus.Reserved || 0,
        inProduction: byStatus.Production || 0,
        completed: (byStatus.Completed || 0) + (byStatus.Delivered || 0),
        delivered: byStatus.Delivered || 0,
      },
      damage: { ...damageTotals, byReason: damageByReason.map((d) => ({ reason: d._id, quantity: d.quantity, cost: round2(d.cost) })) },
      profit: {
        orders: p.orders,
        sales: round2(p.sales),
        bottleCost: round2(p.bottleCost),
        printingCost: round2(p.printingCost),
        damageCost: round2(p.damageCost),
        deliveryCost: round2(p.deliveryCost),
        expensesTotal: round2(p.expensesTotal),
        expensesUnpaid: round2(p.expensesUnpaid),
        grossProfit: round2(p.grossProfit),
        profitPct: p.sales > 0 ? round2((p.grossProfit / p.sales) * 100) : 0,
      },
      alerts,
      recentActivity: recent,
    },
  });
}));

export default r;

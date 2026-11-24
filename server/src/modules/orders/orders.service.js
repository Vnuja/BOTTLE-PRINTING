import { Order, PRINT_TYPES, ORDER_EXPENSE_TYPES } from '../../models/Order.js';
import { Batch } from '../../models/Batch.js';
import { DamageRecord } from '../../models/DamageRecord.js';
import { Activity } from '../../models/Activity.js';
import { getSettings } from '../../models/Setting.js';
import { withTx } from '../../lib/tx.js';
import { nextSeq, fmt } from '../../lib/counter.js';
import { logActivity } from '../../lib/activity.js';
import { round2, EPS } from '../../lib/money.js';
import { notFound, conflict, badRequest, AppError } from '../../lib/errors.js';
import { num, str, date, oid, isOid } from '../../lib/validate.js';
import { orderDeleteBlockers } from '../../core/deleteRules.js';
import { allocateFIFO, sumCost, orderProfit } from '../../core/fifo.js';
import { escapeRegex, pageParams, sortParam } from '../../lib/query.js';

// available = accepted - used - damaged - reserved  (reserved stock is never touched by others)
const AVAILABLE_EXPR = (qty) => ({
  $expr: {
    $gte: [
      {
        $subtract: [
          { $subtract: [{ $subtract: ['$acceptedQty', '$usedQty'] }, '$damagedQty'] },
          '$reservedQty',
        ],
      },
      qty,
    ],
  },
});

async function loadOrder(id, session) {
  oid(id, 'Order id');
  const o = await Order.findOne({ _id: id, deletedAt: null }).session(session);
  if (!o) throw notFound('Order not found');
  return o;
}

function assertStatus(order, expected, action) {
  if (order.status !== expected) {
    throw conflict(`${action} requires status "${expected}" (this order is "${order.status}")`);
  }
}

const batchFilter = (order) => {
  const f = { acceptedQty: { $gt: 0 }, deletedAt: null };
  if (order.bottleType) f.bottleType = order.bottleType;
  return f;
};

// ---------------------------------------------------------------- queries

export async function listOrders(q) {
  const filter = { deletedAt: null };
  if (q.status) filter.status = q.status;
  if (q.printType) filter.printType = q.printType;
  if (q.from || q.to) {
    filter.orderDate = {};
    if (q.from) filter.orderDate.$gte = new Date(q.from);
    if (q.to) filter.orderDate.$lte = new Date(q.to);
  }
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), 'i');
    filter.$or = [{ orderNumber: rx }, { notes: rx }, { externalRef: rx }];
  }
  const { page, limit, skip } = pageParams(q);
  const sort = sortParam(
    q,
    ['orderDate', 'orderNumber', 'quantity', 'sellingPrice', 'printingCost', 'status', 'revenue'],
    ['orderDate', -1],
  );
  const [data, total] = await Promise.all([
    Order.find(filter).sort(sort).skip(skip).limit(limit).populate('bottleType', 'name').lean(),
    Order.countDocuments(filter),
  ]);
  return { data, meta: { total, page, limit } };
}

export async function getOrder(id) {
  oid(id, 'Order id');
  const order = await Order.findOne({ _id: id, deletedAt: null }).populate('bottleType', 'name').lean();
  if (!order) throw notFound('Order not found');
  const [damage, timeline] = await Promise.all([
    DamageRecord.find({ order: id }).sort({ createdAt: 1 }).lean(),
    Activity.find({ entityType: 'order', entityId: id }).sort({ at: 1 }).lean(),
  ]);
  return { ...order, damageRecords: damage, timeline };
}

// --------------------------------------------------------------- commands

export async function createOrder(body, user) {
  const quantity = num(body.quantity, 'Bottle quantity', { min: 1, int: true });
  const sellingPrice = num(body.sellingPrice, 'Selling price per bottle', { min: 0 });
  const printType = str(body.printType, 'Print type', { required: true, oneOf: PRINT_TYPES });
  const orderDate = date(body.orderDate, 'Order date');
  const notes = str(body.notes, 'Notes', { max: 2000 });
  const bottleType = isOid(body.bottleType || '') ? body.bottleType : undefined;
  const externalRef = str(body.externalRef, 'External reference', { max: 100 }) || undefined;
  const reserveNow = body.reserveNow === true || body.reserveNow === 'true';

  const order = await withTx(async (session) => {
    // Printing Cost = Quantity x CURRENT rate; the rate and cost are stored on the order.
    const settings = await getSettings(session);
    const printingRate = settings.printingRates[printType];
    const seq = await nextSeq('order', session);
    const [created] = await Order.create(
      [
        {
          orderNumber: fmt('ORD-', seq),
          orderDate,
          quantity,
          sellingPrice,
          printType,
          printingRate,
          printingCost: round2(quantity * printingRate),
          revenue: round2(quantity * sellingPrice),
          bottleType,
          notes,
          status: 'Confirmed',
          source: externalRef ? 'api' : 'manual',
          externalRef,
          createdBy: user._id,
        },
      ],
      { session },
    );
    await logActivity(
      {
        entityType: 'order',
        entityId: created._id,
        entityRef: created.orderNumber,
        action: 'order.created',
        message: `Order ${created.orderNumber} created: ${quantity} bottles, ${printType} print at Rs. ${printingRate}/bottle (printing cost Rs. ${created.printingCost})`,
        user,
      },
      session,
    );
    return created.toObject();
  });

  // Reservation only happens after the order is confirmed (i.e. after it exists).
  let warning;
  let result = order;
  if (reserveNow) {
    try {
      result = await reserveOrder(order._id, user);
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      warning = `Order created but stock was not reserved: ${err.message}`;
    }
  }
  return { order: result, warning };
}

export async function updateOrderNotes(id, body, user) {
  return withTx(async (session) => {
    const o = await loadOrder(id, session);
    o.notes = str(body.notes, 'Notes', { max: 2000 });
    await o.save({ session });
    await logActivity({ entityType: 'order', entityId: o._id, entityRef: o.orderNumber, action: 'order.updated', message: 'Order notes updated', user }, session);
    return o.toObject();
  });
}

/** FIFO reservation: oldest batch first, only from AVAILABLE stock, all-or-nothing. */
export async function reserveOrder(id, user) {
  return withTx(async (session) => {
    const order = await loadOrder(id, session);
    assertStatus(order, 'Confirmed', 'Reserving stock');

    const batches = await Batch.find(batchFilter(order)).session(session).lean();
    const res = allocateFIFO(batches, order.quantity);
    if (!res.ok) {
      throw conflict(
        `Insufficient available stock: ${order.quantity - res.short} of ${order.quantity} bottles available (short by ${res.short})`,
      );
    }
    for (const a of res.allocations) {
      const r = await Batch.updateOne({ _id: a.batch, ...AVAILABLE_EXPR(a.qty) }, { $inc: { reservedQty: a.qty } }, { session });
      if (r.modifiedCount !== 1) throw conflict('Stock changed while reserving. Please try again.');
    }
    order.allocations = res.allocations;
    order.bottleCost = sumCost(res.allocations);
    order.status = 'Reserved';
    order.reservedAt = new Date();
    await order.save({ session });
    await logActivity(
      {
        entityType: 'order',
        entityId: order._id,
        entityRef: order.orderNumber,
        action: 'order.reserved',
        message: `Reserved ${order.quantity} bottles (FIFO): ${res.allocations.map((a) => `${a.batchNumber} x${a.qty} @ Rs. ${a.unitCost}`).join(', ')}`,
        user,
      },
      session,
    );
    return order.toObject();
  });
}

export async function startProduction(id, user) {
  return withTx(async (session) => {
    const order = await loadOrder(id, session);
    assertStatus(order, 'Reserved', 'Starting production');
    order.status = 'Production';
    order.productionStartedAt = new Date();
    await order.save({ session });
    await logActivity({ entityType: 'order', entityId: order._id, entityRef: order.orderNumber, action: 'production.started', message: 'Production Started', user }, session);
    return order.toObject();
  });
}

/**
 * Damage (during Production, or after Completion until delivery) reduces ONLY available stock (FIFO). Reserved stock and the
 * customer's order quantity are never touched; the loss belongs to the company.
 */
export async function recordDamage(id, body, user) {
  const quantity = num(body.quantity, 'Damaged quantity', { min: 1, int: true });
  const reason = str(body.reason, 'Damage reason', { required: true, max: 500 });

  return withTx(async (session) => {
    const order = await loadOrder(id, session);
    if (!['Production', 'Completed', 'Delivered'].includes(order.status)) {
      throw conflict(`Damage can be recorded once the order is in Production (this order is "${order.status}")`);
    }

    const batches = await Batch.find(batchFilter(order)).session(session).lean();
    const res = allocateFIFO(batches, quantity);
    if (!res.ok) {
      throw conflict(
        `Only ${quantity - res.short} bottles of available stock remain. Production damage cannot reduce reserved stock; receive more stock first.`,
      );
    }
    for (const a of res.allocations) {
      const r = await Batch.updateOne({ _id: a.batch, ...AVAILABLE_EXPR(a.qty) }, { $inc: { damagedQty: a.qty } }, { session });
      if (r.modifiedCount !== 1) throw conflict('Stock changed while recording damage. Please try again.');
    }
    const cost = sumCost(res.allocations);
    await DamageRecord.create(
      [{ order: order._id, orderNumber: order.orderNumber, quantity, reason, allocations: res.allocations, cost, recordedBy: user._id, recordedByName: user.name }],
      { session },
    );
    order.damageQty += quantity;
    order.damageCost = round2(order.damageCost + cost);
    // After delivery the profit is already calculated: it is recalculated and the change is logged.
    const profitBefore = order.status === 'Delivered' ? order.profit.grossProfit : null;
    if (order.status === 'Delivered') order.profit = reprofit(order);
    await order.save({ session });
    await logActivity(
      {
        entityType: 'order',
        entityId: order._id,
        entityRef: order.orderNumber,
        action: 'damage.recorded',
        message: `Damage Recorded: ${quantity} bottles (${reason}), company loss Rs. ${cost}${profitBefore !== null ? `. Profit Rs. ${profitBefore} -> Rs. ${order.profit.grossProfit}` : ''}`,
        user,
      },
      session,
    );
    return order.toObject();
  });
}

/** Production finished: reserved bottles become used stock. */
export async function completeOrder(id, user) {
  return withTx(async (session) => {
    const order = await loadOrder(id, session);
    assertStatus(order, 'Production', 'Completing the order');
    for (const a of order.allocations) {
      const r = await Batch.updateOne(
        { _id: a.batch, reservedQty: { $gte: a.qty } },
        { $inc: { reservedQty: -a.qty, usedQty: a.qty } },
        { session },
      );
      if (r.modifiedCount !== 1) throw conflict(`Reserved stock for ${a.batchNumber} is inconsistent; cannot complete`);
    }
    order.status = 'Completed';
    order.completedAt = new Date();
    await order.save({ session });
    await logActivity({ entityType: 'order', entityId: order._id, entityRef: order.orderNumber, action: 'order.completed', message: 'Production Completed', user }, session);
    return order.toObject();
  });
}

/** Delivery is the only moment profit is calculated. */
export async function deliverOrder(id, body, user) {
  // Delivery cost is entered at the moment of delivery (0 if there was none) and is part of the profit.
  const deliveryCost = round2(num(body?.deliveryCost, 'Delivery cost', { min: 0 }));
  return withTx(async (session) => {
    const order = await loadOrder(id, session);
    assertStatus(order, 'Completed', 'Delivering the order');
    order.profit = orderProfit({
      quantity: order.quantity,
      sellingPrice: order.sellingPrice,
      allocations: order.allocations,
      printingCost: order.printingCost,
      damageCost: order.damageCost,
      deliveryCost,
    });
    order.deliveryCost = deliveryCost;
    order.status = 'Delivered';
    order.deliveredAt = new Date();
    await order.save({ session });
    await logActivity({ entityType: 'order', entityId: order._id, entityRef: order.orderNumber, action: 'order.delivered', message: `Order Delivered (delivery cost Rs. ${deliveryCost})`, user }, session);
    await logActivity(
      {
        entityType: 'order',
        entityId: order._id,
        entityRef: order.orderNumber,
        action: 'profit.calculated',
        message: `Profit Calculated: Rs. ${order.profit.grossProfit} (${order.profit.profitPct}%)`,
        user,
      },
      session,
    );
    return order.toObject();
  });
}

/**
 * Safe delete (archive). Allowed while the order is Confirmed, Reserved or in Production with no
 * damage recorded. Reserved bottles go back to available stock. Completed / Delivered orders and
 * orders with damage records are kept, because their stock use, damage and profit are history.
 */
export async function deleteOrder(id, user) {
  return withTx(async (session) => {
    const order = await loadOrder(id, session);
    const damageRecords = await DamageRecord.countDocuments({ order: order._id }).session(session);
    const blockers = orderDeleteBlockers({ order, damageRecords });
    if (blockers.length) throw conflict(`${order.orderNumber} cannot be deleted: ${blockers.join('; ')}.`);

    let released = 0;
    if (order.status === 'Reserved' || order.status === 'Production') {
      for (const a of order.allocations) {
        const r = await Batch.updateOne({ _id: a.batch, reservedQty: { $gte: a.qty } }, { $inc: { reservedQty: -a.qty } }, { session });
        if (r.modifiedCount !== 1) throw conflict('Stock changed while releasing the reservation. Please try again.');
        released += a.qty;
      }
    }
    await Order.updateOne({ _id: order._id }, { $set: { deletedAt: new Date(), deletedBy: user?.name || 'unknown' } }, { session });
    await logActivity(
      {
        entityType: 'order',
        entityId: order._id,
        entityRef: order.orderNumber,
        action: 'order.deleted',
        message: `Order ${order.orderNumber} deleted (archived)${released ? `; ${released} reserved bottles released back to available stock` : ''}`,
        user,
      },
      session,
    );
    return { _id: order._id, orderNumber: order.orderNumber, released };
  });
}

// ------------------------------------------------- expenses after delivery

function reprofit(order) {
  return orderProfit({
    quantity: order.quantity,
    sellingPrice: order.sellingPrice,
    allocations: order.allocations,
    printingCost: order.printingCost,
    damageCost: order.damageCost,
    deliveryCost: order.deliveryCost || 0,
    otherCosts: order.expensePaidTotal || 0, // cash basis: an expense reduces profit as it is PAID
  });
}

/**
 * An extra cost that appears AFTER delivery (return delivery, compensation, repair...).
 * It is owed from now on and reduces the delivered profit as it is paid (see addOrderExpensePayment).
 */
export async function addOrderExpense(id, body, user) {
  const e = {
    type: str(body.type, 'Expense type', { required: true, oneOf: ORDER_EXPENSE_TYPES }),
    amount: round2(num(body.amount, 'Amount', { min: 0.01 })),
    notes: str(body.notes, 'Notes', { max: 500 }),
    date: date(body.date, 'Date', { required: false }) ?? new Date(),
    addedBy: user?.name,
  };
  return withTx(async (session) => {
    const order = await loadOrder(id, session);
    assertStatus(order, 'Delivered', 'Adding an expense after delivery');
    const before = order.profit.grossProfit;
    order.expenses.push(e);
    order.expensesTotal = round2(order.expenses.reduce((s, x) => s + x.amount, 0));
    order.profit = reprofit(order);
    await order.save({ session });
    await logActivity(
      {
        entityType: 'order',
        entityId: order._id,
        entityRef: order.orderNumber,
        action: 'order.expense.added',
        message: `Expense added after delivery: ${e.type.replace(/_/g, ' ')} Rs. ${e.amount} (unpaid; profit Rs. ${before} -> Rs. ${order.profit.grossProfit}, it reduces profit as it is paid)`,
        user,
      },
      session,
    );
    return order.toObject();
  });
}

export async function deleteOrderExpense(id, expenseId, user) {
  oid(expenseId, 'Expense id');
  return withTx(async (session) => {
    const order = await loadOrder(id, session);
    assertStatus(order, 'Delivered', 'Deleting an order expense');
    const e = order.expenses.id(expenseId);
    if (!e) throw notFound('Expense not found');
    const before = order.profit.grossProfit;
    const removed = { type: e.type, amount: e.amount };
    const newTotal = round2(order.expenses.filter((x) => String(x._id) !== String(expenseId)).reduce((s, x) => s + x.amount, 0));
    if (order.expensePaidTotal > newTotal + EPS) {
      throw conflict(`This expense cannot be deleted: Rs. ${order.expensePaidTotal} has already been paid, which is more than the remaining expenses of Rs. ${newTotal}.`);
    }
    order.expenses.pull({ _id: expenseId });
    order.expensesTotal = newTotal;
    order.profit = reprofit(order);
    await order.save({ session });
    await logActivity(
      {
        entityType: 'order',
        entityId: order._id,
        entityRef: order.orderNumber,
        action: 'order.expense.deleted',
        message: `Expense deleted: ${removed.type.replace(/_/g, ' ')} Rs. ${removed.amount}. Profit Rs. ${before} -> Rs. ${order.profit.grossProfit}`,
        user,
      },
      session,
    );
    return order.toObject();
  });
}

/**
 * Payment for the after-delivery expenses. Same rules as supplier payments: advance / partial / full,
 * never more than the pending balance, and payments are permanent records.
 */
export async function addOrderExpensePayment(id, body, user) {
  const type = str(body.type, 'Payment type', { required: true, oneOf: ['advance', 'partial', 'full'] });
  const amount = round2(num(body.amount, 'Amount', { min: 0.01 }));
  const paymentDate = date(body.paymentDate, 'Payment date');
  const method = str(body.method, 'Payment method', { required: true, max: 60 });
  const reference = str(body.reference, 'Reference number', { max: 100 });
  const notes = str(body.notes, 'Notes', { max: 500 });

  return withTx(async (session) => {
    const order = await loadOrder(id, session);
    assertStatus(order, 'Delivered', 'Paying an expense after delivery');
    const balance = round2(order.expensesTotal - order.expensePaidTotal);
    if (balance <= EPS) throw conflict('There is no unpaid balance on this order\'s expenses');
    if (amount > balance + EPS) throw badRequest(`Amount exceeds the pending balance (Rs. ${balance})`);
    if (type === 'full' && Math.abs(amount - balance) > EPS) {
      throw badRequest(`A full payment must equal the pending balance (Rs. ${balance})`);
    }
    order.expensePayments.push({ type, amount, paymentDate, method, reference, notes, recordedBy: user?.name });
    const profitBefore = order.profit.grossProfit;
    order.expensePaidTotal = round2(order.expensePaidTotal + amount);
    order.profit = reprofit(order); // paid expenses reduce the gross profit
    await order.save({ session });
    await logActivity(
      {
        entityType: 'order',
        entityId: order._id,
        entityRef: order.orderNumber,
        action: 'order.expense.paid',
        message: `Payment for expenses after delivery: Rs. ${amount} (${type}) via ${method}${reference ? ` ref ${reference}` : ''}. Balance Rs. ${round2(order.expensesTotal - order.expensePaidTotal)}. Gross profit Rs. ${profitBefore} -> Rs. ${order.profit.grossProfit}`,
        user,
      },
      session,
    );
    return order.toObject();
  });
}

/** Administrators can remove a payment entered by mistake; the balance goes back up and the removal is logged. */
export async function deleteOrderExpensePayment(id, paymentId, user) {
  oid(paymentId, 'Payment id');
  return withTx(async (session) => {
    const order = await loadOrder(id, session);
    assertStatus(order, 'Delivered', 'Deleting an expense payment');
    const pay = order.expensePayments.id(paymentId);
    if (!pay) throw notFound('Payment not found');
    const removed = { type: pay.type, amount: pay.amount, method: pay.method, reference: pay.reference };
    order.expensePayments.pull({ _id: paymentId });
    const profitBefore = order.profit.grossProfit;
    order.expensePaidTotal = round2(order.expensePayments.reduce((s, x) => s + x.amount, 0));
    order.profit = reprofit(order);
    await order.save({ session });
    await logActivity(
      {
        entityType: 'order',
        entityId: order._id,
        entityRef: order.orderNumber,
        action: 'order.expense.payment.deleted',
        message: `Payment deleted: Rs. ${removed.amount} (${removed.type}) via ${removed.method}${removed.reference ? ` ref ${removed.reference}` : ''}. Balance Rs. ${round2(order.expensesTotal - order.expensePaidTotal)}. Gross profit Rs. ${profitBefore} -> Rs. ${order.profit.grossProfit}`,
        user,
      },
      session,
    );
    return order.toObject();
  });
}

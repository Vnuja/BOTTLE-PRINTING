import mongoose from 'mongoose';
import { Purchase, EXPENSE_TYPES } from '../../models/Purchase.js';
import { Batch } from '../../models/Batch.js';
import { Receipt } from '../../models/Receipt.js';
import { Payment } from '../../models/Payment.js';
import { Supplier } from '../../models/Supplier.js';
import { BottleType } from '../../models/BottleType.js';
import { Activity } from '../../models/Activity.js';
import { Order } from '../../models/Order.js';
import { withTx } from '../../lib/tx.js';
import { nextSeq, fmt } from '../../lib/counter.js';
import { logActivity } from '../../lib/activity.js';
import { round2, round6, EPS } from '../../lib/money.js';
import { notFound, badRequest, conflict } from '../../lib/errors.js';
import { num, str, date, oid, isOid } from '../../lib/validate.js';
import { purchaseDeleteBlockers } from '../../core/deleteRules.js';
import { applyReceipt, derivePaymentStatus, outstandingQty } from '../../core/purchaseState.js';
import { escapeRegex, pageParams, sortParam } from '../../lib/query.js';
import { stockOf } from '../../core/fifo.js';
import { repriceOpenOrders } from '../batches/repricing.js';

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

export function decoratePurchase(p) {
  const outstanding = outstandingQty(p);
  return {
    ...p,
    balance: round2(p.totalPayable - p.paidTotal),
    outstandingQty: outstanding,
    overdue:
      !!p.expectedDeliveryDate &&
      p.status !== 'Completed' &&
      outstanding > 0 &&
      new Date(p.expectedDeliveryDate) < startOfToday(),
  };
}

function parseExpenses(list) {
  if (!Array.isArray(list)) throw badRequest('Expenses must be a list');
  return list.map((e, i) => ({
    type: str(e.type, `Expense ${i + 1} type`, { required: true, oneOf: EXPENSE_TYPES }),
    amount: num(e.amount, `Expense ${i + 1} amount`, { min: 0.01 }),
    notes: str(e.notes, 'Expense notes', { max: 500 }),
    date: date(e.date, 'Expense date', { required: false }) ?? new Date(),
  }));
}

const sumExpenses = (list) => round2(list.reduce((s, e) => s + e.amount, 0));

async function loadPurchase(id, session) {
  oid(id, 'Purchase id');
  const p = await Purchase.findOne({ _id: id, deletedAt: null }).session(session);
  if (!p) throw notFound('Purchase not found');
  return p;
}

// ---------------------------------------------------------------- queries

export async function listPurchases(q) {
  const filter = { deletedAt: null };
  if (q.status) filter.status = q.status;
  if (q.paymentStatus) filter.paymentStatus = q.paymentStatus;
  if (isOid(q.supplier || '')) filter.supplier = q.supplier;
  if (isOid(q.bottleType || '')) filter.bottleType = q.bottleType;
  if (q.from || q.to) {
    filter.purchaseDate = {};
    if (q.from) filter.purchaseDate.$gte = new Date(q.from);
    if (q.to) filter.purchaseDate.$lte = new Date(q.to);
  }
  if (q.q) {
    const rx = new RegExp(escapeRegex(q.q), 'i');
    const suppliers = await Supplier.find({ name: rx }).select('_id').lean();
    filter.$or = [{ purchaseNumber: rx }, { notes: rx }, { supplier: { $in: suppliers.map((s) => s._id) } }];
  }
  const { page, limit, skip } = pageParams(q);
  const sort = sortParam(
    q,
    ['purchaseDate', 'purchaseNumber', 'expectedDeliveryDate', 'totalPayable', 'paidTotal', 'status', 'paymentStatus', 'orderedQty'],
    ['purchaseDate', -1],
  );
  const [rows, total] = await Promise.all([
    Purchase.find(filter)
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .populate('supplier', 'name')
      .populate('bottleType', 'name')
      .lean(),
    Purchase.countDocuments(filter),
  ]);
  return { data: rows.map(decoratePurchase), meta: { total, page, limit } };
}

export async function getPurchase(id) {
  oid(id, 'Purchase id');
  const p = await Purchase.findOne({ _id: id, deletedAt: null })
    .populate('supplier')
    .populate('bottleType', 'name')
    .populate('batch')
    .lean();
  if (!p) throw notFound('Purchase not found');
  const [receipts, payments, timeline] = await Promise.all([
    Receipt.find({ purchase: id }).sort({ receivedDate: 1, createdAt: 1 }).lean(),
    Payment.find({ purchase: id }).sort({ paymentDate: 1, createdAt: 1 }).lean(),
    Activity.find({ entityType: 'purchase', entityId: id }).sort({ at: 1 }).lean(),
  ]);
  if (p.batch) p.batch = { ...p.batch, stock: stockOf(p.batch) };
  return { ...decoratePurchase(p), receipts, payments, timeline };
}

// --------------------------------------------------------------- commands

export async function createPurchase(body, user) {
  const supplierId = oid(body.supplier, 'Supplier');
  const bottleTypeId = oid(body.bottleType, 'Bottle type');
  const data = {
    purchaseDate: date(body.purchaseDate, 'Purchase date'),
    orderedQty: num(body.orderedQty, 'Ordered quantity', { min: 1, int: true }),
    unitPrice: num(body.unitPrice, 'Unit purchase price', { min: 0 }),
    expectedDeliveryDate: date(body.expectedDeliveryDate, 'Expected delivery date', { required: false }),
    notes: str(body.notes, 'Notes', { max: 2000 }),
  };
  const expenses = parseExpenses(body.expenses ?? []);

  return withTx(async (session) => {
    const supplier = await Supplier.findById(supplierId).session(session).lean();
    if (!supplier) throw notFound('Supplier not found');
    const bottleType = await BottleType.findById(bottleTypeId).session(session).lean();
    if (!bottleType) throw notFound('Bottle type not found');

    const poSeq = await nextSeq('purchase', session);
    const batchSeq = await nextSeq('batch', session);
    const purchaseId = new mongoose.Types.ObjectId();
    const batchId = new mongoose.Types.ObjectId();

    // Final Batch Cost = Bottle Cost + Additional Expenses; Unit Cost = Final Batch Cost / Quantity.
    // Expenses added later raise these again (see addExpense); every value is kept in costHistory.
    const bottleCost = round2(data.orderedQty * data.unitPrice);
    const expensesTotal = sumExpenses(expenses);
    const finalCost = round2(bottleCost + expensesTotal);
    const unitCost = round6(finalCost / data.orderedQty);

    await Batch.create(
      [
        {
          _id: batchId,
          batchNumber: fmt('BATCH-', batchSeq, 3),
          seq: batchSeq,
          purchase: purchaseId,
          supplier: supplierId,
          bottleType: bottleTypeId,
          purchaseDate: data.purchaseDate,
          purchasedQty: data.orderedQty,
          bottleCost,
          expensesTotal,
          finalCost,
          unitCost,
          costHistory: [{ reason: 'Purchase created', amount: expensesTotal, expensesTotal, finalCost, unitCost, by: user.name }],
        },
      ],
      { session },
    );

    const [purchase] = await Purchase.create(
      [
        {
          _id: purchaseId,
          purchaseNumber: fmt('PO-', poSeq),
          ...data,
          supplier: supplierId,
          bottleType: bottleTypeId,
          expenses,
          bottleCost,
          expensesTotal,
          totalPayable: finalCost,
          batch: batchId,
          createdBy: user._id,
        },
      ],
      { session },
    );

    await logActivity(
      {
        entityType: 'purchase',
        entityId: purchase._id,
        entityRef: purchase.purchaseNumber,
        action: 'purchase.created',
        message: `Purchase ${purchase.purchaseNumber} created: ${data.orderedQty} ${bottleType.name} from ${supplier.name} (batch unit cost Rs. ${unitCost})`,
        user,
      },
      session,
    );
    return purchase.toObject();
  });
}

export async function updatePurchaseInfo(id, body, user) {
  return withTx(async (session) => {
    const p = await loadPurchase(id, session);
    if (body.expectedDeliveryDate !== undefined) {
      p.expectedDeliveryDate = date(body.expectedDeliveryDate, 'Expected delivery date', { required: false }) ?? null;
    }
    if (body.notes !== undefined) p.notes = str(body.notes, 'Notes', { max: 2000 });
    await p.save({ session });
    await logActivity(
      { entityType: 'purchase', entityId: p._id, entityRef: p.purchaseNumber, action: 'purchase.updated', message: 'Purchase details updated', user },
      session,
    );
    return p.toObject();
  });
}

export async function addExpense(id, body, user) {
  const e = {
    type: str(body.type, 'Expense type', { required: true, oneOf: EXPENSE_TYPES }),
    amount: num(body.amount, 'Amount', { min: 0.01 }),
    notes: str(body.notes, 'Notes', { max: 500 }),
    date: date(body.date, 'Date', { required: false }) ?? new Date(),
  };
  return withTx(async (session) => {
    const p = await loadPurchase(id, session);
    // Every expense is part of the batch cost: it raises the payable amount AND the batch
    // final cost / unit cost (final cost / ordered quantity). Earlier unit costs stay in costHistory.
    p.expenses.push({ ...e, addedBy: user._id });
    p.expensesTotal = sumExpenses(p.expenses);
    p.totalPayable = round2(p.bottleCost + p.expensesTotal);
    p.paymentStatus = derivePaymentStatus(p.totalPayable, p.paidTotal);
    await p.save({ session });

    const batch = await Batch.findById(p.batch).session(session).lean();
    if (!batch) throw notFound('Batch not found for this purchase');
    const finalCost = round2(batch.bottleCost + p.expensesTotal);
    const unitCost = round6(finalCost / batch.purchasedQty);
    await Batch.updateOne(
      { _id: batch._id },
      {
        $set: { expensesTotal: p.expensesTotal, finalCost, unitCost },
        $push: {
          costHistory: {
            at: new Date(),
            reason: `Expense added: ${e.type.replace(/_/g, ' ')}`,
            amount: e.amount,
            expensesTotal: p.expensesTotal,
            finalCost,
            unitCost,
            by: user.name,
          },
        },
      },
      { session },
    );
    // Orders not yet delivered take the new unit cost; delivered orders keep their final profit.
    const recosted = await repriceOpenOrders(batch._id, unitCost, batch.batchNumber, user, session);

    await logActivity(
      {
        entityType: 'purchase',
        entityId: p._id,
        entityRef: p.purchaseNumber,
        action: 'expense.added',
        message: `Expense added: ${e.type.replace(/_/g, ' ')} Rs. ${e.amount}. ${batch.batchNumber} cost is now Rs. ${finalCost}, unit cost Rs. ${unitCost} (was Rs. ${batch.unitCost})${recosted ? `; ${recosted} undelivered order(s) re-costed` : ''}`,
        user,
      },
      session,
    );
    return p.toObject();
  });
}

/**
 * Removes an expense (administrators only, via the route). It is taken out of the batch cost and
 * unit cost exactly as it was added: the change is appended to costHistory and the activity log,
 * undelivered orders are re-costed, delivered orders keep their final profit.
 * Refused if supplier payments already exceed the new (lower) payable amount.
 */
export async function deleteExpense(id, expenseId, user) {
  oid(expenseId, 'Expense id');
  return withTx(async (session) => {
    const p = await loadPurchase(id, session);
    const e = p.expenses.id(expenseId);
    if (!e) throw notFound('Expense not found');
    const removed = { type: e.type, amount: e.amount };

    const expensesTotal = round2(sumExpenses(p.expenses.filter((x) => String(x._id) !== String(expenseId))));
    const totalPayable = round2(p.bottleCost + expensesTotal);
    if (p.paidTotal > totalPayable + EPS) {
      throw conflict(
        `This expense cannot be deleted: Rs. ${p.paidTotal} has already been paid, which is more than the new payable amount of Rs. ${totalPayable}.`,
      );
    }
    p.expenses.pull({ _id: expenseId });
    p.expensesTotal = expensesTotal;
    p.totalPayable = totalPayable;
    p.paymentStatus = derivePaymentStatus(p.totalPayable, p.paidTotal);
    await p.save({ session });

    const batch = await Batch.findById(p.batch).session(session).lean();
    if (!batch) throw notFound('Batch not found for this purchase');
    const finalCost = round2(batch.bottleCost + expensesTotal);
    const unitCost = round6(finalCost / batch.purchasedQty);
    const label = removed.type.replace(/_/g, ' ');
    await Batch.updateOne(
      { _id: batch._id },
      {
        $set: { expensesTotal, finalCost, unitCost },
        $push: {
          costHistory: { at: new Date(), reason: `Expense deleted: ${label}`, amount: -removed.amount, expensesTotal, finalCost, unitCost, by: user.name },
        },
      },
      { session },
    );
    const recosted = await repriceOpenOrders(batch._id, unitCost, batch.batchNumber, user, session);
    await logActivity(
      {
        entityType: 'purchase',
        entityId: p._id,
        entityRef: p.purchaseNumber,
        action: 'expense.deleted',
        message: `Expense deleted: ${label} Rs. ${removed.amount}. ${batch.batchNumber} cost is now Rs. ${finalCost}, unit cost Rs. ${unitCost} (was Rs. ${batch.unitCost})${recosted ? `; ${recosted} undelivered order(s) re-costed` : ''}`,
        user,
      },
      session,
    );
    return p.toObject();
  });
}

/** Administrators can remove a supplier payment entered by mistake; the balance goes back up and the removal is logged. */
export async function deletePayment(id, paymentId, user) {
  oid(paymentId, 'Payment id');
  return withTx(async (session) => {
    const p = await loadPurchase(id, session);
    const pay = await Payment.findOne({ _id: paymentId, purchase: p._id }).session(session);
    if (!pay) throw notFound('Payment not found');
    const removed = { type: pay.type, amount: pay.amount, method: pay.method, reference: pay.reference };
    await pay.deleteOne({ session });
    p.paidTotal = round2(Math.max(0, p.paidTotal - removed.amount));
    p.paymentStatus = derivePaymentStatus(p.totalPayable, p.paidTotal);
    await p.save({ session });
    await logActivity(
      {
        entityType: 'purchase',
        entityId: p._id,
        entityRef: p.purchaseNumber,
        action: 'payment.deleted',
        message: `Payment deleted: Rs. ${removed.amount} (${removed.type}) via ${removed.method}${removed.reference ? ` ref ${removed.reference}` : ''}. Balance Rs. ${round2(p.totalPayable - p.paidTotal)}`,
        user,
      },
      session,
    );
    return p.toObject();
  });
}

export async function addPayment(id, body, user) {
  const type = str(body.type, 'Payment type', { required: true, oneOf: ['advance', 'partial', 'full'] });
  const amount = round2(num(body.amount, 'Amount', { min: 0.01 }));
  const paymentDate = date(body.paymentDate, 'Payment date');
  const method = str(body.method, 'Payment method', { required: true, max: 60 });
  const reference = str(body.reference, 'Reference number', { max: 100 });
  const notes = str(body.notes, 'Notes', { max: 500 });

  return withTx(async (session) => {
    const p = await loadPurchase(id, session);
    const balance = round2(p.totalPayable - p.paidTotal);
    if (balance <= EPS) throw conflict('This purchase is already fully paid');
    if (amount > balance + EPS) throw badRequest(`Amount exceeds the pending balance (Rs. ${balance})`);
    if (type === 'full' && Math.abs(amount - balance) > EPS) {
      throw badRequest(`A full payment must equal the pending balance (Rs. ${balance})`);
    }
    await Payment.create(
      [{ purchase: p._id, type, amount, paymentDate, method, reference, notes, recordedBy: user._id }],
      { session },
    );
    p.paidTotal = round2(p.paidTotal + amount);
    p.paymentStatus = derivePaymentStatus(p.totalPayable, p.paidTotal);
    await p.save({ session });
    await logActivity(
      {
        entityType: 'purchase',
        entityId: p._id,
        entityRef: p.purchaseNumber,
        action: 'payment.added',
        message: `Payment added: Rs. ${amount} (${type}) via ${method}${reference ? ` ref ${reference}` : ''}. Balance Rs. ${round2(p.totalPayable - p.paidTotal)}`,
        user,
      },
      session,
    );
    return p.toObject();
  });
}

export async function addReceipt(id, body, user) {
  const kind = str(body.kind || 'normal', 'Receipt kind', { oneOf: ['normal', 'replacement'] });
  const receivedQty = num(body.receivedQty, 'Received quantity', { min: 1, int: true });
  const rejectedQty = num(body.rejectedQty ?? 0, 'Rejected quantity', { min: 0, int: true });
  const replacementExpected = body.replacementExpected === undefined ? true : body.replacementExpected === true || body.replacementExpected === 'true';
  const receivedDate = date(body.receivedDate, 'Received date');
  const notes = str(body.notes, 'Notes', { max: 500 });

  return withTx(async (session) => {
    const p = await loadPurchase(id, session);
    const wasCompleted = p.status === 'Completed';
    if (wasCompleted) throw conflict('This purchase is already completed');

    const { next, accepted } = applyReceipt(p, { kind, receivedQty, rejectedQty, replacementExpected });
    const { orderedQty: _ordered, ...counters } = next; // orderedQty is immutable
    Object.assign(p, counters);
    if (p.status === 'Completed') p.completedAt = new Date();
    await p.save({ session });

    await Receipt.create(
      [{ purchase: p._id, kind, receivedQty, rejectedQty, acceptedQty: accepted, replacementExpected, receivedDate, notes, recordedBy: user._id }],
      { session },
    );

    // Accepted bottles become stock in this purchase's batch.
    if (accepted > 0) {
      await Batch.updateOne({ _id: p.batch }, { $inc: { acceptedQty: accepted } }, { session });
      await Batch.updateOne({ _id: p.batch, firstReceivedAt: null }, { $set: { firstReceivedAt: receivedDate } }, { session });
    }

    const label = kind === 'replacement' ? 'Replacement Received' : 'Goods Received';
    await logActivity(
      {
        entityType: 'purchase',
        entityId: p._id,
        entityRef: p.purchaseNumber,
        action: kind === 'replacement' ? 'replacement.received' : 'goods.received',
        message: `${label}: ${receivedQty} received, ${rejectedQty} rejected, ${accepted} added to stock${p.replacementPending > 0 ? `; ${p.replacementPending} replacement pending` : ''}`,
        user,
      },
      session,
    );
    if (p.status === 'Completed') {
      await logActivity(
        { entityType: 'purchase', entityId: p._id, entityRef: p.purchaseNumber, action: 'purchase.completed', message: 'Purchase Completed', user },
        session,
      );
    }
    return p.toObject();
  });
}

/**
 * Safe delete (archive). Only a purchase with no money paid, nothing received and no order
 * using its batch can go - otherwise stock, supplier balances and profit would change.
 * The purchase and its batch are hidden everywhere but kept in the database and the log.
 */
export async function deletePurchase(id, user) {
  return withTx(async (session) => {
    const p = await loadPurchase(id, session);
    const [payments, receipts, orders, batch] = await Promise.all([
      Payment.countDocuments({ purchase: p._id }).session(session),
      Receipt.countDocuments({ purchase: p._id }).session(session),
      p.batch ? Order.countDocuments({ 'allocations.batch': p.batch, deletedAt: null }).session(session) : 0,
      p.batch ? Batch.findById(p.batch).session(session).lean() : null,
    ]);
    const blockers = purchaseDeleteBlockers({ purchase: p, payments, receipts, orders, batch });
    if (blockers.length) throw conflict(`${p.purchaseNumber} cannot be deleted: ${blockers.join('; ')}.`);

    const stamp = { deletedAt: new Date(), deletedBy: user?.name || 'unknown' };
    await Purchase.updateOne({ _id: p._id }, { $set: stamp }, { session });
    if (p.batch) await Batch.updateOne({ _id: p.batch }, { $set: stamp }, { session });
    await logActivity(
      { entityType: 'purchase', entityId: p._id, entityRef: p.purchaseNumber, action: 'purchase.deleted', message: `Purchase ${p.purchaseNumber} deleted (archived) with its batch`, user },
      session,
    );
    return { _id: p._id, purchaseNumber: p.purchaseNumber };
  });
}

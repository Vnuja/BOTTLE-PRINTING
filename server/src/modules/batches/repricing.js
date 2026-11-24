import { Order } from '../../models/Order.js';
import { DamageRecord } from '../../models/DamageRecord.js';
import { round2 } from '../../lib/money.js';
import { repriceAllocations, sumCost } from '../../core/fifo.js';
import { logActivity } from '../../lib/activity.js';

/**
 * A batch's unit cost changed (an expense was added). Orders that are NOT yet
 * delivered take bottle cost and damage cost from this batch at the new unit
 * cost, so their eventual profit includes every cost. Delivered orders already
 * have a final profit and are never touched.
 * Returns the number of orders re-costed.
 */
export async function repriceOpenOrders(batchId, unitCost, batchNumber, user, session) {
  const damageOnBatch = await DamageRecord.find({ 'allocations.batch': batchId }).select('order').session(session).lean();
  const damageOrderIds = damageOnBatch.map((d) => d.order);

  const orders = await Order.find({
    status: { $ne: 'Delivered' },
    deletedAt: null,
    $or: [{ 'allocations.batch': batchId }, { _id: { $in: damageOrderIds } }],
  }).session(session);
  if (orders.length === 0) return 0;
  const openIds = orders.map((o) => o._id);

  // 1) damage records of open orders that took bottles from this batch
  const damages = await DamageRecord.find({ order: { $in: openIds } }).session(session);
  for (const d of damages) {
    if (!d.allocations.some((a) => String(a.batch) === String(batchId))) continue;
    d.allocations = repriceAllocations(d.toObject().allocations, batchId, unitCost);
    d.cost = sumCost(d.allocations);
    await d.save({ session });
  }

  // 2) the orders themselves
  for (const o of orders) {
    const before = o.bottleCost;
    o.allocations = repriceAllocations(o.toObject().allocations, batchId, unitCost);
    o.bottleCost = sumCost(o.allocations);
    o.damageCost = round2(damages.filter((d) => String(d.order) === String(o._id)).reduce((s, d) => s + d.cost, 0));
    await o.save({ session });
    await logActivity(
      {
        entityType: 'order',
        entityId: o._id,
        entityRef: o.orderNumber,
        action: 'order.recosted',
        message: `Bottle cost re-calculated because ${batchNumber} unit cost changed to Rs. ${unitCost} (bottle cost Rs. ${before} → Rs. ${o.bottleCost})`,
        user,
      },
      session,
    );
  }
  return orders.length;
}

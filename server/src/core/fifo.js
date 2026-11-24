// Pure business logic - no database access, fully unit tested.
import { round2 } from '../lib/money.js';

/**
 * Stock formulas (per batch):
 *   total     = accepted - used
 *   remaining = total - damaged
 *   available = total - reserved - damaged      (= remaining - reserved)
 */
export function stockOf(b) {
  const accepted = b.acceptedQty || 0;
  const used = b.usedQty || 0;
  const damaged = b.damagedQty || 0;
  const reserved = b.reservedQty || 0;
  const total = accepted - used;
  const remaining = total - damaged;
  const available = remaining - reserved;
  return { total, remaining, available, reserved, used, damaged, accepted };
}

/** Oldest batch first: purchase date, then batch sequence number. */
export function fifoSort(batches) {
  return [...batches].sort(
    (a, b) => new Date(a.purchaseDate) - new Date(b.purchaseDate) || a.seq - b.seq,
  );
}

/**
 * Allocates `qty` bottles from the oldest batches first using only AVAILABLE
 * stock (reserved stock is never touched). Returns { ok, allocations, short }.
 */
export function allocateFIFO(batches, qty) {
  let need = qty;
  const allocations = [];
  for (const b of fifoSort(batches)) {
    if (need <= 0) break;
    const { available } = stockOf(b);
    if (available <= 0) continue;
    const take = Math.min(available, need);
    allocations.push({
      batch: b._id,
      batchNumber: b.batchNumber,
      qty: take,
      unitCost: b.unitCost,
      cost: round2(take * b.unitCost),
    });
    need -= take;
  }
  return need > 0 ? { ok: false, short: need, allocations } : { ok: true, short: 0, allocations };
}

export const sumCost = (allocations) => round2(allocations.reduce((s, a) => s + a.cost, 0));

/** Re-prices the lines of one batch (other batches' lines stay as they are). */
export function repriceAllocations(allocations, batchId, unitCost) {
  return allocations.map((a) =>
    String(a.batch) === String(batchId) ? { ...a, unitCost, cost: round2(a.qty * unitCost) } : a,
  );
}

/** Gross profit - only ever computed when an order is delivered. */
export function orderProfit({ quantity, sellingPrice, allocations, printingCost, damageCost, deliveryCost = 0, otherCosts = 0 }) {
  const revenue = round2(quantity * sellingPrice);
  const bottleCost = sumCost(allocations);
  const grossProfit = round2(revenue - bottleCost - printingCost - damageCost - deliveryCost - otherCosts);
  const profitPct = revenue > 0 ? round2((grossProfit / revenue) * 100) : 0;
  return { revenue, bottleCost, printingCost, damageCost, deliveryCost, expensesTotal: otherCosts, grossProfit, profitPct };
}

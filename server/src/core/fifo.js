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

/** Gross profit - only ever computed when an order is delivered. */
export function orderProfit({ quantity, sellingPrice, allocations, printingCost, damageCost }) {
  const revenue = round2(quantity * sellingPrice);
  const bottleCost = sumCost(allocations);
  const grossProfit = round2(revenue - bottleCost - printingCost - damageCost);
  const profitPct = revenue > 0 ? round2((grossProfit / revenue) * 100) : 0;
  return { revenue, bottleCost, printingCost, damageCost, grossProfit, profitPct };
}

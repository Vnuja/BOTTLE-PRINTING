import test from 'node:test';
import assert from 'node:assert/strict';
import { allocateFIFO, stockOf, orderProfit, fifoSort } from '../src/core/fifo.js';

const batch = (o) => ({ acceptedQty: 0, usedQty: 0, damagedQty: 0, reservedQty: 0, purchaseDate: '2026-01-01', unitCost: 500, ...o });

test('stock formula: Available = Total - Reserved - Damaged', () => {
  const s = stockOf(batch({ acceptedQty: 1000, reservedQty: 300 }));
  assert.equal(s.total, 1000);
  assert.equal(s.available, 700);
  const s2 = stockOf(batch({ acceptedQty: 1000, usedQty: 100, reservedQty: 300, damagedQty: 20 }));
  assert.equal(s2.total, 900);
  assert.equal(s2.remaining, 880);
  assert.equal(s2.available, 580);
});

test('spec example: Batch001=200, Batch002=300, order 250 reserves 200 + 50', () => {
  const batches = [
    batch({ _id: 'b2', seq: 2, batchNumber: 'BATCH-002', acceptedQty: 300, unitCost: 502, purchaseDate: '2026-01-05' }),
    batch({ _id: 'b1', seq: 1, batchNumber: 'BATCH-001', acceptedQty: 200, unitCost: 501, purchaseDate: '2026-01-01' }),
  ];
  const r = allocateFIFO(batches, 250);
  assert.equal(r.ok, true);
  assert.deepEqual(r.allocations.map((a) => [a.batchNumber, a.qty]), [['BATCH-001', 200], ['BATCH-002', 50]]);
  assert.equal(r.allocations[0].cost, 100200);
  assert.equal(r.allocations[1].cost, 25100);
});

test('FIFO never uses reserved stock of another order', () => {
  const batches = [
    batch({ _id: 'b1', seq: 1, batchNumber: 'B1', acceptedQty: 200, reservedQty: 150 }),
    batch({ _id: 'b2', seq: 2, batchNumber: 'B2', acceptedQty: 100, purchaseDate: '2026-02-01' }),
  ];
  const r = allocateFIFO(batches, 120);
  assert.deepEqual(r.allocations.map((a) => [a.batchNumber, a.qty]), [['B1', 50], ['B2', 70]]);
});

test('insufficient stock reports the shortfall and is not ok', () => {
  const r = allocateFIFO([batch({ _id: 'b1', seq: 1, batchNumber: 'B1', acceptedQty: 40 })], 100);
  assert.equal(r.ok, false);
  assert.equal(r.short, 60);
});

test('same purchase date falls back to batch sequence', () => {
  const sorted = fifoSort([batch({ seq: 2, batchNumber: 'B2' }), batch({ seq: 1, batchNumber: 'B1' })]);
  assert.deepEqual(sorted.map((b) => b.batchNumber), ['B1', 'B2']);
});

test('production damage uses only available stock (reserved untouched)', () => {
  // 1000 on hand, 300 reserved for the order in production -> only 700 can be damaged
  const batches = [batch({ _id: 'b1', seq: 1, batchNumber: 'B1', acceptedQty: 1000, reservedQty: 300 })];
  assert.equal(allocateFIFO(batches, 700).ok, true);
  const over = allocateFIFO(batches, 701);
  assert.equal(over.ok, false);
  assert.equal(over.short, 1);
});

test('profit = revenue - FIFO bottle cost - printing - damage', () => {
  const p = orderProfit({
    quantity: 250,
    sellingPrice: 1200,
    allocations: [
      { qty: 200, unitCost: 501, cost: 100200 },
      { qty: 50, unitCost: 502, cost: 25100 },
    ],
    printingCost: 250 * 70,
    damageCost: 1003,
  });
  assert.equal(p.revenue, 300000);
  assert.equal(p.bottleCost, 125300);
  assert.equal(p.printingCost, 17500);
  assert.equal(p.grossProfit, 300000 - 125300 - 17500 - 1003);
  assert.equal(p.profitPct, Math.round(((300000 - 125300 - 17500 - 1003) / 300000) * 10000) / 100);
});

test('re-pricing after a later expense changes only that batch\'s lines and keeps FIFO split', async () => {
  const { repriceAllocations, sumCost } = await import('../src/core/fifo.js');
  const allocs = [
    { batch: 'b1', batchNumber: 'B1', qty: 200, unitCost: 501, cost: 100200 },
    { batch: 'b2', batchNumber: 'B2', qty: 50, unitCost: 502, cost: 25100 },
  ];
  // expense of Rs. 1,000 on a 500-bottle batch B1 (final 250500 + 1000 -> unit 503)
  const finalCost = 250500 + 1000;
  const unit = Math.round((finalCost / 500) * 1e6) / 1e6;
  assert.equal(unit, 503);
  const next = repriceAllocations(allocs, 'b1', unit);
  assert.equal(next[0].unitCost, 503);
  assert.equal(next[0].cost, 100600);
  assert.deepEqual(next[1], allocs[1]); // other batch untouched
  assert.equal(sumCost(next), 100600 + 25100);
  assert.equal(allocs[0].cost, 100200); // input not mutated
});

import { purchaseDeleteBlockers, orderDeleteBlockers } from '../src/core/deleteRules.js';

test('purchase delete is blocked by payments, receipts, stock or orders', () => {
  assert.deepEqual(purchaseDeleteBlockers({ purchase: { paidTotal: 0, receiptCount: 0 } }), []);
  assert.equal(purchaseDeleteBlockers({ purchase: { paidTotal: 100 } }).length, 1);
  assert.equal(purchaseDeleteBlockers({ purchase: { receiptCount: 1 }, receipts: 1, batch: { acceptedQty: 5 } }).length, 2);
  assert.equal(purchaseDeleteBlockers({ purchase: {}, orders: 2 }).length, 1);
});

test('order delete is allowed only before completion and without damage', () => {
  for (const status of ['Confirmed', 'Reserved', 'Production']) assert.deepEqual(orderDeleteBlockers({ order: { status } }), []);
  assert.equal(orderDeleteBlockers({ order: { status: 'Completed' } }).length, 1);
  assert.equal(orderDeleteBlockers({ order: { status: 'Delivered' } }).length, 1);
  assert.equal(orderDeleteBlockers({ order: { status: 'Production' }, damageRecords: 1 }).length, 1);
});

test('delivery cost is deducted from profit', () => {
  const p = orderProfit({ quantity: 100, sellingPrice: 1000, allocations: [{ qty: 100, unitCost: 500, cost: 50000 }], printingCost: 7000, damageCost: 0, deliveryCost: 1500 });
  assert.equal(p.grossProfit, 41500);
  assert.equal(p.deliveryCost, 1500);
  assert.equal(orderProfit({ quantity: 100, sellingPrice: 1000, allocations: [{ qty: 100, unitCost: 500, cost: 50000 }], printingCost: 7000, damageCost: 0 }).grossProfit, 43000);
});

test('expenses after delivery reduce profit', () => {
  const base = { quantity: 100, sellingPrice: 1000, allocations: [{ qty: 100, unitCost: 500, cost: 50000 }], printingCost: 7000, damageCost: 0, deliveryCost: 1500 };
  assert.equal(orderProfit(base).grossProfit, 41500);
  const p = orderProfit({ ...base, otherCosts: 2000 });
  assert.equal(p.grossProfit, 39500);
  assert.equal(p.expensesTotal, 2000);
});

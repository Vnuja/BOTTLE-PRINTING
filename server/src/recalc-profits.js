// One-off: recalculates the profit of Delivered orders that have after-delivery expenses, so that
// only PAID expenses are deducted (orders saved before that rule deducted every expense).
//   npm run recalc-profits
import mongoose from 'mongoose';
import { config } from './config.js';
import { Order } from './models/Order.js';
import { orderProfit } from './core/fifo.js';

await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 10000 });
const orders = await Order.find({ status: 'Delivered', deletedAt: null, 'expenses.0': { $exists: true } });
let changed = 0;
for (const o of orders) {
  const profit = orderProfit({
    quantity: o.quantity,
    sellingPrice: o.sellingPrice,
    allocations: o.allocations,
    printingCost: o.printingCost,
    damageCost: o.damageCost,
    deliveryCost: o.deliveryCost || 0,
    otherCosts: o.expensePaidTotal || 0,
  });
  if (profit.grossProfit !== o.profit?.grossProfit || profit.expensesTotal !== o.profit?.expensesTotal) {
    console.log(`${o.orderNumber}: gross profit ${o.profit?.grossProfit} -> ${profit.grossProfit}`);
    o.profit = profit;
    await o.save();
    changed += 1;
  }
}
console.log(`Checked ${orders.length} order(s), updated ${changed}.`);
await mongoose.disconnect();

// Pure rules for "safe delete". Each returns a list of human-readable reasons the
// record cannot be deleted; an empty list means it can.

export function purchaseDeleteBlockers({ purchase, payments = 0, receipts = 0, orders = 0, batch = null }) {
  const why = [];
  if (payments > 0 || (purchase?.paidTotal ?? 0) > 0) why.push('payments have been recorded (payment records are never deleted)');
  if (receipts > 0 || (purchase?.receiptCount ?? 0) > 0) why.push('goods have been received (receipts are never deleted)');
  if (batch && (batch.acceptedQty > 0 || batch.reservedQty > 0 || batch.usedQty > 0 || batch.damagedQty > 0)) why.push('its batch already holds stock');
  if (orders > 0) why.push(`${orders} order(s) use its batch`);
  return why;
}

export function orderDeleteBlockers({ order, damageRecords = 0 }) {
  const why = [];
  if (order.status === 'Delivered') why.push('it is already delivered (its profit is final)');
  if (order.status === 'Completed') why.push('production is completed (its bottles are already used)');
  if (damageRecords > 0) why.push('damage has been recorded for it (damage records are never deleted)');
  return why;
}

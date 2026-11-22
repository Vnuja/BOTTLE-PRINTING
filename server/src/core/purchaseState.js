// Pure receiving / payment state machine for purchases.
import { badRequest } from '../lib/errors.js';
import { EPS } from '../lib/money.js';

export { EPS };

/** Bottles ordered but not yet delivered, replaced, or written off. */
export const outstandingQty = (p) =>
  p.orderedQty - p.acceptedQty - p.replacementPending - p.waivedQty;

export function receivingStatus(p) {
  if (p.receiptCount === 0) return 'Waiting';
  return outstandingQty(p) === 0 && p.replacementPending === 0 ? 'Completed' : 'Partial';
}

export function derivePaymentStatus(totalPayable, paidTotal) {
  if (paidTotal <= EPS) return totalPayable <= EPS ? 'Paid' : 'Unpaid';
  return paidTotal >= totalPayable - EPS ? 'Paid' : 'Partially Paid';
}

/**
 * Applies one goods receipt to the purchase counters.
 *   kind 'normal'      - first / partial deliveries of the original order
 *   kind 'replacement' - delivery of bottles previously rejected
 * Rejected bottles are either expected back (replacement pending) or written
 * off (waived) when replacementExpected is false.
 */
export function applyReceipt(p, { kind, receivedQty, rejectedQty, replacementExpected }) {
  if (!(receivedQty > 0)) throw badRequest('Received quantity must be greater than zero');
  if (rejectedQty < 0 || rejectedQty > receivedQty) {
    throw badRequest('Rejected quantity cannot be negative or exceed the received quantity');
  }
  const next = {
    receivedQty: p.receivedQty,
    rejectedQty: p.rejectedQty,
    acceptedQty: p.acceptedQty,
    replacementPending: p.replacementPending,
    waivedQty: p.waivedQty,
    receiptCount: p.receiptCount,
    orderedQty: p.orderedQty,
  };

  if (kind === 'replacement') {
    if (p.replacementPending <= 0) throw badRequest('No replacement is pending for this purchase');
    if (receivedQty > p.replacementPending) {
      throw badRequest(
        `Replacement received (${receivedQty}) exceeds the pending replacement (${p.replacementPending})`,
      );
    }
    next.replacementPending -= receivedQty;
  } else {
    const out = outstandingQty(p);
    if (receivedQty > out) {
      throw badRequest(`Received quantity (${receivedQty}) exceeds the outstanding quantity (${out})`);
    }
  }

  next.receivedQty += receivedQty;
  next.rejectedQty += rejectedQty;
  next.acceptedQty += receivedQty - rejectedQty;
  if (replacementExpected) next.replacementPending += rejectedQty;
  else next.waivedQty += rejectedQty;
  next.receiptCount += 1;
  next.status = receivingStatus(next);
  return { next, accepted: receivedQty - rejectedQty };
}

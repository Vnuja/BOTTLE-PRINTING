import test from 'node:test';
import assert from 'node:assert/strict';
import { applyReceipt, derivePaymentStatus, outstandingQty, receivingStatus } from '../src/core/purchaseState.js';
import { round2, round6 } from '../src/lib/money.js';
import { signToken, verifyToken } from '../src/lib/jwt.js';
import { hashPassword, verifyPassword } from '../src/lib/password.js';

const fresh = (o = {}) => ({
  orderedQty: 500, receivedQty: 0, rejectedQty: 0, acceptedQty: 0,
  replacementPending: 0, waivedQty: 0, receiptCount: 0, ...o,
});

test('unit cost = (bottle cost + expenses) / quantity', () => {
  const bottleCost = round2(500 * 480);
  const expenses = round2(1000 + 500);
  const finalCost = round2(bottleCost + expenses);
  assert.equal(finalCost, 241500);
  assert.equal(round6(finalCost / 500), 483);
  assert.equal(round6(150100 / 300), 500.333333);
});

test('status starts Waiting, becomes Partial then Completed', () => {
  let p = fresh();
  assert.equal(receivingStatus(p), 'Waiting');
  let r = applyReceipt(p, { kind: 'normal', receivedQty: 200, rejectedQty: 0, replacementExpected: true });
  p = { ...p, ...r.next };
  assert.equal(p.status, 'Partial');
  assert.equal(r.accepted, 200);
  r = applyReceipt(p, { kind: 'normal', receivedQty: 300, rejectedQty: 0, replacementExpected: true });
  assert.equal(r.next.status, 'Completed');
  assert.equal(r.next.acceptedQty, 500);
});

test('rejected bottles create a pending replacement; replacement completes the purchase', () => {
  let p = fresh();
  let r = applyReceipt(p, { kind: 'normal', receivedQty: 500, rejectedQty: 20, replacementExpected: true });
  p = { ...p, ...r.next };
  assert.equal(p.acceptedQty, 480);
  assert.equal(p.replacementPending, 20);
  assert.equal(p.status, 'Partial');
  assert.equal(outstandingQty(p), 0);

  r = applyReceipt(p, { kind: 'replacement', receivedQty: 20, rejectedQty: 0, replacementExpected: true });
  assert.equal(r.next.acceptedQty, 500);
  assert.equal(r.next.replacementPending, 0);
  assert.equal(r.next.status, 'Completed');
});

test('rejected bottles with no replacement expected are written off and purchase can complete', () => {
  const r = applyReceipt(fresh(), { kind: 'normal', receivedQty: 500, rejectedQty: 10, replacementExpected: false });
  assert.equal(r.next.waivedQty, 10);
  assert.equal(r.next.replacementPending, 0);
  assert.equal(r.next.status, 'Completed');
});

test('cannot over-receive or replace more than pending', () => {
  assert.throws(() => applyReceipt(fresh(), { kind: 'normal', receivedQty: 501, rejectedQty: 0, replacementExpected: true }), /exceeds the outstanding/);
  assert.throws(() => applyReceipt(fresh(), { kind: 'replacement', receivedQty: 5, rejectedQty: 0, replacementExpected: true }), /No replacement is pending/);
  const p = fresh({ acceptedQty: 480, replacementPending: 20, receiptCount: 1 });
  assert.throws(() => applyReceipt(p, { kind: 'replacement', receivedQty: 21, rejectedQty: 0, replacementExpected: true }), /exceeds the pending/);
  assert.throws(() => applyReceipt(fresh(), { kind: 'normal', receivedQty: 10, rejectedQty: 11, replacementExpected: true }), /Rejected quantity/);
});

test('a rejected replacement can be expected again', () => {
  const p = fresh({ acceptedQty: 480, replacementPending: 20, receiptCount: 1 });
  const r = applyReceipt(p, { kind: 'replacement', receivedQty: 20, rejectedQty: 5, replacementExpected: true });
  assert.equal(r.next.acceptedQty, 495);
  assert.equal(r.next.replacementPending, 5);
  assert.equal(r.next.status, 'Partial');
});

test('payment status', () => {
  assert.equal(derivePaymentStatus(1000, 0), 'Unpaid');
  assert.equal(derivePaymentStatus(1000, 400), 'Partially Paid');
  assert.equal(derivePaymentStatus(1000, 1000), 'Paid');
  assert.equal(derivePaymentStatus(1000, 1000), 'Paid');
  assert.equal(derivePaymentStatus(1500, 1000), 'Partially Paid');
});

test('jwt round trip, tampering and expiry', () => {
  const secret = 'x'.repeat(40);
  const t = signToken({ sub: 'abc', role: 'admin' }, secret, 1);
  assert.equal(verifyToken(t, secret).sub, 'abc');
  assert.equal(verifyToken(t, 'y'.repeat(40)), null);
  const [h, b, s] = t.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'abc', role: 'admin', exp: 1 })).toString('base64url');
  assert.equal(verifyToken(`${h}.${forged}.${s}`, secret), null);
  assert.equal(verifyToken(signToken({ sub: 'a' }, secret, -1), secret), null);
});

test('password hashing', async () => {
  const hash = await hashPassword('correct horse');
  assert.equal(await verifyPassword('correct horse', hash), true);
  assert.equal(await verifyPassword('wrong', hash), false);
});

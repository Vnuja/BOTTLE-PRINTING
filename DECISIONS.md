# Decisions & open points (waiting for your approval)

Your business rules were implemented as written. Where the spec was silent or two rules collided, the **most literal reading** was used. Nothing below changes a rule you wrote — but each item is easy to change once you decide.

## A. Interpretations of your spec

| # | Topic | What the app does now |
|---|---|---|
| 1 | Stock formula | Total = accepted − used. Damaged stays inside Total. **Available = Total − Reserved − Damaged**. Remaining = Total − Damaged. |
| 2 | When bottles become "Used" | When production is **Completed** (reserved → used). |
| 3 | Batch creation | A batch is created with the purchase (quantity = ordered quantity). It holds **no stock until goods are received**; only accepted bottles count. |
| 4 | Unit cost | Final batch cost ÷ **ordered** quantity (rejections do not change it). Changes only when an expense is added. |
| 5 | Expenses that appear after the purchase (return transport, replacement delivery) | **Decided by you:** every expense is added to the batch cost and the unit cost (final cost ÷ ordered quantity), and to what you owe the supplier. Each change is appended to the batch's cost history, never overwritten. Orders **not yet delivered** that use that batch are re-costed (bottle cost and damage cost) and logged on their timeline; **delivered** orders keep their final profit. |
| 6 | "Oldest batch" | Earliest purchase date, then batch number. |
| 7 | Reservation | All-or-nothing. If stock is short, the order stays **Confirmed** with a clear message (no partial reservation / backorder). |
| 8 | Production damage | Taken from **available** stock, oldest batch first. If available stock is too low the damage cannot be recorded (reserved stock is never reduced). Damage cost = bottle cost only (not printing). **Decided by you:** damage can also be recorded after production is Completed, and after the order is Delivered (same source, same cost). After delivery the order's profit is recalculated and the change is logged, like expenses after delivery (8c). |
| 8b | Delivery cost | **Decided by you:** entered when marking an order Delivered (0 allowed, required). Profit = sales − FIFO bottle cost − printing − damage − **delivery cost**. It is stored on the order and shown on the dashboard. Delivered orders from before this change count as 0. |
| 8c | Expenses on an order after delivery | **Decided by you:** a Delivered order can receive extra expenses (return delivery, customer compensation, repair / rework, other). An expense is owed from the moment it is added and reduces that order's gross profit **as it is paid** (see 8d). Admins can delete an expense. This is the one case where a delivered order's profit changes. Only Delivered orders take these (before delivery use the delivery cost). |
| 8d | Payments for after-delivery expenses | **Decided by you:** beside the expenses panel, payments (advance / partial / full, method, reference) record what has been paid out for the order's after-delivery expenses. Same rules as supplier payments: never more than the balance, a full payment equals the balance, payments can be deleted by administrators only (decided by you; the balance goes back up and the deletion is logged). An expense that has already been paid for cannot be deleted below the paid amount. **Decided by you:** paid expenses are deducted from the order's gross profit (cash basis). Unpaid expenses are shown but not deducted until they are paid; each payment (or deleted payment) recalculates the profit and logs gross profit before and after. The Profit panel and dashboard show paid and still-unpaid amounts. |
| 9 | Low-stock alert | Your spec had no threshold, so it is a setting (default 100) compared with total available bottles. |
| 10 | Order flow | Only forward: Confirmed → Reserved → Production → Completed → Delivered. No cancel / amend (your spec has none). |
| 11 | Payments | Cannot exceed the pending balance. "Full payment" must equal the balance. Payable = bottle cost + all expenses. |
| 12 | Receiving | Rejected bottles are either "replacement expected" (stays Partial until replaced) or written off. Purchase is **Completed** when nothing is outstanding and no replacement is pending. |
| 13 | Records | Receipts, damage records and the activity log are never edited or deleted. Payments are never edited; only administrators can delete one (see 14). |
| 14 | **Delete (decided by you: safe delete + archive)** | Administrators only, with a confirmation dialog and an activity-log entry. **Purchase / Batch** (deleting a batch deletes its purchase): only if nothing is paid, received or used. **Order**: only while Confirmed, Reserved or in Production with no damage recorded; reserved bottles return to available stock. Completed or Delivered orders and orders with damage are kept. **Supplier / Bottle type**: deleted only if unused, otherwise deactivate. Deleted purchases, batches and orders are archived (hidden from lists, search, dashboard and stock totals, kept in the database). Receipts and damage records have no delete button. **Supplier payments can be deleted by administrators** (decided by you): the balance owed goes back up and the deletion is logged on the purchase timeline. **Expenses can be deleted** (decided by you): the expense leaves the payable amount, batch cost and unit cost, undelivered orders are re-costed, delivered orders keep their profit, and it is logged in the cost history; refused if payments already exceed the new payable amount. |

## B. Additions beyond your spec (needed to run it; remove if you disagree)
- **Login with roles** (Administrator / Operator). Your spec mentions an administrator for printing prices, which needs accounts.
- **Suppliers and Bottle Types** master data (purchase fields reference them).
- **Optional Bottle Type on an order** — if set, FIFO draws only from that type. Blank = any type (exact spec behaviour).
- **`source` / `externalRef` on orders** — your rule 11 (future quotation API) with no schema change later.
- Sequential numbers (PO-0001, ORD-0001, BATCH-001), activity log, global search, versioned `/api/v1`.

## B2. Edge case of decision 5 (please confirm)
An expense added after some bottles were already delivered is spread over the whole batch quantity. The share for bottles already delivered is **not** charged to those orders (their profit is final), so that part is not recovered in any order's profit. Alternatives: charge only the bottles still in stock, or let delivered orders' profit be re-opened. Say which you prefer.

## B3. Damage after delivery (built on your "proceed")
Damage found after an order is **Delivered** now reduces that order's profit, the same way as expenses after delivery. The alternative would be to record it as a separate company loss outside the order's profit. Say if you prefer that.

## C. Gaps from my review that are NOT built (need your decision first)
1. Stock adjustments / physical stock count (loss, theft, found stock).
2. Supplier refunds / credit notes for rejected goods.
3. Amend an order, or cancel one that is already Completed or Delivered (deleting an order before completion is now built and releases its reservation).
4. Partial reservation or backorder when stock is short.
5. Customer name and due date on orders (notes field only for now).
6. Damage that happens before / after printing (wasted print cost).
7. Per-bottle-type low-stock levels.
8. Delivering an order in several parts.

## D. Technical deviations from what I said earlier
- Money is stored as numbers rounded to 2 decimals (unit cost to 6), **not** Decimal128.
- Plain JavaScript, not TypeScript.
- Server tests (21) pass here. The API and UI could not be run in my workspace (no package install / no MongoDB), so **first run on your machine is the first integration test** — tell me about any error and I will fix it.

# Decisions & open points (waiting for your approval)

Your business rules were implemented as written. Where the spec was silent or two rules collided, the **most literal reading** was used. Nothing below changes a rule you wrote — but each item is easy to change once you decide.

## A. Interpretations of your spec

| # | Topic | What the app does now |
|---|---|---|
| 1 | Stock formula | Total = accepted − used. Damaged stays inside Total. **Available = Total − Reserved − Damaged**. Remaining = Total − Damaged. |
| 2 | When bottles become "Used" | When production is **Completed** (reserved → used). |
| 3 | Batch creation | A batch is created with the purchase (quantity = ordered quantity). It holds **no stock until goods are received**; only accepted bottles count. |
| 4 | Unit cost | Final batch cost ÷ **ordered** quantity, frozen at creation (rejections do not change it). |
| 5 | **Conflict:** expenses that appear after the batch exists (return transport, replacement delivery) | Recorded and added to what you owe the supplier, flagged "not in batch cost". The batch cost stays frozen. |
| 6 | "Oldest batch" | Earliest purchase date, then batch number. |
| 7 | Reservation | All-or-nothing. If stock is short, the order stays **Confirmed** with a clear message (no partial reservation / backorder). |
| 8 | Production damage | Taken from **available** stock, oldest batch first. If available stock is too low the damage cannot be recorded (reserved stock is never reduced). Damage cost = bottle cost only (not printing). |
| 9 | Low-stock alert | Your spec had no threshold, so it is a setting (default 100) compared with total available bottles. |
| 10 | Order flow | Only forward: Confirmed → Reserved → Production → Completed → Delivered. No cancel / amend (your spec has none). |
| 11 | Payments | Cannot exceed the pending balance. "Full payment" must equal the balance. Payable = bottle cost + all expenses. |
| 12 | Receiving | Rejected bottles are either "replacement expected" (stays Partial until replaced) or written off. Purchase is **Completed** when nothing is outstanding and no replacement is pending. |
| 13 | Records | Payments, receipts, damage and activity are never edited or deleted. |

## B. Additions beyond your spec (needed to run it; remove if you disagree)
- **Login with roles** (Administrator / Operator). Your spec mentions an administrator for printing prices, which needs accounts.
- **Suppliers and Bottle Types** master data (purchase fields reference them).
- **Optional Bottle Type on an order** — if set, FIFO draws only from that type. Blank = any type (exact spec behaviour).
- **`source` / `externalRef` on orders** — your rule 11 (future quotation API) with no schema change later.
- Sequential numbers (PO-0001, ORD-0001, BATCH-001), activity log, global search, versioned `/api/v1`.

## C. Gaps from my review that are NOT built (need your decision first)
1. Stock adjustments / physical stock count (loss, theft, found stock).
2. Supplier refunds / credit notes for rejected goods.
3. Cancel / amend an order and release its reservation.
4. Partial reservation or backorder when stock is short.
5. Customer name and due date on orders (notes field only for now).
6. Damage that happens before / after printing (wasted print cost).
7. Per-bottle-type low-stock levels.
8. Delivering an order in several parts.

## D. Technical deviations from what I said earlier
- Money is stored as numbers rounded to 2 decimals (unit cost to 6), **not** Decimal128.
- Plain JavaScript, not TypeScript.
- Server tests (16) pass here. The API and UI could not be run in my workspace (no package install / no MongoDB), so **first run on your machine is the first integration test** — tell me about any error and I will fix it.

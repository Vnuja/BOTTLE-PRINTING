# ONEFINE — Bottle Inventory & Production Management (Module 01)

Stack: **Vite + React** (client) · **Express** (API) · **MongoDB** (Mongoose). Plain JavaScript (ES modules).

```
server/   Express API   (src/core = pure business rules, src/modules = feature modules)
client/   Vite React UI (dark/light theme, global search, sortable tables)
```

## 1. Requirements
- Node.js 20.6 or newer
- MongoDB **as a replica set** (needed for transactions). Easiest: a free **MongoDB Atlas** cluster (replica set by default).
  Local alternative: `mongod --replSet rs0 --dbpath <folder>` then once, in `mongosh`: `rs.initiate()`.

## 2. First run
```bash
# API
cd server
npm install
cp .env.example .env        # Windows: copy .env.example .env   — then edit .env
#   set MONGODB_URI, JWT_SECRET (32+ chars), ADMIN_EMAIL, ADMIN_PASSWORD (8+ chars)
npm test                    # 16 business-rule tests (no database needed)
npm run dev                 # http://localhost:4000/api/v1  (creates the admin on first start)

# UI (second terminal)
cd client
npm install
npm run dev                 # http://localhost:5173
```
Sign in with the ADMIN_EMAIL / ADMIN_PASSWORD you put in `.env`.

Development only: if you cannot run a replica set yet, set `USE_TRANSACTIONS=false` in `.env`. Reservations are then **not atomic** — never do this in production.

## 3. Using it (first-time order of work)
1. **Suppliers & Types** → add suppliers and bottle types.
2. **Settings** (admin) → check printing prices (50 / 70 / 105) and the low-stock threshold.
3. **Purchases** → New purchase (creates the PO *and* its FIFO batch with a frozen unit cost). Record payments and **Receive goods** on the purchase page; accepted bottles become stock.
4. **Production orders** → New order → Reserve (FIFO) → Start production → Record damage → Complete → Delivered (profit is calculated here).
5. **Dashboard** shows stock, value, alerts, damage, profit and recent activity.

## 4. API (all under `/api/v1`, `Authorization: Bearer <token>`)
| Area | Endpoints |
|---|---|
| Auth | `POST /auth/login`, `GET /auth/me`, `GET/POST/PATCH /auth/users` (admin) |
| Settings | `GET /settings`, `PUT /settings` (admin) |
| Master data | `GET/POST/PUT /suppliers`, `GET/POST/PUT /bottle-types` |
| Purchases | `GET/POST /purchases`, `GET/PATCH /purchases/:id`, `POST /purchases/:id/expenses`, `/payments`, `/receipts` |
| Batches | `GET /batches`, `GET /batches/:id` |
| Orders | `GET/POST /orders`, `GET/PATCH /orders/:id`, `POST /orders/:id/reserve`, `/start-production`, `/damage`, `/complete`, `/deliver` |
| Insight | `GET /dashboard`, `GET /alerts`, `GET /search?q=`, `GET /activity` |

Orders accept an optional `externalRef` so the quotation system can create orders through this API later without any schema change.

## 5. Where the business rules live
| Rule | Enforced in |
|---|---|
| Batch identity + bottle cost immutable; unit cost changes only via expenses, with history | `server/src/models/Batch.js`, `addExpense` in `purchases.service.js`, `batches/repricing.js` |
| FIFO reservation / costing, stock formulas, profit | `server/src/core/fifo.js` (unit tested) |
| Receiving, replacements, payment status | `server/src/core/purchaseState.js` (unit tested) |
| Reservation, damage (available stock only), completion, delivery | `server/src/modules/orders/orders.service.js` (MongoDB transactions) |
| Order quantity / printing cost frozen | `server/src/models/Order.js` (`immutable` fields) |
| Printing rates editable, snapshotted per order | `Setting` model + `createOrder` |

See **DECISIONS.md** for every interpretation I made and what is waiting for your approval.

## 6. Deploying to Vercel (two projects from the same repo)

**Backend project** — Root Directory: `server`
Environment variables: `MONGODB_URI`, `JWT_SECRET` (32+ chars), `CLIENT_ORIGIN` (the frontend URL, e.g. `https://bottle-onefine.vercel.app`, no trailing slash), optional `JWT_EXPIRES_HOURS`.
MongoDB Atlas -> Network Access must allow Vercel (Vercel has no fixed IPs, so `0.0.0.0/0`; keep the database password strong).
Run `npm run seed` ONCE on your PC with the production `MONGODB_URI` in `server/.env` (creates collections, indexes and the first admin). Serverless starts do not do this.
Check: `https://<backend>/api/v1/health` -> `{"ok":true,"db":true}`.

**Frontend project** — Root Directory: `client`
Environment variable (build time): `VITE_API_URL=https://<backend>/api/v1`  — then **Redeploy** (Vite reads it while building).

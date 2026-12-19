# Modern POS System

A complete, production-oriented Point of Sale system built with **Next.js 15 (App Router)**, **TypeScript**, **Prisma** and **SQLite**, with a real REST API, JWT cookie authentication, server-side RBAC, and a fast keyboard-friendly POS screen.

## Stack

| Concern        | Choice                                              |
| -------------- | --------------------------------------------------- |
| Framework      | Next.js 15 (App Router) + React 19 + TypeScript      |
| Database       | SQLite via Prisma ORM (portable to PostgreSQL)      |
| Auth           | JWT in HttpOnly cookie (`jose`) + bcrypt passwords   |
| Authorization  | Server-side RBAC (`module.action` permissions)       |
| Validation     | Zod at every API boundary                            |
| UI             | Tailwind CSS + lucide-react icons                    |
| Tests          | Vitest                                               |
| Money          | Integer minor units (cents) — never floating point   |

## Features

Authentication & RBAC · Dashboard · Products & variants (SKU/barcode) · Categories · Inventory & stock movements · Suppliers · Purchases & receiving · Customers · Customer credit (udhar) & payment history · POS billing · Barcode lookup · Cart & discounts · Tax · Split payments · Receipts · Sales history · Orders management & fulfillment history · Returns & refunds · Expenses · Reports & analytics · Low-stock alerts · Multi-branch · Audit logs.

## Getting started

```bash
# 1. Install dependencies (dev dependencies included)
npm install --include=dev

# 2. Configure environment
#    Copy .env.example to .env, then set a strong JWT_SECRET and unique
#    seed admin credentials. Never commit .env or production secrets.

# 3. Create the database and apply migrations
npm run db:migrate

# 4. Seed system essentials (permissions, roles, admin, default branch, tax)
npm run db:seed

# 5. Run
npm run dev      # development  -> http://localhost:3000
npm run build && npm start   # production
```

Sign in with the `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` from your `.env`.

> The seed creates **only system essentials** — no demo products, customers or sales.

### Encrypted database backups

Before deploying schema updates, create and verify a backup. The backup command uses SQLite's online backup API to take a consistent snapshot, then encrypts it with AES-256-GCM. It does not reset or modify the source database.

The backup command requires Node.js 22.16 or newer for its built-in SQLite online backup API. Set `POS_BACKUP_KEY` to a securely generated 32-byte key encoded as 64 hexadecimal characters, and keep that key in a secret manager separate from the backups. For example, generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` and add it to the server environment. Never commit the key or backup files.

```bash
npm run db:backup
npm run db:deploy
```

Encrypted backups are written to the ignored `backups/` directory by default. Set `POS_BACKUP_DIR` to use a protected location on a separate disk or backup service. Schedule `npm run db:backup` regularly, monitor failures, and periodically test recovery using the matching key. Without `POS_BACKUP_KEY`, the command fails without creating a backup.

To verify or recover a backup, restore it to a **new, non-existent file** first. The restore command never overwrites a database:

```bash
npm run db:restore -- backups/<backup-file>.posbackup prisma/recovered.db
```

Check the recovered file before changing `DATABASE_URL`; keep the original database untouched until recovery has been verified. Keep the encryption key separate from the backup destination.

Product images and business logos are stored as files under `public/uploads/`, not inside SQLite. Include `public/uploads/` in your file backups and mount persistent storage there in production deployments; database backups alone do not include uploaded images or logos.

POS Settings lets branch managers set the printed business name, phone, address, and logo. Logo uploads accept PNG, JPEG, or WebP files up to 1 MB. Receipts use a compact 80 mm thermal-printer layout and can also be saved as PDF through the browser print dialog. The POS caches the current branch identity and logo with its offline catalog so locally queued bills can be printed offline.

Sales now preserve a nullable unit-cost snapshot. The migration that adds it is additive and leaves prior transactions unchanged; deploy it with `npm run db:deploy` after taking a backup. Historical rows without a saved cost continue using current item cost as a clearly labeled estimate in profit reports.

### Customer credit

Credit invoices are completed sales that require a registered customer and can be paid in partial or full installments from **Customer Credit**. Each collection is recorded as an idempotent payment with its own printable receipt; the ledger shows invoice, due date, collected amount, balance, and payment history. Returns on credit invoices reduce the outstanding balance first, and only any excess is recorded as a cash/card refund. Credit checkout requires an online connection; queued offline sales keep their existing behavior and are not silently treated as credit.

The customer-credit migration adds nullable/defaulted fields to existing tables and preserves existing transaction rows. Take and verify an encrypted database backup before deploying it with `npm run db:deploy`.

### Orders

Completed POS bills automatically appear in **Orders** with a separate fulfillment status, initially **Pending**. Staff can search by order reference, customer, or phone; filter by status and date; open order details; and update statuses through Confirmed, Processing, Ready, Out for Delivery, Delivered, Completed, or Cancelled. Each status change is timestamped and attributed to the staff member. Fulfillment updates do not change sale payments, inventory, or refunds. The additive migration marks historical paid sales as Completed and voided sales as Cancelled, and adds order view/update permissions to existing roles that can already view/create sales.

## Online and offline POS

Open the POS while signed in and connected to prepare this browser for offline checkout. The POS saves a snapshot of up to 5,000 active variants, categories, customers, and the signed-in user's branch context in IndexedDB. The app shell is cached by a service worker.

When the connection is unavailable, checkout continues from the saved catalog and completed sales are queued on that device. Pending sales sync automatically when the browser comes back online; use **Sync now** to retry manually. Each checkout has a unique request ID so a retry cannot create a duplicate sale. If stock changed while offline, the sale still syncs and is marked **Stock review**; inventory can temporarily go negative until staff reconcile it.

Offline checkout is available only after an online sign-in on that device. Pending sales and the cached catalog remain in that browser and are not shared with other devices. Use a trusted, access-controlled POS device; clear browser site data only after pending sales have synced. Signed price and tax snapshots preserve the checkout amount during sync, while the server verifies that snapshots belong to the signed-in user and branch.

## Returns and refunds

From **Returns & Refunds**, search by sale invoice, product SKU, or scanned barcode. Select a completed sale, enter full or partial item quantities, and the server calculates the refund from the original sale-line amounts, including discounts and tax. Refunds can be recorded as cash or card; returned tracked items are restocked with an inventory movement unless restocking is unchecked. Duplicate request retries are idempotent, and return quantities and refund totals cannot exceed the amount sold. Each refund is saved with its method, items, reason, operator, and branch; history links to a printable receipt. Sales, refund, tax, and restocked-cost figures are reflected in reports.

## Scripts

| Script              | Purpose                                   |
| ------------------- | ----------------------------------------- |
| `npm run dev`       | Start the dev server                      |
| `npm run build`     | `prisma generate` + production build      |
| `npm start`         | Start the production server               |
| `npm run typecheck` | TypeScript, no emit                       |
| `npm test`          | Run the Vitest suite                      |
| `npm run db:migrate`| Create/apply migrations (dev)             |
| `npm run db:deploy` | Apply migrations (production)             |
| `npm run db:backup`   | Create an encrypted SQLite snapshot |
| `npm run db:restore`  | Restore an encrypted backup to a new SQLite file |
| `npm run db:seed`   | Seed system essentials                    |
| `npm run db:reset`  | Reset the database and re-seed            |

## Architecture

```
prisma/
  schema.prisma          # data model
  migrations/            # migration history
  seed.ts                # system-essential seed
src/
  middleware.ts          # edge auth gate (JWT verify)
  lib/
    db.ts                # Prisma client singleton
    auth.ts              # password hashing, sessions, current user
    jwt.ts               # edge-safe JWT sign/verify
    rbac.ts              # permission catalog, role presets, checks
    api.ts               # withAuth wrapper, error handling, pagination, branch scoping
    validation.ts        # Zod schemas
    pos.ts               # pure cart/tax/discount/payment math (tested)
    offline.ts           # IndexedDB catalog cache and retryable offline sales
    money.ts             # integer-cent conversions
    audit.ts             # audit logging
    reports.ts           # date range + bucketing helpers
  app/
    (app)/               # authenticated pages (sidebar shell)
    api/                 # REST route handlers
  components/            # UI primitives, shell, tables, toasts, service worker registration
tests/                   # Vitest specs
```

### Security notes

- Passwords are hashed with bcrypt; hashes are never returned by any endpoint.
- Sessions are signed JWTs in `HttpOnly`, `SameSite=Lax`, `Secure` (in production) cookies.
- Every protected route is guarded by `withAuth(permission, handler)`; permissions are enforced server-side.
- Prices, tax and totals are **always recomputed on the server** from database values — client prices are never trusted.
- All stock changes run in Prisma transactions together with an immutable `StockMovement` record.
- Branch scoping prevents cross-branch access for non-privileged roles.
- All monetary values are integer cents.

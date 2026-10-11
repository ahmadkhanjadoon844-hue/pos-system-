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

Authentication & RBAC · Dashboard · Products & variants (SKU/barcode) · Categories · Inventory & stock movements · Suppliers · Purchases & receiving · Customers · POS billing · Barcode lookup · Cart & discounts · Tax · Split payments · Receipts · Sales history · Returns & refunds · Expenses · Reports & analytics · Low-stock alerts · Multi-branch · Audit logs.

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
    money.ts             # integer-cent conversions
    audit.ts             # audit logging
    reports.ts           # date range + bucketing helpers
  app/
    (app)/               # authenticated pages (sidebar shell)
    api/                 # REST route handlers
  components/            # UI primitives, shell, tables, toasts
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

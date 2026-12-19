import { DatabaseSync } from "node:sqlite";
import { isAbsolute, resolve } from "node:path";
import { loadEnvConfig } from "@next/env";
import pg from "pg";

loadEnvConfig(process.cwd());

const { Client } = pg;

const CORE_TABLES = [
  "Branch", "User", "Role", "Permission", "RolePermission",
  "Category", "TaxRate", "Product", "ProductVariant",
  "InventoryItem", "StockMovement", "Customer", "Supplier",
  "Purchase", "PurchaseItem", "Sale", "SaleItem", "Payment",
  "Return", "ReturnItem", "Expense", "AuditLog",
  "StockTransfer", "StockTransferItem", "InventoryBatch",
  "CashRegisterSession", "SupplierPayment", "Subscription",
] as const;

const TOTAL_CHECKS = [
  { label: "Sale.total", table: "Sale", column: "total" },
  { label: "Sale.paidTotal", table: "Sale", column: "paidTotal" },
  { label: "Purchase.total", table: "Purchase", column: "total" },
  { label: "Expense.amount", table: "Expense", column: "amount" },
  { label: "Payment.amount", table: "Payment", column: "amount" },
  { label: "Return.total", table: "Return", column: "total" },
  { label: "InventoryItem.quantity", table: "InventoryItem", column: "quantity" },
] as const;

function sqlitePath(): string {
  const value = process.env.SQLITE_DATABASE_URL ?? process.env.DATABASE_URL;
  const match = value?.match(/^file:(.+?)(?:\?.*)?$/);
  if (!match) throw new Error("SQLITE_DATABASE_URL or DATABASE_URL must be a file: SQLite URL");
  let path = decodeURIComponent(match[1]);
  if (process.platform === "win32" && /^\/[A-Za-z]:[\\/]/.test(path)) path = path.slice(1);
  return isAbsolute(path) ? path : resolve(process.cwd(), "prisma", path);
}

function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function sqliteCount(db: DatabaseSync, table: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${quoteIdentifier(table)}`).get() as { count: number };
  return Number(row.count);
}

function sqliteSum(db: DatabaseSync, table: string, column: string): number {
  const row = db.prepare(
    `SELECT COALESCE(SUM(${quoteIdentifier(column)}), 0) AS total FROM ${quoteIdentifier(table)}`,
  ).get() as { total: number };
  return Number(row.total);
}

async function main(): Promise<void> {
  if (!process.env.POSTGRESQL_DATABASE_URL) throw new Error("POSTGRESQL_DATABASE_URL is required");
  const source = new DatabaseSync(sqlitePath(), { readOnly: true });
  const target = new Client({
    connectionString: process.env.POSTGRESQL_DATABASE_URL,
    ssl: process.env.POSTGRESQL_SSL?.toLowerCase() === "true" ? { rejectUnauthorized: false } : undefined,
  });

  const mismatches: string[] = [];
  try {
    await target.connect();

    for (const table of CORE_TABLES) {
      const sourceCount = sqliteCount(source, table);
      const result = await target.query(
        `SELECT COUNT(*)::bigint AS count FROM ${quoteIdentifier(table)}`,
      );
      const targetCount = Number(result.rows[0].count);
      if (sourceCount !== targetCount) mismatches.push(`${table} count: SQLite=${sourceCount}, PostgreSQL=${targetCount}`);
    }

    for (const check of TOTAL_CHECKS) {
      const sourceTotal = sqliteSum(source, check.table, check.column);
      const result = await target.query(
        `SELECT COALESCE(SUM(${quoteIdentifier(check.column)}), 0) AS total FROM ${quoteIdentifier(check.table)}`,
      );
      const targetTotal = Number(result.rows[0].total);
      if (Math.abs(sourceTotal - targetTotal) > 0.000001) {
        mismatches.push(`${check.label}: SQLite=${sourceTotal}, PostgreSQL=${targetTotal}`);
      }
    }

    if (mismatches.length > 0) {
      throw new Error(`Migration verification failed:\n${mismatches.join("\n")}`);
    }
    console.log(`Migration verification passed (${CORE_TABLES.length} core tables and ${TOTAL_CHECKS.length} required totals).`);
  } finally {
    await target.end();
    source.close();
  }
}

main().catch((error: unknown) => {
  console.error("Migration verification failed:", error);
  process.exitCode = 1;
});

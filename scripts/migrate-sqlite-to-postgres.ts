import { DatabaseSync } from "node:sqlite";
import { isAbsolute, resolve } from "node:path";
import { loadEnvConfig } from "@next/env";
import pg from "pg";

loadEnvConfig(process.cwd());

const { Client } = pg;

const TABLES = [
  "Branch", "Permission", "Role", "User", "RolePermission",
  "Category", "TaxRate", "Product", "ProductVariant",
  "Customer", "Supplier", "Subscription", "LoginAttempt",
  "InventoryItem", "StockMovement", "Purchase", "PurchaseItem",
  "Sale", "OrderStatusHistory", "SaleItem", "Payment",
  "Return", "ReturnItem", "Expense", "AuditLog",
  "StockTransfer", "StockTransferItem", "InventoryBatch",
  "Attendance", "Shift", "CashReconciliation", "CashRegisterSession",
  "SupplierPayment",
] as const;

const BOOLEAN_COLUMNS: Record<string, Set<string>> = {
  Branch: new Set(["isActive"]),
  Role: new Set(["isSystem"]),
  User: new Set(["isActive"]),
  Category: new Set(["isActive"]),
  TaxRate: new Set(["isDefault", "isActive"]),
  Product: new Set(["trackInventory", "isActive"]),
  ProductVariant: new Set(["isActive"]),
  Supplier: new Set(["isActive"]),
  Sale: new Set(["syncReviewRequired"]),
  ReturnItem: new Set(["restock"]),
  Customer: new Set(["isActive"]),
};

function sqlitePath(): string {
  const value = process.env.SQLITE_DATABASE_URL ?? process.env.DATABASE_URL;
  const match = value?.match(/^file:(.+?)(?:\?.*)?$/);
  if (!match) throw new Error("SQLITE_DATABASE_URL or DATABASE_URL must be a file: SQLite URL");
  let path = decodeURIComponent(match[1]);
  if (process.platform === "win32" && /^\/[A-Za-z]:[\\/]/.test(path)) path = path.slice(1);
  return isAbsolute(path) ? path : resolve(process.cwd(), "prisma", path);
}

function postgresUrl(): string {
  const value = process.env.POSTGRESQL_DATABASE_URL;
  if (!value || !/^postgres(?:ql)?:\/\//i.test(value)) {
    throw new Error("POSTGRESQL_DATABASE_URL must be set to a PostgreSQL URL");
  }
  return value;
}

function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

function sqliteCount(db: DatabaseSync, table: string): number {
  const row = db.prepare(`SELECT COUNT(*) AS count FROM ${quoteIdentifier(table)}`).get() as { count: number };
  return Number(row.count);
}

async function main(): Promise<void> {
  const source = new DatabaseSync(sqlitePath(), { readOnly: true });
  const pg = new Client({
    connectionString: postgresUrl(),
    ssl: process.env.POSTGRESQL_SSL?.toLowerCase() === "true" ? { rejectUnauthorized: false } : undefined,
  });

  try {
    await pg.connect();
    await pg.query("BEGIN");

    for (const table of TABLES) {
      const result = await pg.query(`SELECT COUNT(*)::bigint AS count FROM ${quoteIdentifier(table)}`);
      if (Number(result.rows[0].count) !== 0) {
        throw new Error(`Refusing to import: PostgreSQL table ${table} is not empty`);
      }
    }

    for (const table of TABLES) {
      const rows = source.prepare(`SELECT * FROM ${quoteIdentifier(table)}`).all() as Record<string, unknown>[];
      if (rows.length === 0) continue;

      const columns = Object.keys(rows[0]);
      const boolColumns = BOOLEAN_COLUMNS[table] ?? new Set<string>();
      const columnSql = columns.map(quoteIdentifier).join(", ");
      const placeholders = columns.map((_, index) => `$${index + 1}`).join(", ");
      const insert = `INSERT INTO ${quoteIdentifier(table)} (${columnSql}) VALUES (${placeholders})`;

      for (const row of rows) {
        const values = columns.map((column) => {
          const value = row[column];
          if (value === null || value === undefined) return null;
          if (boolColumns.has(column)) {
            return value === true || value === 1 || value === "1";
          }
          return value;
        });
        await pg.query(insert, values);
      }
    }

    const mismatches: string[] = [];
    for (const table of TABLES) {
      const sourceCount = sqliteCount(source, table);
      const targetResult = await pg.query(`SELECT COUNT(*)::bigint AS count FROM ${quoteIdentifier(table)}`);
      const targetCount = Number(targetResult.rows[0].count);
      if (sourceCount !== targetCount) {
        mismatches.push(`${table}: SQLite=${sourceCount}, PostgreSQL=${targetCount}`);
      }
    }
    if (mismatches.length > 0) {
      throw new Error(`Row-count mismatch; rolling back:\n${mismatches.join("\n")}`);
    }

    await pg.query("COMMIT");
    console.log(`PostgreSQL import committed successfully (${TABLES.length} application tables checked).`);
  } catch (error) {
    try {
      await pg.query("ROLLBACK");
    } catch {
      // Preserve the original import error.
    }
    throw error;
  } finally {
    await pg.end();
    source.close();
  }
}

main().catch((error: unknown) => {
  console.error("SQLite to PostgreSQL migration failed:", error);
  process.exitCode = 1;
});

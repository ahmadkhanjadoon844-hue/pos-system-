import { createDecipheriv } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, rm } from "node:fs/promises";
import { basename, resolve } from "node:path";
import { once } from "node:events";
import { pipeline } from "node:stream/promises";
import { loadEnvConfig } from "@next/env";
import { PrismaClient } from "@prisma/client";
import { getBackupEncryptionKey, BACKUP_MAGIC } from "./backup-crypto";

loadEnvConfig(process.cwd());

async function restoreBackup(): Promise<void> {
  const [inputArg, outputArg] = process.argv.slice(2);
  if (!inputArg || !outputArg) {
    throw new Error("Usage: npm run db:restore -- <encrypted-backup> <new-sqlite-file>");
  }

  const backupPath = resolve(inputArg);
  const databasePath = resolve(outputArg);
  if (backupPath === databasePath) throw new Error("Backup and restore paths must be different");

  const key = getBackupEncryptionKey();
  const backup = await open(backupPath, "r");
  let outputCreated = false;
  try {
    const { size } = await backup.stat();
    const header = Buffer.alloc(BACKUP_MAGIC.length + 12);
    const tag = Buffer.alloc(16);
    if (size <= header.length + tag.length) throw new Error("Backup file is incomplete");

    await backup.read(header, 0, header.length, 0);
    await backup.read(tag, 0, tag.length, size - tag.length);
    if (!header.subarray(0, BACKUP_MAGIC.length).equals(BACKUP_MAGIC)) {
      throw new Error("Unsupported or invalid backup format");
    }

    const iv = header.subarray(BACKUP_MAGIC.length);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const output = createWriteStream(databasePath, { flags: "wx", mode: 0o600 });
    const outputOpened = once(output, "open");
    await outputOpened;
    outputCreated = true;
    await pipeline(
      createReadStream(backupPath, { start: header.length, end: size - tag.length - 1 }),
      decipher,
      output,
    );
    const databaseUrl = `file:${databasePath.replace(/\\/g, "/")}`;
    const client = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    try {
      const integrity = await client.$queryRawUnsafe<Array<{ integrity_check: string }>>(
        "PRAGMA integrity_check",
      );
      if (integrity.length !== 1 || integrity[0].integrity_check !== "ok") {
        throw new Error("Restored database failed SQLite integrity validation");
      }
      const tables = await client.$queryRawUnsafe<Array<{ name: string }>>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('Branch', 'User', 'Sale')",
      );
      if (tables.length !== 3) {
        throw new Error("Restored file is not a POS database or is missing required tables");
      }
    } finally {
      await client.$disconnect();
    }
    console.log(`Database restored to a new file: ${basename(databasePath)}`);
  } catch (error) {
    if (outputCreated) await rm(databasePath, { force: true });
    throw error;
  } finally {
    await backup.close();
  }
}

restoreBackup().catch((error: unknown) => {
  console.error("Database restore failed:", error);
  process.exitCode = 1;
});

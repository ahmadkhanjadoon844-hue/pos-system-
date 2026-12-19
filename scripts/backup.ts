import { createCipheriv, randomBytes, randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { basename, isAbsolute, join, resolve } from "node:path";
import { once } from "node:events";
import { DatabaseSync, backup } from "node:sqlite";
import { pipeline } from "node:stream/promises";
import { loadEnvConfig } from "@next/env";
import { getBackupEncryptionKey, BACKUP_MAGIC } from "./backup-crypto";

loadEnvConfig(process.cwd());

function getSqlitePath(): string {
  const value = process.env.DATABASE_URL;
  const match = value?.match(/^file:(.+?)(?:\?.*)?$/);
  if (!match) throw new Error("Database backups require a file-based SQLite DATABASE_URL");

  let databasePath = decodeURIComponent(match[1]);
  if (process.platform === "win32" && /^\/[A-Za-z]:[\\/]/.test(databasePath)) {
    databasePath = databasePath.slice(1);
  }
  return isAbsolute(databasePath)
    ? databasePath
    : resolve(process.cwd(), "prisma", databasePath);
}

async function createEncryptedBackup(): Promise<void> {
  const key = getBackupEncryptionKey();
  const databasePath = getSqlitePath();
  const backupDirectory = resolve(process.env.POS_BACKUP_DIR ?? join(process.cwd(), "backups"));
  await mkdir(backupDirectory, { recursive: true, mode: 0o700 });

  const id = randomUUID();
  const snapshotPath = join(backupDirectory, `.snapshot-${id}.sqlite`);
  const partialPath = join(backupDirectory, `.backup-${id}.partial`);
  const createdAt = new Date().toISOString().replace(/[:.]/g, "-");
  const backupPath = join(backupDirectory, `pos-${createdAt}-${id}.posbackup`);
  const sourceDatabase = new DatabaseSync(databasePath, { readOnly: true });

  try {
    await backup(sourceDatabase, snapshotPath);

    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const output = createWriteStream(partialPath, { flags: "wx", mode: 0o600 });
    output.write(Buffer.concat([BACKUP_MAGIC, iv]));
    await pipeline(createReadStream(snapshotPath), cipher, output, { end: false });
    const finished = once(output, "finish");
    output.end(cipher.getAuthTag());
    await finished;
    await rename(partialPath, backupPath);

    console.log(`Encrypted SQLite backup created: ${basename(backupPath)}`);
  } finally {
    await Promise.all([
      rm(snapshotPath, { force: true }),
      rm(partialPath, { force: true }),
    ]);
    sourceDatabase.close();
  }
}

createEncryptedBackup().catch((error: unknown) => {
  console.error("Database backup failed:", error);
  process.exitCode = 1;
});

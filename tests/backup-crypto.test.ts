import { afterEach, describe, expect, it } from "vitest";
import { getBackupEncryptionKey } from "../scripts/backup-crypto";

const originalKey = process.env.POS_BACKUP_KEY;

afterEach(() => {
  if (originalKey === undefined) delete process.env.POS_BACKUP_KEY;
  else process.env.POS_BACKUP_KEY = originalKey;
});

describe("backup encryption key", () => {
  it("accepts a 32-byte hexadecimal key", () => {
    process.env.POS_BACKUP_KEY = "a4".repeat(32);
    expect(getBackupEncryptionKey()).toHaveLength(32);
  });

  it.each([undefined, "short", "zz".repeat(32)])("rejects invalid key material", (key) => {
    if (key === undefined) delete process.env.POS_BACKUP_KEY;
    else process.env.POS_BACKUP_KEY = key;
    expect(() => getBackupEncryptionKey()).toThrow("64-character hexadecimal key");
  });
});

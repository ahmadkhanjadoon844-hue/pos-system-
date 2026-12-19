export const BACKUP_MAGIC = Buffer.from("POSBKP1");

export function getBackupEncryptionKey(): Buffer {
  const value = process.env.POS_BACKUP_KEY;
  if (!value || !/^[\da-fA-F]{64}$/.test(value)) {
    throw new Error("Set POS_BACKUP_KEY to a securely generated 64-character hexadecimal key");
  }
  return Buffer.from(value, "hex");
}

import type { CartItem, SessionUser } from "@/types";

const DB_NAME = "meridian-pos";
const DB_VERSION = 1;
const SNAPSHOT_STORE = "snapshot";
const SALES_STORE = "offline-sales";
const SNAPSHOT_KEY = "current";

export interface OfflineVariant {
  id: string;
  name: string;
  sku: string;
  barcode: string | null;
  offlinePriceToken: string | null;
  price: number;
  cost: number;
  product: {
    id: string;
    name: string;
    unit: string;
    sku: string;
    barcode: string | null;
    imageUrl?: string | null;
    taxRate: { rate: number; name: string } | null;
    category: { id: string; name: string } | null;
  };
  inventory: { branchId: string; quantity: number }[];
}

export interface OfflineCategory {
  id: string;
  name: string;
}

export interface OfflineCustomer {
  id: string;
  name: string;
  phone: string | null;
}

export interface OfflineSnapshot {
  user: SessionUser;
  business: {
    name: string;
    address: string | null;
    phone: string | null;
    logoDataUrl: string | null;
  } | null;
  variants: OfflineVariant[];
  categories: OfflineCategory[];
  customers: OfflineCustomer[];
  cachedAt: string;
  truncated: boolean;
}

export interface OfflineSalePayload {
  clientRequestId: string;
  clientCreatedAt: string;
  offlineSync: true;
  customerId: string | null;
  branchId: string;
  creditSale?: boolean;
  creditDays?: number;
  items: (Pick<CartItem, "variantId" | "quantity" | "discount"> & {
    offlinePriceToken: string;
  })[];
  cartDiscount: number;
  payments: { method: string; amount: number }[];
  notes: string | null;
  status: "COMPLETED";
}

export interface QueuedOfflineSale {
  id: string;
  ownerId: string;
  payload: OfflineSalePayload;
  createdAt: string;
  status: "pending" | "needs_attention";
  error?: string;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE);
      }
      if (!db.objectStoreNames.contains(SALES_STORE)) {
        db.createObjectStore(SALES_STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open offline storage"));
    request.onblocked = () => reject(new Error("Offline storage upgrade is blocked by another tab"));
  });
}

async function readValue<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, "readonly");
      const request = transaction.objectStore(storeName).get(key);
      request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error("Could not read offline data"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Offline read was aborted"));
    });
  } finally {
    db.close();
  }
}

async function writeValue(storeName: string, value: unknown, key?: IDBValidKey): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(storeName, "readwrite");
      const store = transaction.objectStore(storeName);
      if (key === undefined) store.put(value);
      else store.put(value, key);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not save offline data"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Offline write was aborted"));
    });
  } finally {
    db.close();
  }
}

export async function saveOfflineSnapshot(
  snapshot: Omit<OfflineSnapshot, "cachedAt">,
): Promise<OfflineSnapshot> {
  const saved = { ...snapshot, cachedAt: new Date().toISOString() };
  await writeValue(SNAPSHOT_STORE, saved, SNAPSHOT_KEY);
  return saved;
}

export function getOfflineSnapshot(): Promise<OfflineSnapshot | null> {
  return readValue<OfflineSnapshot>(SNAPSHOT_STORE, SNAPSHOT_KEY);
}

export async function clearOfflineSnapshot(): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(SNAPSHOT_STORE, "readwrite");
      transaction.objectStore(SNAPSHOT_STORE).delete(SNAPSHOT_KEY);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not clear offline session"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Offline session clearing was aborted"));
    });
  } finally {
    db.close();
  }
}

export async function saveQueuedSale(
  payload: OfflineSalePayload,
  ownerId: string,
): Promise<QueuedOfflineSale> {
  const sale: QueuedOfflineSale = {
    id: payload.clientRequestId,
    ownerId,
    payload,
    createdAt: new Date().toISOString(),
    status: "pending",
  };
  await writeValue(SALES_STORE, sale);
  return sale;
}

export async function getQueuedSales(): Promise<QueuedOfflineSale[]> {
  const db = await openDb();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction(SALES_STORE, "readonly");
      const request = transaction.objectStore(SALES_STORE).getAll();
      request.onsuccess = () =>
        resolve((request.result as QueuedOfflineSale[]).sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
      request.onerror = () => reject(request.error ?? new Error("Could not read queued sales"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Queued sale read was aborted"));
    });
  } finally {
    db.close();
  }
}

export async function removeQueuedSale(id: string): Promise<void> {
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(SALES_STORE, "readwrite");
      transaction.objectStore(SALES_STORE).delete(id);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not remove synced sale"));
      transaction.onabort = () => reject(transaction.error ?? new Error("Queued sale removal was aborted"));
    });
  } finally {
    db.close();
  }
}

export async function markQueuedSaleNeedsAttention(id: string, error: string): Promise<void> {
  const sales = await getQueuedSales();
  const sale = sales.find((item) => item.id === id);
  if (!sale) return;
  await writeValue(SALES_STORE, { ...sale, status: "needs_attention", error });
}

export async function retryQueuedSale(id: string): Promise<QueuedOfflineSale | null> {
  const sales = await getQueuedSales();
  const sale = sales.find((item) => item.id === id);
  if (!sale) return null;
  const retried = { ...sale, status: "pending" as const, error: undefined };
  await writeValue(SALES_STORE, retried);
  return retried;
}

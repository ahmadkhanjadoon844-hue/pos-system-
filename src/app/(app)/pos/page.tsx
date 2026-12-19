"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiClientError } from "@/lib/client";
import { useFetch, useOptions } from "@/lib/hooks";
import { createRequestId } from "@/lib/request-id";
import { computeCart, computeChange, remainingDue, sumPayments, suggestCashTenders } from "@/lib/pos";
import {
  getOfflineSnapshot,
  getQueuedSales,
  markQueuedSaleNeedsAttention,
  removeQueuedSale,
  retryQueuedSale,
  saveOfflineSnapshot,
  saveQueuedSale,
  type OfflineSnapshot,
  type OfflineSalePayload,
  type OfflineVariant,
  type QueuedOfflineSale,
} from "@/lib/offline";
import { toCents, formatCents } from "@/lib/money";
import { normalizeBarcode, barcodeMatches } from "@/lib/barcode";
import { PAYMENT_METHODS } from "@/lib/constants";
import { Badge, Button, Card, CardBody, Field, Input, Modal, Select, Spinner, ErrorState } from "@/components/ui";
import { useToast } from "@/components/Toast";
import type { CartItem, SessionUser } from "@/types";
import clsx from "clsx";
import { Search, Plus, Minus, Trash2, Barcode, Pause, Printer, CreditCard, Banknote, Keyboard, Wifi, WifiOff, CloudUpload, AlertCircle } from "lucide-react";

interface LookupVariant {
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

interface Category {
  id: string;
  name: string;
}

interface Customer {
  id: string;
  name: string;
  phone: string | null;
}

interface PaymentRow {
  method: string;
  amount: number;
}

interface CreatedSale {
  id: string;
  reference: string;
  total: number;
  changeDue: number;
  paidTotal: number;
  offline?: boolean;
  offlineReceipt?: {
    business: { name: string; address: string | null; phone: string | null; logoDataUrl: string | null } | null;
    customerName: string;
    date: string;
    items: { name: string; sku: string; quantity: number; lineTotal: number }[];
    subtotal: number;
    discount: number;
    tax: number;
    payments: PaymentRow[];
  };
}

interface BusinessSettings {
  name: string;
  address: string | null;
  phone: string | null;
  logoUrl: string | null;
}

function imageToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        reject(new Error("Could not cache the business logo for offline use"));
        return;
      }
      resolve(reader.result);
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not cache the business logo for offline use"));
    reader.readAsDataURL(blob);
  });
}

export default function PosPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { data: meData } = useFetch<{ user: SessionUser }>("/api/auth/me");
  const [snapshot, setSnapshot] = useState<OfflineSnapshot | null>(null);
  const [isOnline, setIsOnline] = useState(true);
  const [queuedSales, setQueuedSales] = useState<QueuedOfflineSale[]>([]);
  const [syncing, setSyncing] = useState(false);
  const syncLockRef = useRef(false);
  const user = meData?.user ?? snapshot?.user ?? null;
  const onlineCategories = useOptions<Category>("/api/categories", isOnline);
  const onlineCustomers = useOptions<Customer>("/api/customers", isOnline);
  const categories = onlineCategories.length ? onlineCategories : snapshot?.categories ?? [];
  const customers = onlineCustomers.length ? onlineCustomers : snapshot?.customers ?? [];
  const userQueuedSales = queuedSales.filter((sale) => sale.ownerId === user?.id);

  const [query, setQuery] = useState("");
  const [barcode, setBarcode] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [results, setResults] = useState<LookupVariant[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerId, setCustomerId] = useState("");
  const [cartDiscountInput, setCartDiscountInput] = useState("");

  const [paymentOpen, setPaymentOpen] = useState(false);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [payMethod, setPayMethod] = useState<string>(PAYMENT_METHODS[0]);
  const [payAmount, setPayAmount] = useState("");
  const [creditDays, setCreditDays] = useState("30");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<CreatedSale | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const barcodeRef = useRef<HTMLInputElement>(null);
  const scanInProgressRef = useRef(false);
  const offlineVariants = snapshot?.variants ?? [];

  const cartDiscountCents = useMemo(() => {
    try {
      return cartDiscountInput ? toCents(cartDiscountInput) : 0;
    } catch {
      return 0;
    }
  }, [cartDiscountInput]);

  const totals = useMemo(
    () =>
      computeCart(
        cart.map((item) => ({
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          discount: item.discount,
          taxRate: item.taxRate,
        })),
        cartDiscountCents,
      ),
    [cart, cartDiscountCents],
  );

  // Debounced product search.
  useEffect(() => {
    if (!isOnline) {
      const normalizedQuery = query.trim().toLocaleLowerCase();
      setResults(
        offlineVariants.filter((variant) => {
          if (categoryId && variant.product.category?.id !== categoryId) return false;
          if (!normalizedQuery) return true;
          return [
            variant.product.name,
            variant.product.barcode ?? "",
            variant.name,
            variant.sku,
            variant.barcode ?? "",
          ].some((value) => value.toLocaleLowerCase().includes(normalizedQuery));
        }),
      );
      setSearchError(null);
      setSearching(false);
      return;
    }

    let active = true;
    setSearching(true);
    setSearchError(null);
    const handle = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set("q", query.trim());
        if (categoryId) params.set("categoryId", categoryId);
        const res = await api.get<{ data: LookupVariant[] }>(
          `/api/products/lookup?${params.toString()}`,
        );
        if (active) setResults(res.data);
      } catch (err) {
        if (active) setSearchError(err instanceof Error ? err.message : "Search failed");
      } finally {
        if (active) setSearching(false);
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(handle);
    };
  }, [query, categoryId, isOnline, offlineVariants]);

  const addVariant = useCallback(
    (variant: LookupVariant) => {
      setCart((prev) => {
        const existing = prev.find((item) => item.variantId === variant.id);
        if (existing) {
          return prev.map((item) =>
            item.variantId === variant.id ? { ...item, quantity: item.quantity + 1 } : item,
          );
        }
        return [
          ...prev,
          {
            variantId: variant.id,
            productId: variant.product.id,
            productName: variant.product.name,
            variantName: variant.name,
            sku: variant.sku,
            unitPrice: variant.price,
            cost: variant.cost,
            quantity: 1,
            discount: 0,
            taxRate: variant.product.taxRate?.rate ?? 0,
            stock: variant.inventory[0]?.quantity,
            offlinePriceToken: variant.offlinePriceToken ?? undefined,
          },
        ];
      });
    },
    [],
  );

  const refreshQueuedSales = useCallback(async () => {
    setQueuedSales(await getQueuedSales());
  }, []);

  const syncQueuedSales = useCallback(async () => {
    if (!navigator.onLine || !user?.id || syncLockRef.current) return;
    syncLockRef.current = true;
    setSyncing(true);
    try {
      const pending = (await getQueuedSales()).filter((sale) => sale.ownerId === user.id);
      for (const sale of pending) {
        if (sale.status === "needs_attention") continue;
        try {
          await api.post<CreatedSale>("/api/sales", sale.payload);
          await removeQueuedSale(sale.id);
          toast(`Offline sale ${sale.id.slice(0, 8)} synced`, "success");
        } catch (err) {
          if (err instanceof ApiClientError && err.status >= 400 && err.status < 500) {
            if (err.status === 401 || err.status === 403 || err.status === 429) {
              toast(`Offline sales are waiting to sync: ${err.message}`, "error");
              break;
            }
            await markQueuedSaleNeedsAttention(sale.id, err.message);
            toast(`Offline sale needs attention: ${err.message}`, "error");
            continue;
          }
          toast("Could not sync offline sales. They remain saved on this device.", "error");
          break;
        }
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not read offline sales", "error");
    } finally {
      syncLockRef.current = false;
      setSyncing(false);
      try {
        await refreshQueuedSales();
      } catch (err) {
        toast(err instanceof Error ? err.message : "Could not refresh offline sales", "error");
      }
    }
  }, [refreshQueuedSales, toast, user?.id]);

  const retryOfflineSale = useCallback(async (id: string) => {
    try {
      await retryQueuedSale(id);
      await refreshQueuedSales();
      if (navigator.onLine) await syncQueuedSales();
      else toast("Offline sale returned to the pending queue.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not retry the offline sale.", "error");
    }
  }, [refreshQueuedSales, syncQueuedSales, toast]);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.ready
        .then((registration) => {
          if (navigator.onLine) registration.active?.postMessage({ type: "CACHE_POS_SHELL" });
        })
        .catch((err: unknown) => {
          console.error("Unable to prepare the POS offline app shell", err);
        });
    }
    const onOnline = () => {
      setIsOnline(true);
      void syncQueuedSales();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);

    void Promise.all([getOfflineSnapshot(), refreshQueuedSales()])
      .then(([saved]) => {
        if (saved) setSnapshot(saved);
        if (navigator.onLine) void syncQueuedSales();
      })
      .catch((err: unknown) => {
        toast(err instanceof Error ? err.message : "Could not load offline POS data", "error");
      });

    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [refreshQueuedSales, syncQueuedSales, toast]);

  useEffect(() => {
    if (!isOnline || !meData?.user) return;
    let active = true;
    void Promise.all([
      api.get<{ data: LookupVariant[]; truncated: boolean }>("/api/products/lookup?all=1"),
      api.get<Category[]>("/api/categories?all=1"),
      api.get<Customer[]>("/api/customers?all=1"),
      api.get<BusinessSettings>("/api/settings/business"),
    ])
      .then(async ([catalog, savedCategories, savedCustomers, business]) => {
        let logoDataUrl: string | null = null;
        if (business.logoUrl) {
          const response = await fetch(business.logoUrl, { cache: "no-store" });
          if (!response.ok) throw new Error("Could not download the business logo for offline use");
          logoDataUrl = await imageToDataUrl(await response.blob());
        }
        const saved = await saveOfflineSnapshot({
          user: meData.user,
          business: {
            name: business.name,
            address: business.address,
            phone: business.phone,
            logoDataUrl,
          },
          variants: catalog.data.map((variant) => ({ ...variant, cost: 0 })),
          categories: savedCategories,
          customers: savedCustomers,
          truncated: catalog.truncated,
        });
        if (active) setSnapshot(saved);
      })
      .catch((err: unknown) => {
        if (active) {
          toast(
            err instanceof Error ? `Offline catalog was not refreshed: ${err.message}` : "Offline catalog was not refreshed",
            "error",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [isOnline, meData?.user, toast]);

  const processBarcode = useCallback(async (rawCode: string) => {
    const code = normalizeBarcode(rawCode);
    if (!code) return;
    if (scanInProgressRef.current) return;
    scanInProgressRef.current = true;
    try {
      let variant: LookupVariant | undefined;
      if (navigator.onLine) {
        try {
          const res = await api.get<{ data: LookupVariant[] }>(
            `/api/products/lookup?barcode=${encodeURIComponent(code)}`,
          );
          variant = res.data[0] ?? offlineVariants.find(
            (item) =>
              barcodeMatches(item.barcode, code) ||
              barcodeMatches(item.product.barcode, code) ||
              normalizeBarcode(item.sku) === code ||
              normalizeBarcode(item.product.sku) === code,
          );
        } catch (err) {
          if (err instanceof ApiClientError && err.status < 500) throw err;
          variant = offlineVariants.find(
            (item) =>
              barcodeMatches(item.barcode, code) ||
              barcodeMatches(item.product.barcode, code) ||
              normalizeBarcode(item.sku) === code ||
              normalizeBarcode(item.product.sku) === code,
          );
        }
      } else {
        variant = offlineVariants.find(
          (item) =>
            barcodeMatches(item.barcode, code) ||
            barcodeMatches(item.product.barcode, code) ||
            normalizeBarcode(item.sku) === code ||
            normalizeBarcode(item.product.sku) === code,
        );
      }

      if (variant) {
        addVariant(variant);
        toast(`Added ${variant.product.name}${isOnline ? "" : " (offline)"}`, "success");
      } else {
        toast(`${navigator.onLine ? "No product found" : "No cached product"} for barcode ${code}`, "error");
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Barcode lookup failed", "error");
    } finally {
      scanInProgressRef.current = false;
      setBarcode("");
      setQuery("");
      barcodeRef.current?.focus();
    }
  }, [addVariant, isOnline, offlineVariants, toast]);

  function handleBarcode(e: React.FormEvent) {
    e.preventDefault();
    void processBarcode(barcodeRef.current?.value ?? barcode);
  }

  function handleBarcodeKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Tab" && e.currentTarget.value.trim()) {
      e.preventDefault();
      void processBarcode(e.currentTarget.value);
    }
  }

  function handleSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && query.trim()) {
      e.preventDefault();
      if (results.length === 1) {
        addVariant(results[0]);
        setQuery("");
      }
    }
  }

  function updateQuantity(variantId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((item) =>
          item.variantId === variantId
            ? { ...item, quantity: Math.max(0, Number((item.quantity + delta).toFixed(3))) }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  function setQuantity(variantId: string, value: string) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    setCart((prev) =>
      prev.map((item) => (item.variantId === variantId ? { ...item, quantity: parsed } : item)),
    );
  }

  function setLineDiscount(variantId: string, value: string) {
    let cents = 0;
    try {
      cents = value ? toCents(value) : 0;
    } catch {
      cents = 0;
    }
    setCart((prev) =>
      prev.map((item) => (item.variantId === variantId ? { ...item, discount: cents } : item)),
    );
  }

  function removeLine(variantId: string) {
    setCart((prev) => prev.filter((item) => item.variantId !== variantId));
  }

  function clearCart() {
    setCart([]);
    setCartDiscountInput("");
    setCustomerId("");
  }

  const openPayment = useCallback(() => {
    if (cart.length === 0) {
      toast("Cart is empty", "error");
      return;
    }
    setPayments([]);
    setPayAmount((totals.total / 100).toFixed(2));
    setCreditDays("30");
    setPayMethod(PAYMENT_METHODS[0]);
    setPaymentOpen(true);
  }, [cart.length, toast, totals.total]);

  function addPayment() {
    let amount = 0;
    try {
      amount = payAmount ? toCents(payAmount) : 0;
    } catch {
      toast("Invalid amount", "error");
      return;
    }
    if (amount <= 0) {
      toast("Enter an amount greater than zero", "error");
      return;
    }
    setPayments((prev) => [...prev, { method: payMethod, amount }]);
    setPayAmount("");
  }

  function addCashTender(amount: number) {
    setPayments((prev) => [...prev, { method: "CASH", amount }]);
    setPayMethod("CASH");
    setPayAmount("");
  }

  async function completeSale(creditSale = false) {
    const effectivePayments = payments.filter((p) => p.amount > 0);
    const paidAmount = sumPayments(effectivePayments);
    if (!creditSale && paidAmount < totals.total) {
      toast("Payments do not cover the total", "error");
      return;
    }
    if (creditSale && !customerId) {
      toast("Select a customer before recording a credit sale", "error");
      return;
    }
    if (creditSale && (!isOnline || paidAmount >= totals.total)) {
      toast("Credit sales need an outstanding balance and an online connection", "error");
      return;
    }
    const clientRequestId = createRequestId();
    const payload: OfflineSalePayload = {
      clientRequestId,
      clientCreatedAt: new Date().toISOString(),
      offlineSync: true,
      customerId: customerId || null,
      branchId: user?.branchId ?? "",
      items: cart.map((item) => ({
        variantId: item.variantId,
        quantity: item.quantity,
        discount: item.discount,
        offlinePriceToken: item.offlinePriceToken ?? "",
      })),
      cartDiscount: cartDiscountCents,
      payments: effectivePayments,
      creditSale,
      creditDays: Number(creditDays) || 30,
      notes: note || null,
      status: "COMPLETED",
    };

    async function queueSale() {
      if (!user?.id) throw new Error("Sign in online before saving an offline sale");
      await saveQueuedSale(payload, user.id);
      await refreshQueuedSales();
      setPaymentOpen(false);
      setReceipt({
        id: "",
        reference: `PENDING-${clientRequestId.slice(0, 8).toUpperCase()}`,
        total: totals.total,
        paidTotal: sumPayments(effectivePayments),
        changeDue: computeChange(sumPayments(effectivePayments), totals.total),
        offline: true,
        offlineReceipt: {
          business: snapshot?.business ?? null,
          customerName: customers.find((customer) => customer.id === customerId)?.name ?? "Walk-in",
          date: payload.clientCreatedAt,
          items: cart.map((item, index) => ({
            name: item.variantName && item.variantName.toLowerCase() !== "default"
              ? `${item.productName} (${item.variantName})`
              : item.productName,
            sku: item.sku,
            quantity: item.quantity,
            lineTotal: totals.lines[index].total,
          })),
          subtotal: totals.subtotal,
          discount: totals.discountTotal,
          tax: totals.taxTotal,
          payments: effectivePayments,
        },
      });
      clearCart();
      setNote("");
      toast("Sale saved on this device and will sync when online", "success");
    }

    setSaving(true);
    try {
      if (!navigator.onLine) {
        await queueSale();
        return;
      }
      const sale = await api.post<CreatedSale>("/api/sales", { ...payload, offlineSync: false });
      setPaymentOpen(false);
      setReceipt(sale);
      clearCart();
      setNote("");
      toast(`Sale ${sale.reference} completed`, "success");
    } catch (err) {
      if (creditSale) {
        toast(err instanceof ApiClientError ? err.message : "Credit sale could not be saved. Please retry while online.", "error");
      } else if (!(err instanceof ApiClientError) || err.status >= 500) {
        if (!(err instanceof ApiClientError)) setIsOnline(false);
        try {
          await queueSale();
        } catch (storageError) {
          toast(
            storageError instanceof Error
              ? `Sale could not sync or be saved offline: ${storageError.message}`
              : "Sale could not sync or be saved offline",
            "error",
          );
        }
      } else {
        toast(err.message, "error");
      }
    } finally {
      setSaving(false);
    }
  }

  async function holdSale() {
    if (cart.length === 0) {
      toast("Cart is empty", "error");
      return;
    }
    setSaving(true);
    try {
      const sale = await api.post<CreatedSale>("/api/sales", {
        customerId: customerId || null,
        branchId: user?.branchId ?? null,
        items: cart.map((item) => ({
          variantId: item.variantId,
          quantity: item.quantity,
          discount: item.discount,
        })),
        cartDiscount: cartDiscountCents,
        payments: [],
        notes: note || null,
        status: "HELD",
      });
      clearCart();
      setNote("");
      toast(`Sale ${sale.reference} held`, "success");
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to hold sale", "error");
    } finally {
      setSaving(false);
    }
  }

  const paid = sumPayments(payments);
  const due = remainingDue(payments, totals.total);
  const change = computeChange(paid, totals.total);
  const cashTenders = suggestCashTenders(due);

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (paymentOpen || receipt) return;

      if (event.key === "F2") {
        event.preventDefault();
        searchRef.current?.focus();
      } else if (event.key === "F4") {
        event.preventDefault();
        barcodeRef.current?.focus();
      } else if (event.key === "F9") {
        event.preventDefault();
        if (!paymentOpen && !receipt) openPayment();
      }
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [openPayment, paymentOpen, receipt]);

  if (!user) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Spinner />
      </div>
    );
  }

  if (!user.branchId) {
    return (
      <ErrorState message="Your account is not assigned to a branch. Ask an administrator to assign one before using the POS." />
    );
  }

  return (
    <div className="space-y-4">
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 ${isOnline ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
        <div className="flex items-center gap-3">
          {isOnline ? <Wifi className="h-5 w-5 text-emerald-600" /> : <WifiOff className="h-5 w-5 text-amber-600" />}
          <div>
            <p className={`text-sm font-semibold ${isOnline ? "text-emerald-900" : "text-amber-900"}`}>
              {isOnline ? "Online" : "Offline mode"}
            </p>
            <p className={`text-xs ${isOnline ? "text-emerald-700" : "text-amber-700"}`}>
              {isOnline
                ? "Sales save to the server. Offline sales sync automatically when connected."
                : snapshot
                  ? `Using cached products from ${new Date(snapshot.cachedAt).toLocaleString()}. Sales are stored on this device.`
                  : "No offline catalog is saved on this device. Connect and open POS to prepare for offline use."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {userQueuedSales.length > 0 && (
            <>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-sm">
                <CloudUpload className="h-3.5 w-3.5" />
                {userQueuedSales.length} pending
              </span>
              <Button variant="secondary" size="sm" onClick={() => void syncQueuedSales()} loading={syncing}>
                Sync now
              </Button>
            </>
          )}
        </div>
        {snapshot?.truncated && (
          <p className="flex basis-full items-center gap-2 text-xs text-amber-800">
            <AlertCircle className="h-4 w-4" />
            The offline catalog is limited to the first 5,000 variants. Some products may require an internet connection.
          </p>
        )}
        {userQueuedSales.some((sale) => sale.status === "needs_attention") && (
          <p className="flex basis-full items-center gap-2 text-xs text-red-700">
            <AlertCircle className="h-4 w-4" />
            {userQueuedSales.filter((sale) => sale.status === "needs_attention").length} offline sale(s) need attention before syncing.
          </p>
        )}
        {userQueuedSales.some((sale) => sale.status === "needs_attention") && (
          <ul className="basis-full space-y-1 pl-6 text-xs text-red-700">
            {userQueuedSales
              .filter((sale) => sale.status === "needs_attention")
              .map((sale) => (
                <li key={sale.id}>
                  <div className="flex items-center justify-between gap-2">
                    <span>{sale.id.slice(0, 8)}: {sale.error ?? "Review required"}</span>
                    <button
                      type="button"
                      onClick={() => void retryOfflineSale(sale.id)}
                      className="rounded-md border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50"
                    >
                      Retry
                    </button>
                  </div>
                </li>
              ))}
          </ul>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_420px]">
      {/* Catalog side */}
      <div className="space-y-4">
        <Card>
          <CardBody className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  ref={searchRef}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleSearchKeyDown}
                  placeholder="Search products by name, SKU or barcode…"
                  className="pl-9"
                />
              </div>
              <form onSubmit={handleBarcode} className="flex gap-2">
                <div className="relative">
                  <Barcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    ref={barcodeRef}
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    onKeyDown={handleBarcodeKeyDown}
                    placeholder="Scan to add to bill"
                    className="pl-9 sm:w-52"
                    autoFocus
                  />
                </div>
                <Button type="submit" variant="secondary">
                  Add
                </Button>
              </form>
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5"><Keyboard className="h-3.5 w-3.5" /> Shortcuts</span>
              <span><kbd className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-sans">F2</kbd> Search</span>
              <span><kbd className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-sans">F4</kbd> Scan</span>
              <span><kbd className="rounded border border-slate-200 bg-slate-50 px-1 py-0.5 font-sans">F9</kbd> Checkout</span>
              <span className="text-slate-500">Scanned barcodes automatically add products to the bill.</span>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setCategoryId("")}
                className={clsx(
                  "rounded-full px-3 py-1 text-sm",
                  categoryId === "" ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                )}
              >
                All
              </button>
              {categories.map((category) => (
                <button
                  key={category.id}
                  onClick={() => setCategoryId(category.id)}
                  className={clsx(
                    "rounded-full px-3 py-1 text-sm",
                    categoryId === category.id
                      ? "bg-brand-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200",
                  )}
                >
                  {category.name}
                </button>
              ))}
            </div>
          </CardBody>
        </Card>

        {searchError && <ErrorState message={searchError} />}

        {searching ? (
          <div className="flex h-40 items-center justify-center">
            <Spinner />
          </div>
        ) : results.length === 0 ? (
          <Card>
            <CardBody className="py-12 text-center text-sm text-slate-500">
              No products found. Add products or adjust your search.
            </CardBody>
          </Card>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {results.map((variant) => {
              const stock = variant.inventory[0]?.quantity;
              return (
                <button
                  key={variant.id}
                  onClick={() => addVariant(variant)}
                  className="flex flex-col rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition hover:border-brand-400 hover:shadow"
                >
                  {variant.product.imageUrl ? (
                    <img
                      src={variant.product.imageUrl}
                      alt={variant.product.name}
                      className="mb-3 h-28 w-full rounded-lg bg-slate-50 object-contain"
                      loading="lazy"
                    />
                  ) : (
                    <div className="mb-3 flex h-28 w-full items-center justify-center rounded-lg bg-slate-50 text-xs text-slate-400">
                      No image
                    </div>
                  )}
                  <span className="line-clamp-2 text-sm font-medium text-slate-800">
                    {variant.product.name}
                    {variant.name.toLowerCase() !== "default" && (
                      <span className="text-slate-500"> · {variant.name}</span>
                    )}
                  </span>
                  <span className="mt-1 text-xs text-slate-400">{variant.sku}</span>
                  <span className="mt-auto pt-2 text-sm font-semibold text-brand-700">
                    {formatCents(variant.price)}
                  </span>
                  <span className="text-xs text-slate-400">
                    {stock === undefined ? "—" : `${stock} ${variant.product.unit} in stock`}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Cart side */}
      <div className="flex flex-col">
        <Card className="flex flex-1 flex-col">
          <CardBody className="flex flex-1 flex-col gap-3">
            <Field label="Customer">
              <Select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
                <option value="">Walk-in customer</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                    {customer.phone ? ` — ${customer.phone}` : ""}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="flex-1 space-y-2 overflow-y-auto" style={{ maxHeight: "42vh" }}>
              {cart.length === 0 ? (
                <p className="py-10 text-center text-sm text-slate-400">
                  Cart is empty. Search or scan a product to begin.
                </p>
              ) : (
                cart.map((item) => (
                  <div key={item.variantId} className="rounded-lg border border-slate-200 p-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800">
                          {item.productName}
                          {item.variantName.toLowerCase() !== "default" && (
                            <span className="text-slate-500"> · {item.variantName}</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-400">
                          {formatCents(item.unitPrice)} · {item.sku}
                        </p>
                      </div>
                      <button
                        onClick={() => removeLine(item.variantId)}
                        className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <div className="flex items-center rounded-lg border border-slate-300">
                        <button
                          onClick={() => updateQuantity(item.variantId, -1)}
                          className="px-2 py-1 text-slate-600 hover:bg-slate-100"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          value={item.quantity}
                          onChange={(e) => setQuantity(item.variantId, e.target.value)}
                          className="w-12 border-x border-slate-300 px-1 py-1 text-center text-sm focus:outline-none"
                          inputMode="decimal"
                        />
                        <button
                          onClick={() => updateQuantity(item.variantId, 1)}
                          className="px-2 py-1 text-slate-600 hover:bg-slate-100"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <div className="ml-auto flex items-center gap-1">
                        <span className="text-xs text-slate-500">Disc</span>
                        <input
                          value={item.discount ? (item.discount / 100).toFixed(2) : ""}
                          onChange={(e) => setLineDiscount(item.variantId, e.target.value)}
                          placeholder="0.00"
                          className="w-16 rounded border border-slate-300 px-1.5 py-1 text-right text-xs focus:outline-none"
                          inputMode="decimal"
                        />
                      </div>
                      <span className="w-20 text-right text-sm font-medium text-slate-800">
                        {formatCents(
                          Math.max(0, Math.round(item.unitPrice * item.quantity) - item.discount),
                        )}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="space-y-2 border-t border-slate-200 pt-3 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Subtotal</span>
                <span className="font-medium">{formatCents(totals.subtotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Discount</span>
                <span className="font-medium">-{formatCents(totals.discountTotal)}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Tax</span>
                <span className="font-medium">{formatCents(totals.taxTotal)}</span>
              </div>
              <div className="flex items-center justify-between text-base">
                <span className="font-semibold text-slate-800">Total</span>
                <span className="font-semibold text-slate-900">{formatCents(totals.total)}</span>
              </div>
              <Field label="Cart discount">
                <Input
                  value={cartDiscountInput}
                  onChange={(e) => setCartDiscountInput(e.target.value)}
                  placeholder="0.00"
                  inputMode="decimal"
                />
              </Field>
            </div>

            <div className="flex gap-2">
              <Button variant="secondary" onClick={holdSale} disabled={saving || cart.length === 0 || !isOnline}>
                <Pause className="h-4 w-4" /> Hold
              </Button>
              <Button variant="ghost" onClick={clearCart} disabled={cart.length === 0}>
                Clear
              </Button>
              <Button className="flex-1" onClick={openPayment} disabled={cart.length === 0} size="lg">
                Charge {formatCents(totals.total)}
              </Button>
            </div>
          </CardBody>
        </Card>
      </div>
      </div>

      {/* Payment modal */}
      <Modal
        open={paymentOpen}
        onClose={() => setPaymentOpen(false)}
        title="Payment"
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setPaymentOpen(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => completeSale()} loading={saving} disabled={due > 0} variant="success">
              Complete Sale
            </Button>
            {due > 0 && (
              <Button
                onClick={() => completeSale(true)}
                loading={saving}
                disabled={saving || !customerId || !isOnline || paid >= totals.total}
                variant="primary"
              >
                Record Credit · {formatCents(due)}
              </Button>
            )}
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg bg-slate-50 p-3">
            <div className="flex justify-between text-sm">
              <span className="text-slate-500">Total due</span>
              <span className="font-semibold">{formatCents(totals.total)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-500">Paid</span>
              <span className="font-medium">{formatCents(paid)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-500">{due > 0 ? "Remaining" : "Change"}</span>
              <span className="font-medium">
                {due > 0 ? formatCents(due) : formatCents(change)}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            {payments.map((payment, index) => (
              <div
                key={`${payment.method}-${index}`}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-sm"
              >
                <span className="flex items-center gap-2">
                  {payment.method === "CASH" ? (
                    <Banknote className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <CreditCard className="h-4 w-4 text-brand-600" />
                  )}
                  {payment.method}
                </span>
                <span className="flex items-center gap-3">
                  <span className="font-medium">{formatCents(payment.amount)}</span>
                  <button
                    onClick={() => setPayments((prev) => prev.filter((_, i) => i !== index))}
                    className="text-slate-400 hover:text-red-600"
                    aria-label="Remove payment"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-[120px_1fr_auto]">
            <Select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
              {PAYMENT_METHODS.map((method) => (
                <option key={method} value={method}>
                  {method}
                </option>
              ))}
            </Select>
            <Input
              value={payAmount}
              onChange={(e) => setPayAmount(e.target.value)}
              placeholder={due > 0 ? (due / 100).toFixed(2) : "0.00"}
              inputMode="decimal"
            />
            <Button variant="secondary" onClick={addPayment}>
              Add
            </Button>
          </div>

          {cashTenders.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500">Quick cash</p>
              <div className="flex flex-wrap gap-2">
                {cashTenders.map((amount, index) => (
                  <Button key={amount} variant="secondary" size="sm" onClick={() => addCashTender(amount)}>
                    {index === 0 ? "Exact" : `Cash ${formatCents(amount)}`}
                    {index === 0 && ` (${formatCents(amount)})`}
                  </Button>
                ))}
              </div>
            </div>
          )}

          <Field label="Note">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note" />
          </Field>
          {due > 0 && (
            <Field label="Credit due in days">
              <Input
                type="number"
                min={1}
                max={365}
                value={creditDays}
                onChange={(event) => setCreditDays(event.target.value)}
                disabled={!customerId || !isOnline}
              />
            </Field>
          )}
        </div>
      </Modal>

      {/* Receipt modal */}
      <Modal
        open={Boolean(receipt)}
        onClose={() => setReceipt(null)}
        title="Sale completed"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setReceipt(null)}>
              New sale
            </Button>
            {!receipt?.offline && (
              <>
                <Button
                  onClick={() => {
                    if (receipt) window.open(`/sales/${receipt.id}/receipt`, "_blank");
                  }}
                >
                  <Printer className="h-4 w-4" /> Print receipt
                </Button>
                {receipt && (
                  <Button variant="secondary" onClick={() => router.push(`/orders/${receipt.id}`)}>
                    View order
                  </Button>
                )}
              </>
            )}
            {receipt?.offline && (
              <Button onClick={() => window.print()}>
                <Printer className="h-4 w-4" /> Print offline bill
              </Button>
            )}
          </>
        }
      >
        {receipt && (
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Reference</span>
              <span className="font-medium">{receipt.reference}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Total</span>
              <span className="font-medium">{formatCents(receipt.total)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Paid</span>
              <span className="font-medium">{formatCents(receipt.paidTotal)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Change</span>
              <span className="font-medium">{formatCents(receipt.changeDue)}</span>
            </div>
            <div className="pt-2">
              {receipt.offline ? (
                <div className="space-y-1">
                  <Badge tone="amber">Saved offline · pending sync</Badge>
                  <p className="text-xs text-slate-500">Keep this device connected to sync this sale to the server.</p>
                </div>
              ) : (
                <Badge tone="green">Completed</Badge>
              )}
            </div>
            {receipt.offline && receipt.offlineReceipt && (
              <div className="offline-receipt-print thermal-receipt mt-5 border-t border-dashed border-slate-300 pt-4 font-mono text-xs">
                <div className="text-center">
                  {receipt.offlineReceipt.business?.logoDataUrl && (
                    <img src={receipt.offlineReceipt.business.logoDataUrl} alt="Business logo" className="mx-auto mb-2 max-h-20 max-w-[58mm] object-contain" />
                  )}
                  <p className="text-base font-bold">{receipt.offlineReceipt.business?.name ?? "Business"}</p>
                  {receipt.offlineReceipt.business?.address && <p>{receipt.offlineReceipt.business.address}</p>}
                  {receipt.offlineReceipt.business?.phone && <p>{receipt.offlineReceipt.business.phone}</p>}
                  <p className="mt-2 font-bold">OFFLINE BILL · PENDING SYNC</p>
                </div>
                <div className="my-3 border-t border-dashed border-slate-400" />
                <div className="space-y-1">
                  <div className="flex justify-between gap-2"><span>Receipt</span><span>{receipt.reference}</span></div>
                  <div className="flex justify-between gap-2"><span>Date</span><span>{new Date(receipt.offlineReceipt.date).toLocaleString()}</span></div>
                  <div className="flex justify-between gap-2"><span>Customer</span><span>{receipt.offlineReceipt.customerName}</span></div>
                </div>
                <div className="my-3 border-t border-dashed border-slate-400" />
                <table className="w-full">
                  <thead><tr className="text-left"><th className="pb-1">Item</th><th className="pb-1 text-right">Qty</th><th className="pb-1 text-right">Amount</th></tr></thead>
                  <tbody>
                    {receipt.offlineReceipt.items.map((item, index) => (
                      <tr key={`${item.sku}-${index}`}>
                        <td className="pr-2 align-top">{item.name}<br /><span className="text-slate-500">{item.sku}</span></td>
                        <td className="align-top text-right">{item.quantity}</td>
                        <td className="align-top text-right">{formatCents(item.lineTotal)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="my-3 border-t border-dashed border-slate-400" />
                <div className="space-y-1">
                  <div className="flex justify-between"><span>Subtotal</span><span>{formatCents(receipt.offlineReceipt.subtotal)}</span></div>
                  <div className="flex justify-between"><span>Discount</span><span>-{formatCents(receipt.offlineReceipt.discount)}</span></div>
                  <div className="flex justify-between"><span>Tax</span><span>{formatCents(receipt.offlineReceipt.tax)}</span></div>
                  <div className="flex justify-between font-bold"><span>TOTAL</span><span>{formatCents(receipt.total)}</span></div>
                  {receipt.offlineReceipt.payments.map((payment, index) => (
                    <div className="flex justify-between" key={`${payment.method}-${index}`}><span>{payment.method}</span><span>{formatCents(payment.amount)}</span></div>
                  ))}
                  <div className="flex justify-between font-bold"><span>PAID</span><span>{formatCents(receipt.paidTotal)}</span></div>
                  <div className="flex justify-between"><span>Change</span><span>{formatCents(receipt.changeDue)}</span></div>
                </div>
                <div className="my-3 border-t border-dashed border-slate-400" />
                <p className="text-center">Thank you for your business!</p>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

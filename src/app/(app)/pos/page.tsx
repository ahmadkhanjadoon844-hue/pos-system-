"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, ApiClientError } from "@/lib/client";
import { useFetch, useOptions } from "@/lib/hooks";
import { computeCart, computeChange, remainingDue, sumPayments } from "@/lib/pos";
import { toCents, formatCents } from "@/lib/money";
import { PAYMENT_METHODS } from "@/lib/constants";
import { Badge, Button, Card, CardBody, Field, Input, Modal, Select, Spinner, ErrorState } from "@/components/ui";
import { useToast } from "@/components/Toast";
import type { CartItem, SessionUser } from "@/types";
import clsx from "clsx";
import { Search, Plus, Minus, Trash2, Barcode, Pause, Printer, CreditCard, Banknote } from "lucide-react";

interface LookupVariant {
  id: string;
  name: string;
  sku: string;
  barcode: string | null;
  price: number;
  cost: number;
  product: {
    id: string;
    name: string;
    unit: string;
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
}

export default function PosPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { data: meData } = useFetch<{ user: SessionUser }>("/api/auth/me");
  const user = meData?.user ?? null;
  const categories = useOptions<Category>("/api/categories");
  const customers = useOptions<Customer>("/api/customers");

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
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [receipt, setReceipt] = useState<CreatedSale | null>(null);

  const searchRef = useRef<HTMLInputElement>(null);
  const barcodeRef = useRef<HTMLInputElement>(null);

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
  }, [query, categoryId]);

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
          },
        ];
      });
    },
    [],
  );

  async function handleBarcode(e: React.FormEvent) {
    e.preventDefault();
    const code = barcode.trim();
    if (!code) return;
    try {
      const res = await api.get<{ data: LookupVariant[] }>(
        `/api/products/lookup?barcode=${encodeURIComponent(code)}`,
      );
      if (res.data.length > 0) {
        addVariant(res.data[0]);
        toast(`Added ${res.data[0].product.name}`, "success");
      } else {
        toast(`No product for barcode ${code}`, "error");
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Lookup failed", "error");
    } finally {
      setBarcode("");
      barcodeRef.current?.focus();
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

  function openPayment() {
    if (cart.length === 0) {
      toast("Cart is empty", "error");
      return;
    }
    setPayments([{ method: PAYMENT_METHODS[0], amount: totals.total }]);
    setPayAmount("");
    setPayMethod(PAYMENT_METHODS[0]);
    setPaymentOpen(true);
  }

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

  async function completeSale() {
    const effectivePayments = payments.filter((p) => p.amount > 0);
    if (sumPayments(effectivePayments) < totals.total) {
      toast("Payments do not cover the total", "error");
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
        payments: effectivePayments,
        notes: note || null,
        status: "COMPLETED",
      });
      setPaymentOpen(false);
      setReceipt(sale);
      clearCart();
      setNote("");
      toast(`Sale ${sale.reference} completed`, "success");
    } catch (err) {
      toast(err instanceof ApiClientError ? err.message : "Failed to complete sale", "error");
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
                  autoFocus
                />
              </div>
              <form onSubmit={handleBarcode} className="flex gap-2">
                <div className="relative">
                  <Barcode className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    ref={barcodeRef}
                    value={barcode}
                    onChange={(e) => setBarcode(e.target.value)}
                    placeholder="Scan barcode"
                    className="pl-9 sm:w-52"
                  />
                </div>
                <Button type="submit" variant="secondary">
                  Add
                </Button>
              </form>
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
              <Button variant="secondary" onClick={holdSale} disabled={saving || cart.length === 0}>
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
            <Button onClick={completeSale} loading={saving} disabled={due > 0} variant="success">
              Complete Sale
            </Button>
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

          {due > 0 && (
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" onClick={() => setPayAmount((due / 100).toFixed(2))}>
                Exact ({formatCents(due)})
              </Button>
            </div>
          )}

          <Field label="Note">
            <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional note" />
          </Field>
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
            <Button
              onClick={() => {
                if (receipt) window.open(`/sales/${receipt.id}/receipt`, "_blank");
              }}
            >
              <Printer className="h-4 w-4" /> Print receipt
            </Button>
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
              <Badge tone="green">Completed</Badge>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

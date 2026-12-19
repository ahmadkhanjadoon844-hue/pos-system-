"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard,
  ShoppingCart,
  Package,
  Tags,
  Warehouse,
  Truck,
  ClipboardList,
  Users,
  ReceiptText,
  Undo2,
  Wallet,
  BarChart3,
  ShieldCheck,
  UserCog,
  Building2,
  ScrollText,
  LogOut,
  Menu,
  X,
  Search,
  Grid2X2,
  Settings,
  Bell,
  ChevronDown,
  AlertTriangle,
  Sun,
  Moon,
  RefreshCw,
  CalendarCheck,
  Landmark,
} from "lucide-react";
import { api } from "@/lib/client";
import { clearOfflineSnapshot } from "@/lib/offline";
import { useToast } from "@/components/Toast";
import type { SessionUser } from "@/types";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission: string;
}

interface NavSection {
  heading: string;
  items: NavItem[];
}

interface LowStockItem {
  id: string;
  quantity: number;
  reorderLevel: number;
  variant: {
    name: string;
    product: { name: string };
  };
}

interface BranchOption {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
}

const NAV: NavSection[] = [
  {
    heading: "Main",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard.view" },
      { href: "/pos", label: "Point of Sale", icon: ShoppingCart, permission: "pos.access" },
      { href: "/sales", label: "Sales", icon: ReceiptText, permission: "sales.view" },
      { href: "/orders", label: "Orders", icon: ClipboardList, permission: "orders.view" },
      { href: "/credit", label: "Customer Credit", icon: Wallet, permission: "sales.view" },
      { href: "/returns", label: "Returns", icon: Undo2, permission: "returns.view" },
    ],
  },
  {
    heading: "Catalog",
    items: [
      { href: "/products", label: "Products", icon: Package, permission: "products.view" },
      { href: "/categories", label: "Categories", icon: Tags, permission: "categories.view" },
      { href: "/inventory", label: "Inventory", icon: Warehouse, permission: "inventory.view" },
      { href: "/inventory/transfers", label: "Stock Transfers", icon: RefreshCw, permission: "inventory.view" },
    ],
  },
  {
    heading: "Operations",
    items: [
      { href: "/purchases", label: "Purchases", icon: ClipboardList, permission: "purchases.view" },
      { href: "/suppliers", label: "Suppliers", icon: Truck, permission: "suppliers.view" },
      { href: "/customers", label: "Customers", icon: Users, permission: "customers.view" },
      { href: "/expenses", label: "Expenses", icon: Wallet, permission: "expenses.view" },
      { href: "/cash-register", label: "Cash Register", icon: Landmark, permission: "cash.register.manage" },
      { href: "/workforce", label: "Workforce", icon: CalendarCheck, permission: "attendance.view" },
    ],
  },
  {
    heading: "Insights",
    items: [
      { href: "/reports", label: "Reports", icon: BarChart3, permission: "reports.view" },
      { href: "/audit-logs", label: "Audit Logs", icon: ScrollText, permission: "audit.view" },
    ],
  },
  {
    heading: "Administration",
    items: [
      { href: "/users", label: "Users", icon: UserCog, permission: "users.view" },
      { href: "/roles", label: "Roles", icon: ShieldCheck, permission: "roles.view" },
      { href: "/branches", label: "Branches", icon: Building2, permission: "branches.view" },
      { href: "/settings", label: "POS Settings", icon: Settings, permission: "branches.update" },
    ],
  },
];

function titleize(segment: string): string {
  return segment
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function AppShell({
  user,
  children,
}: {
  user: SessionUser;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { toast } = useToast();
  const headerRef = useRef<HTMLElement>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [navSearch, setNavSearch] = useState("");
  const [headerSearch, setHeaderSearch] = useState("");
  const [openPanel, setOpenPanel] = useState<"apps" | "settings" | "notifications" | "profile" | null>(null);
  const [colorTheme, setColorTheme] = useState<"dark" | "light">("dark");
  const [lowStockItems, setLowStockItems] = useState<LowStockItem[]>([]);
  const [lowStockError, setLowStockError] = useState<string | null>(null);
  const [branchOptions, setBranchOptions] = useState<BranchOption[]>([]);
  const [switchingBranch, setSwitchingBranch] = useState(false);

  const accessibleItems = useMemo(
    () => NAV.flatMap((section) => section.items.filter((item) => user.permissions.includes(item.permission))),
    [user.permissions],
  );
  const searchResults = headerSearch.trim()
    ? accessibleItems.filter((item) => item.label.toLocaleLowerCase().includes(headerSearch.trim().toLocaleLowerCase())).slice(0, 6)
    : [];
  const settingsItems = accessibleItems.filter((item) =>
    ["/users", "/roles", "/branches", "/audit-logs"].includes(item.href),
  );
  const sections = NAV.map((section) => ({
    ...section,
    items: section.items.filter((item) =>
      user.permissions.includes(item.permission) &&
      (!navSearch.trim() ||
        item.label.toLocaleLowerCase().includes(navSearch.trim().toLocaleLowerCase()) ||
        section.heading.toLocaleLowerCase().includes(navSearch.trim().toLocaleLowerCase())),
    ),
  })).filter((section) => section.items.length > 0);

  const segments = pathname.split("/").filter(Boolean);

  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem("pos-color-theme");
      if (savedTheme === "light" || savedTheme === "dark") setColorTheme(savedTheme);
    } catch {
      toast("Could not load the saved theme preference", "error");
    }
  }, [toast]);

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) {
        setOpenPanel(null);
        setHeaderSearch("");
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpenPanel(null);
        setHeaderSearch("");
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  useEffect(() => {
    if (!user.permissions.includes("inventory.view")) return;
    let active = true;
    const refresh = () => {
      api
        .get<{ data: LowStockItem[] }>("/api/inventory/low-stock")
        .then((result) => {
          if (active) {
            setLowStockItems(result.data);
            setLowStockError(null);
          }
        })
        .catch((err: unknown) => {
          if (active) {
            setLowStockError(err instanceof Error ? err.message : "Unable to load stock alerts");
          }
        });
    };
    refresh();
    const interval = window.setInterval(refresh, 60_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [user.permissions]);

  useEffect(() => {
    let active = true;
    api
      .get<BranchOption[]>("/api/branches?all=1")
      .then((branches) => {
        if (active) setBranchOptions(branches.filter((branch) => branch.isActive));
      })
      .catch(() => {
        if (active) setBranchOptions([]);
      });
    return () => {
      active = false;
    };
  }, [user.id]);

  async function switchActiveBranch(branchId: string) {
    setSwitchingBranch(true);
    try {
      await api.patch("/api/branches/active", { branchId });
      toast("Active branch changed", "success");
      router.refresh();
      setOpenPanel(null);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Could not switch branch", "error");
    } finally {
      setSwitchingBranch(false);
    }
  }

  function closePanel() {
    setOpenPanel(null);
    setHeaderSearch("");
  }

  function toggleColorTheme() {
    const nextTheme = colorTheme === "dark" ? "light" : "dark";
    setColorTheme(nextTheme);
    try {
      window.localStorage.setItem("pos-color-theme", nextTheme);
    } catch {
      toast("Theme changed, but the preference could not be saved", "error");
    }
  }

  async function logout() {
    try {
      await api.post("/api/auth/logout");
      try {
        await clearOfflineSnapshot();
        const registration = await navigator.serviceWorker?.getRegistration();
        registration?.active?.postMessage({ type: "CLEAR_POS_SHELL" });
      } catch (err) {
        toast(
          err instanceof Error
            ? `Signed out, but offline session data could not be cleared: ${err.message}`
            : "Signed out, but offline session data could not be cleared",
          "error",
        );
      }
      router.push("/login");
      router.refresh();
    } catch {
      toast("Failed to sign out", "error");
    }
  }

  const sidebar = (
    <div className="app-sidebar flex h-full flex-col">
    <div className="flex h-[76px] items-center gap-3 border-b border-violet-200/10 px-5">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-300 via-violet-400 to-fuchsia-500 text-sm font-bold text-white shadow-lg shadow-violet-950/50">
        <ShoppingCart className="h-5 w-5" />
        </div>
      <div>
        <span className="app-brand-name block text-sm font-semibold tracking-wide text-white">Meridian</span>
        <span className="app-brand-subtitle block text-[11px] text-violet-200/50">SMART POS · RETAIL</span>
      </div>
    </div>
    <div className="px-3 pt-4">
      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-violet-200/40" />
        <input
          type="search"
          value={navSearch}
          onChange={(event) => setNavSearch(event.target.value)}
          placeholder="Search menu..."
          aria-label="Search navigation menu"
          className="h-9 w-full rounded-lg border border-violet-200/10 bg-[#110c27] pl-9 pr-3 text-xs text-white placeholder:text-violet-200/40 focus:border-violet-400/50 focus:outline-none focus:ring-2 focus:ring-violet-500/20"
        />
      </label>
    </div>
    <nav aria-label="Main navigation" className="flex-1 space-y-5 overflow-y-auto px-3 py-5">
      {sections.length === 0 && (
        <p className="px-3 py-4 text-xs text-violet-200/50">No matching pages.</p>
      )}
      {sections.map((section) => (
        <div key={section.heading}>
          <p className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-violet-200/45">
            {section.heading}
          </p>
            <ul className="space-y-1">
              {section.items.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={clsx(
                        "flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-all",
                        active
                          ? "bg-gradient-to-r from-violet-600/90 to-violet-500/75 text-white shadow-lg shadow-violet-950/30 ring-1 ring-inset ring-violet-200/20"
                          : "text-violet-100/65 hover:bg-white/[0.06] hover:text-white",
                      )}
                    >
                      <Icon className={clsx("h-[17px] w-[17px]", active ? "text-cyan-200" : "text-violet-200/45")} />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-violet-200/10 p-3">
        <div className="app-user-card flex items-center gap-3 rounded-xl border border-white/[0.06] bg-white/[0.04] px-3 py-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500/30 to-cyan-400/20 text-xs font-semibold text-cyan-100 ring-1 ring-inset ring-violet-200/15">
            {user.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0">
            <p className="app-user-name truncate text-sm font-medium text-white">{user.name}</p>
            <p className="app-user-role truncate text-xs text-violet-200/50">{user.roleName}</p>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="smart-pos-shell flex min-h-screen" data-theme={colorTheme === "dark" ? "smart-pos" : "smart-pos-light"}>
      {/* Desktop sidebar */}
      <aside className="app-sidebar-frame hidden w-[264px] shrink-0 border-r border-violet-200/10 bg-[#171033] lg:sticky lg:top-0 lg:block lg:h-screen">{sidebar}</aside>

      {/* Mobile sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="app-sidebar-frame absolute left-0 top-0 h-full w-[264px] border-r border-violet-200/10 bg-[#171033] shadow-2xl">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header ref={headerRef} className="app-header sticky top-0 z-30 flex h-[68px] items-center gap-3 border-b border-violet-200/10 bg-[#1c153b]/95 px-4 backdrop-blur lg:px-8">
          <button
            className="rounded-xl p-2 text-violet-100 transition-colors hover:bg-white/10 lg:hidden"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <nav aria-label="Breadcrumb" className="hidden min-w-0 flex-1 items-center gap-1 text-sm md:flex">
            <Link href="/dashboard" className="text-violet-200/55 hover:text-white">
              Home
            </Link>
            {segments.map((segment, index) => {
              const href = `/${segments.slice(0, index + 1).join("/")}`;
              const isLast = index === segments.length - 1;
              return (
                <span key={href} className="flex min-w-0 items-center gap-1">
                  <span className="text-violet-200/30">/</span>
                  {isLast ? (
                    <span className="truncate font-medium text-white">{titleize(segment)}</span>
                  ) : (
                    <Link href={href} className="truncate text-violet-200/55 hover:text-white">
                      {titleize(segment)}
                    </Link>
                  )}
                </span>
              );
            })}
          </nav>

          <div className="flex min-w-0 flex-1 items-center justify-end gap-2 sm:gap-3">
            <div className="relative hidden min-w-0 flex-1 max-w-sm sm:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-violet-200/45" />
              <input
                type="search"
                value={headerSearch}
                onChange={(event) => setHeaderSearch(event.target.value)}
                onFocus={() => setOpenPanel(null)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setHeaderSearch("");
                  if (event.key === "Enter" && searchResults[0]) {
                    router.push(searchResults[0].href);
                    closePanel();
                  }
                }}
                placeholder="Search pages..."
                aria-label="Search pages"
                aria-expanded={Boolean(headerSearch.trim())}
                className="h-10 w-full rounded-xl border border-violet-200/10 bg-[#110c27]/80 pl-10 pr-3 text-sm text-white placeholder:text-violet-200/40 outline-none transition focus:border-cyan-300/40 focus:ring-2 focus:ring-cyan-400/10"
              />
              {headerSearch.trim() && (
                <div className="app-popover absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-xl border border-violet-200/10 bg-[#211a46] p-1.5 shadow-2xl shadow-black/30">
                  {searchResults.length ? searchResults.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={closePanel}
                        className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-violet-100/80 hover:bg-white/[0.07] hover:text-white"
                      >
                        <Icon className="h-4 w-4 text-cyan-200/70" />
                        {item.label}
                      </Link>
                    );
                  }) : <p className="px-3 py-2.5 text-sm text-violet-200/55">No matching pages.</p>}
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenPanel(openPanel === "apps" ? null : "apps")}
                aria-label="Open apps"
                aria-expanded={openPanel === "apps"}
                className="rounded-xl p-2.5 text-violet-100/70 transition hover:bg-white/[0.07] hover:text-white"
              >
                <Grid2X2 className="h-[18px] w-[18px]" />
              </button>
              {openPanel === "apps" && (
                <div className="app-popover absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border border-violet-200/10 bg-[#211a46] p-3 shadow-2xl shadow-black/30">
                  <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-violet-200/45">Quick access</p>
                  <div className="grid grid-cols-3 gap-1">
                    {accessibleItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link key={item.href} href={item.href} onClick={closePanel} className="flex flex-col items-center gap-2 rounded-xl px-2 py-3 text-center text-[11px] text-violet-100/75 hover:bg-white/[0.07] hover:text-white">
                          <Icon className="h-5 w-5 text-cyan-200/80" />
                          <span className="line-clamp-2">{item.label}</span>
                        </Link>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {settingsItems.length > 0 && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenPanel(openPanel === "settings" ? null : "settings")}
                  aria-label="Open administration settings"
                  aria-expanded={openPanel === "settings"}
                  className="rounded-xl p-2.5 text-violet-100/70 transition hover:bg-white/[0.07] hover:text-white"
                >
                  <Settings className="h-[18px] w-[18px]" />
                </button>
                {openPanel === "settings" && (
                  <div className="app-popover absolute right-0 top-full z-50 mt-2 w-56 rounded-xl border border-violet-200/10 bg-[#211a46] p-1.5 shadow-2xl shadow-black/30">
                    <p className="px-3 py-2 text-xs font-semibold uppercase tracking-wider text-violet-200/45">Administration</p>
                    {settingsItems.map((item) => {
                      const Icon = item.icon;
                      return (
                        <Link key={item.href} href={item.href} onClick={closePanel} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-violet-100/80 hover:bg-white/[0.07] hover:text-white">
                          <Icon className="h-4 w-4 text-violet-200/60" />
                          {item.label}
                        </Link>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={toggleColorTheme}
              aria-label={`Switch to ${colorTheme === "dark" ? "light" : "dark"} mode`}
              aria-pressed={colorTheme === "light"}
              title={`Switch to ${colorTheme === "dark" ? "light" : "dark"} mode`}
              className="rounded-xl p-2.5 text-violet-100/70 transition hover:bg-white/[0.07] hover:text-white"
            >
              {colorTheme === "dark" ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
            </button>

            {user.permissions.includes("inventory.view") && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setOpenPanel(openPanel === "notifications" ? null : "notifications")}
                  aria-label={`Stock alerts${lowStockItems.length ? `, ${lowStockItems.length} low-stock items` : ""}`}
                  aria-expanded={openPanel === "notifications"}
                  className="relative rounded-xl p-2.5 text-violet-100/70 transition hover:bg-white/[0.07] hover:text-white"
                >
                  <Bell className="h-[18px] w-[18px]" />
                  {lowStockItems.length > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-pink-400 ring-2 ring-[#1c153b]" />}
                </button>
                {openPanel === "notifications" && (
                  <div className="app-popover absolute right-0 top-full z-50 mt-2 w-[min(22rem,calc(100vw-2rem))] rounded-2xl border border-violet-200/10 bg-[#211a46] p-3 shadow-2xl shadow-black/30">
                    <div className="flex items-center justify-between px-2 pb-2">
                      <p className="text-sm font-semibold text-white">Stock alerts</p>
                      <span className="rounded-full bg-pink-500/15 px-2 py-0.5 text-xs font-semibold text-pink-200">{lowStockItems.length}</span>
                    </div>
                    {lowStockError ? (
                      <p role="alert" className="px-2 py-3 text-sm text-rose-200">{lowStockError}</p>
                    ) : lowStockItems.length === 0 ? (
                      <p className="px-2 py-3 text-sm text-violet-200/60">No low-stock items.</p>
                    ) : (
                      <div className="max-h-64 space-y-1 overflow-y-auto">
                        {lowStockItems.slice(0, 6).map((item) => (
                          <Link key={item.id} href="/inventory" onClick={closePanel} className="flex items-start gap-3 rounded-xl px-2 py-2.5 hover:bg-white/[0.06]">
                            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                            <span className="min-w-0">
                              <span className="block truncate text-sm text-white">{item.variant.product.name} · {item.variant.name}</span>
                              <span className="block text-xs text-violet-200/55">Stock {item.quantity} / reorder at {item.reorderLevel}</span>
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                    <Link href="/inventory" onClick={closePanel} className="mt-2 block rounded-lg border-t border-violet-200/10 px-2 pt-3 text-xs font-semibold text-cyan-200 hover:text-white">
                      View inventory
                    </Link>
                  </div>
                )}
              </div>
            )}

            <div className="relative">
              <button
                type="button"
                onClick={() => setOpenPanel(openPanel === "profile" ? null : "profile")}
                aria-label="Open profile menu"
                aria-expanded={openPanel === "profile"}
                className="flex items-center gap-2 rounded-xl p-1.5 text-violet-100/70 transition hover:bg-white/[0.07] hover:text-white"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-cyan-300 via-violet-400 to-fuchsia-500 text-[11px] font-bold text-white ring-2 ring-white/10">
                  {user.name.split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}
                </span>
                <ChevronDown className="hidden h-3.5 w-3.5 sm:block" />
              </button>
              {openPanel === "profile" && (
                <div className="app-popover absolute right-0 top-full z-50 mt-2 w-60 rounded-xl border border-violet-200/10 bg-[#211a46] p-2 shadow-2xl shadow-black/30">
                  <div className="border-b border-violet-200/10 px-3 py-2.5">
                    <p className="truncate text-sm font-semibold text-white">{user.name}</p>
                    <p className="truncate text-xs text-violet-200/55">{user.email}</p>
                    <p className="mt-1 text-[11px] text-cyan-200/70">{user.roleName}</p>
                  </div>
                  {branchOptions.length > 0 && (
                    <div className="border-b border-violet-200/10 px-3 py-2.5">
                      <label className="block text-[11px] font-semibold uppercase tracking-wide text-violet-200/55">
                        Active branch
                        <select
                          value={user.activeBranchId ?? user.branchId ?? ""}
                          disabled={switchingBranch}
                          onChange={(event) => void switchActiveBranch(event.target.value)}
                          className="mt-1.5 w-full rounded-lg border border-violet-200/15 bg-[#181233] px-2 py-2 text-xs text-white"
                        >
                          {branchOptions.map((branch) => (
                            <option key={branch.id} value={branch.id}>{branch.name}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => { closePanel(); void logout(); }}
                    className="mt-1 flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-rose-200/80 hover:bg-rose-400/10 hover:text-rose-100"
                  >
                    <LogOut className="h-4 w-4" />
                    Sign out
                  </button>
                </div>
              )}
            </div>

          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8">
          <div className="mx-auto w-full max-w-[1600px]">{children}</div>
        </main>
      </div>
    </div>
  );
}

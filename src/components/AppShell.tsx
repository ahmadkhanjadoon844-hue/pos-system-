"use client";

import clsx from "clsx";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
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
} from "lucide-react";
import { api } from "@/lib/client";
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

const NAV: NavSection[] = [
  {
    heading: "Main",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, permission: "dashboard.view" },
      { href: "/pos", label: "Point of Sale", icon: ShoppingCart, permission: "pos.access" },
      { href: "/sales", label: "Sales", icon: ReceiptText, permission: "sales.view" },
      { href: "/returns", label: "Returns", icon: Undo2, permission: "returns.view" },
    ],
  },
  {
    heading: "Catalog",
    items: [
      { href: "/products", label: "Products", icon: Package, permission: "products.view" },
      { href: "/categories", label: "Categories", icon: Tags, permission: "categories.view" },
      { href: "/inventory", label: "Inventory", icon: Warehouse, permission: "inventory.view" },
    ],
  },
  {
    heading: "Operations",
    items: [
      { href: "/purchases", label: "Purchases", icon: ClipboardList, permission: "purchases.view" },
      { href: "/suppliers", label: "Suppliers", icon: Truck, permission: "suppliers.view" },
      { href: "/customers", label: "Customers", icon: Users, permission: "customers.view" },
      { href: "/expenses", label: "Expenses", icon: Wallet, permission: "expenses.view" },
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
  const [mobileOpen, setMobileOpen] = useState(false);

  const sections = NAV.map((section) => ({
    ...section,
    items: section.items.filter((item) => user.permissions.includes(item.permission)),
  })).filter((section) => section.items.length > 0);

  const segments = pathname.split("/").filter(Boolean);

  async function logout() {
    try {
      await api.post("/api/auth/logout");
      router.push("/login");
      router.refresh();
    } catch {
      toast("Failed to sign out", "error");
    }
  }

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center gap-2 border-b border-slate-800 px-5">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-sm font-bold text-white">
          P
        </div>
        <span className="text-lg font-semibold text-white">POS System</span>
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-4">
        {sections.map((section) => (
          <div key={section.heading}>
            <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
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
                        "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                        active
                          ? "bg-brand-600 text-white"
                          : "text-slate-300 hover:bg-slate-800 hover:text-white",
                      )}
                    >
                      <Icon className="h-4 w-4" />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-slate-800 p-3">
        <div className="rounded-lg bg-slate-800 px-3 py-2">
          <p className="truncate text-sm font-medium text-white">{user.name}</p>
          <p className="truncate text-xs text-slate-400">{user.roleName}</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 bg-slate-900 lg:block">{sidebar}</aside>

      {/* Mobile sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setMobileOpen(false)} />
          <aside className="absolute left-0 top-0 h-full w-64 bg-slate-900">{sidebar}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-slate-200 bg-white px-4 lg:px-6">
          <button
            className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>

          <nav aria-label="Breadcrumb" className="flex min-w-0 flex-1 items-center gap-1 text-sm">
            <Link href="/dashboard" className="text-slate-500 hover:text-slate-800">
              Home
            </Link>
            {segments.map((segment, index) => {
              const href = `/${segments.slice(0, index + 1).join("/")}`;
              const isLast = index === segments.length - 1;
              return (
                <span key={href} className="flex min-w-0 items-center gap-1">
                  <span className="text-slate-300">/</span>
                  {isLast ? (
                    <span className="truncate font-medium text-slate-800">{titleize(segment)}</span>
                  ) : (
                    <Link href={href} className="truncate text-slate-500 hover:text-slate-800">
                      {titleize(segment)}
                    </Link>
                  )}
                </span>
              );
            })}
          </nav>

          <div className="flex items-center gap-3">
            <div className="hidden text-right sm:block">
              <p className="text-sm font-medium text-slate-800">{user.name}</p>
              <p className="text-xs text-slate-500">{user.roleName}</p>
            </div>
            <button
              onClick={logout}
              className="flex items-center gap-2 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6">{children}</main>
      </div>
    </div>
  );
}

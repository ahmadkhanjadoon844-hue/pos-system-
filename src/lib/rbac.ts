// RBAC: permission catalog + role presets + pure authorization helpers.

export interface PermissionDef {
  key: string;
  module: string;
  action: string;
  description: string;
}

function p(module: string, action: string, description: string): PermissionDef {
  return { key: `${module}.${action}`, module, action, description };
}

export const PERMISSIONS: PermissionDef[] = [
  p("dashboard", "view", "View the dashboard"),

  p("pos", "access", "Access the POS billing screen"),

  p("products", "view", "View products"),
  p("products", "create", "Create products"),
  p("products", "update", "Update products"),
  p("products", "delete", "Delete products"),

  p("categories", "view", "View categories"),
  p("categories", "create", "Create categories"),
  p("categories", "update", "Update categories"),
  p("categories", "delete", "Delete categories"),

  p("inventory", "view", "View inventory"),
  p("inventory", "adjust", "Adjust inventory levels"),

  p("suppliers", "view", "View suppliers"),
  p("suppliers", "create", "Create suppliers"),
  p("suppliers", "update", "Update suppliers"),
  p("suppliers", "delete", "Delete suppliers"),

  p("purchases", "view", "View purchases"),
  p("purchases", "create", "Create purchases"),
  p("purchases", "update", "Update purchases"),
  p("purchases", "delete", "Delete purchases"),
  p("purchases", "receive", "Receive purchase stock"),

  p("customers", "view", "View customers"),
  p("customers", "create", "Create customers"),
  p("customers", "update", "Update customers"),
  p("customers", "delete", "Delete customers"),

  p("sales", "view", "View sales"),
  p("sales", "create", "Create sales"),
  p("sales", "refund", "Refund sales"),

  p("orders", "view", "View and search orders"),
  p("orders", "update", "Update order fulfillment statuses"),

  p("returns", "view", "View returns"),
  p("returns", "create", "Create returns"),

  p("expenses", "view", "View expenses"),
  p("expenses", "create", "Create expenses"),
  p("expenses", "update", "Update expenses"),
  p("expenses", "delete", "Delete expenses"),

  p("reports", "view", "View reports"),

  p("branches", "view", "View branches"),
  p("branches", "create", "Create branches"),
  p("branches", "update", "Update branches"),
  p("branches", "delete", "Delete branches"),

  p("users", "view", "View users"),
  p("users", "create", "Create users"),
  p("users", "update", "Update users"),
  p("users", "delete", "Delete users"),

  p("roles", "view", "View roles"),
  p("roles", "create", "Create roles"),
  p("roles", "update", "Update roles"),
  p("roles", "delete", "Delete roles"),

  p("audit", "view", "View audit logs"),

  p("attendance", "view", "View attendance"),
  p("attendance", "manage", "Clock employees in and out"),
  p("shifts", "view", "View shifts"),
  p("shifts", "manage", "Manage employee shifts"),
  p("backups", "manage", "Create and restore encrypted backups"),
  p("subscription", "manage", "Manage subscription and licensing"),
  p("cash.register", "manage", "Open and close cash registers"),
];

export const ALL_PERMISSION_KEYS = PERMISSIONS.map((perm) => perm.key);

export const ROLE_ADMIN = "Admin";
export const ROLE_MANAGER = "Manager";
export const ROLE_CASHIER = "Cashier";

export interface RolePreset {
  name: string;
  description: string;
  permissions: string[];
}

const MANAGER_EXCLUDED = new Set([
  "users.create",
  "users.update",
  "users.delete",
  "roles.create",
  "roles.update",
  "roles.delete",
  "branches.create",
  "branches.update",
  "branches.delete",
]);

export const ROLE_PRESETS: RolePreset[] = [
  {
    name: ROLE_ADMIN,
    description: "Full system access",
    permissions: ALL_PERMISSION_KEYS,
  },
  {
    name: ROLE_MANAGER,
    description: "Manage catalog, inventory, purchasing and reporting",
    permissions: ALL_PERMISSION_KEYS.filter((key) => !MANAGER_EXCLUDED.has(key)),
  },
  {
    name: ROLE_CASHIER,
    description: "Operate the POS and handle customers",
    permissions: [
      "dashboard.view",
      "pos.access",
      "products.view",
      "categories.view",
      "inventory.view",
      "customers.view",
      "customers.create",
      "customers.update",
      "sales.view",
      "sales.create",
      "orders.view",
      "orders.update",
      "returns.view",
      "returns.create",
      "cash.register.manage",
    ],
  },
];

/** Pure permission check used by both API guards and tests. */
export function hasPermission(
  permissions: string[] | undefined | null,
  required: string | string[] | null,
): boolean {
  if (!required) return true;
  const perms = permissions ?? [];
  if (Array.isArray(required)) return required.every((r) => perms.includes(r));
  return perms.includes(required);
}

/**
 * Branch scope: users without global branch access are limited to their own
 * branch. Admin/Manager with branch management permission see all branches.
 */
export function canAccessAllBranches(permissions: string[]): boolean {
  return permissions.includes("branches.update") || permissions.includes("branches.create");
}

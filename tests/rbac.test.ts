import { describe, expect, it } from "vitest";
import {
  ALL_PERMISSION_KEYS,
  ROLE_PRESETS,
  canAccessAllBranches,
  hasPermission,
} from "@/lib/rbac";

describe("hasPermission", () => {
  it("grants when the permission is present", () => {
    expect(hasPermission(["products.view", "products.create"], "products.create")).toBe(true);
  });

  it("denies when the permission is missing", () => {
    expect(hasPermission(["products.view"], "products.delete")).toBe(false);
  });

  it("treats a null requirement as public", () => {
    expect(hasPermission([], null)).toBe(true);
  });

  it("requires every permission in an array requirement", () => {
    expect(hasPermission(["a", "b"], ["a", "b"])).toBe(true);
    expect(hasPermission(["a"], ["a", "b"])).toBe(false);
  });

  it("handles undefined permission lists safely", () => {
    expect(hasPermission(undefined, "products.view")).toBe(false);
    expect(hasPermission(undefined, null)).toBe(true);
  });
});

describe("role presets", () => {
  it("gives Admin every permission", () => {
    const admin = ROLE_PRESETS.find((preset) => preset.name === "Admin");
    expect(admin).toBeDefined();
    expect(admin!.permissions.sort()).toEqual([...ALL_PERMISSION_KEYS].sort());
  });

  it("does not give Cashier destructive permissions", () => {
    const cashier = ROLE_PRESETS.find((preset) => preset.name === "Cashier")!;
    expect(cashier.permissions).toContain("pos.access");
    expect(cashier.permissions).not.toContain("products.delete");
    expect(cashier.permissions).not.toContain("users.create");
    expect(cashier.permissions).not.toContain("roles.update");
  });

  it("limits Manager from user and role administration", () => {
    const manager = ROLE_PRESETS.find((preset) => preset.name === "Manager")!;
    expect(manager.permissions).toContain("purchases.receive");
    expect(manager.permissions).not.toContain("users.create");
    expect(manager.permissions).not.toContain("roles.update");
  });
});

describe("branch access", () => {
  it("allows cross-branch for branch administrators", () => {
    expect(canAccessAllBranches(["branches.update"])).toBe(true);
    expect(canAccessAllBranches(["branches.create"])).toBe(true);
  });

  it("restricts ordinary roles to their own branch", () => {
    expect(canAccessAllBranches(["pos.access", "sales.view"])).toBe(false);
  });
});

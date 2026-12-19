// System-essential seed: permissions, roles, initial admin, default branch and
// default tax configuration. NO demo products/customers/sales are created.
import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { PERMISSIONS, ROLE_ADMIN, ROLE_PRESETS } from "../src/lib/rbac";

// Load .env when the file is executed directly (tsx) rather than via the Prisma CLI.
const loadEnv = (process as NodeJS.Process & { loadEnvFile?: () => void }).loadEnvFile;
if (typeof loadEnv === "function") {
  try {
    loadEnv.call(process);
  } catch {
    // Environment already provided by the shell.
  }
}

const prisma = new PrismaClient();

async function main() {
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? "").trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? "";
  const adminName = process.env.SEED_ADMIN_NAME ?? "Administrator";
  const branchName = process.env.SEED_BRANCH_NAME ?? "Main Branch";
  const branchCode = process.env.SEED_BRANCH_CODE ?? "MAIN";

  if (!adminEmail || !adminPassword) {
    throw new Error(
      "SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be set in the environment (.env)",
    );
  }

  // 1. Permissions
  for (const permission of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { key: permission.key },
      update: {
        module: permission.module,
        action: permission.action,
        description: permission.description,
      },
      create: permission,
    });
  }
  const allPermissions = await prisma.permission.findMany();
  const permissionIdByKey = new Map(allPermissions.map((p) => [p.key, p.id]));

  // 2. Roles + their permissions
  for (const preset of ROLE_PRESETS) {
    const role = await prisma.role.upsert({
      where: { name: preset.name },
      update: { description: preset.description, isSystem: true },
      create: { name: preset.name, description: preset.description, isSystem: true },
    });

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    const rows = preset.permissions
      .map((key) => permissionIdByKey.get(key))
      .filter((id): id is string => Boolean(id))
      .map((permissionId) => ({ roleId: role.id, permissionId }));

    if (rows.length > 0) {
      await prisma.rolePermission.createMany({ data: rows });
    }
  }

  // 3. Default branch
  const branch = await prisma.branch.upsert({
    where: { code: branchCode },
    update: { name: branchName },
    create: { name: branchName, code: branchCode },
  });

  // 4. Default tax configuration
  const existingDefault = await prisma.taxRate.findFirst({ where: { isDefault: true } });
  if (!existingDefault) {
    await prisma.taxRate.create({
      data: { name: "Standard", rate: 0, isDefault: true },
    });
  }

  const existingSubscription = await prisma.subscription.findFirst();
  if (!existingSubscription) {
    await prisma.subscription.create({
      data: {
        businessName: "My POS Business",
        plan: "TRIAL",
        status: "TRIAL",
        trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
      },
    });
  }

  // 5. Initial admin user
  const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: ROLE_ADMIN } });
  const passwordHash = await bcrypt.hash(adminPassword, 10);

  await prisma.user.upsert({
    where: { email: adminEmail },
    update: {
      name: adminName,
      roleId: adminRole.id,
      branchId: branch.id,
      isActive: true,
    },
    create: {
      name: adminName,
      email: adminEmail,
      passwordHash,
      roleId: adminRole.id,
      branchId: branch.id,
      isActive: true,
    },
  });

  console.log(`Seed complete. Admin: ${adminEmail}`);
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

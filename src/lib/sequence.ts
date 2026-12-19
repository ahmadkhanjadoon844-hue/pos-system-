import prisma from "./db";

type ReferenceModel = "sale" | "purchase" | "return" | "payment" | "transfer";

/** Generate a unique, human-readable reference such as SALE-20260101-AB12C. */
export async function generateReference(prefix: string, model: ReferenceModel): Promise<string> {
  const now = new Date();
  const ymd = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, "0")}${String(
    now.getDate(),
  ).padStart(2, "0")}`;

  for (let attempt = 0; attempt < 6; attempt += 1) {
    const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
    const reference = `${prefix}-${ymd}-${rand}`;
    const existing =
      model === "sale"
        ? await prisma.sale.findUnique({ where: { reference }, select: { id: true } })
        : model === "purchase"
          ? await prisma.purchase.findUnique({ where: { reference }, select: { id: true } })
          : model === "return"
            ? await prisma.return.findUnique({ where: { reference }, select: { id: true } })
            : model === "payment"
              ? await prisma.payment.findUnique({ where: { receiptReference: reference }, select: { id: true } })
              : await prisma.stockTransfer.findUnique({ where: { reference }, select: { id: true } });
    if (!existing) return reference;
  }

  return `${prefix}-${ymd}-${Date.now().toString(36).toUpperCase()}`;
}

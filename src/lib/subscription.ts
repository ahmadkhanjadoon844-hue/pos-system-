export type SubscriptionStatus = "TRIAL" | "ACTIVE" | "SUSPENDED" | "EXPIRED";

export function subscriptionRestricted(
  status: string,
  expiresAt: Date | null,
  now = new Date(),
): boolean {
  return status === "SUSPENDED" || status === "EXPIRED" ||
    (expiresAt !== null && expiresAt < now);
}

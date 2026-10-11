// Shared report helpers: date-range parsing and time bucketing.

export type GroupBy = "day" | "week" | "month";

export interface DateRange {
  from: Date;
  to: Date;
}

export function parseRange(
  searchParams: URLSearchParams,
  defaultDays = 30,
): DateRange {
  const fromParam = searchParams.get("from");
  const toParam = searchParams.get("to");

  const to = toParam ? new Date(`${toParam}T23:59:59.999Z`) : new Date();
  let from: Date;
  if (fromParam) {
    from = new Date(`${fromParam}T00:00:00.000Z`);
  } else {
    from = new Date(to);
    from.setUTCDate(from.getUTCDate() - (defaultDays - 1));
    from.setUTCHours(0, 0, 0, 0);
  }
  return { from, to };
}

export function parseGroupBy(value: string | null): GroupBy {
  if (value === "week" || value === "month") return value;
  return "day";
}

export function bucketKey(date: Date, groupBy: GroupBy): string {
  if (groupBy === "month") {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  if (groupBy === "week") {
    const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    const dayNum = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const week = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
    return `${d.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
  }
  return date.toISOString().slice(0, 10);
}

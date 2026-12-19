import { ApiError } from "./api";

// Shared report helpers: date-range parsing and time bucketing.
export type GroupBy = "day" | "week" | "month" | "year";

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

  const to = toParam ? parseDate(toParam, true) : new Date();
  let from: Date;
  if (fromParam) {
    from = parseDate(fromParam, false);
  } else {
    from = new Date(to);
    from.setUTCDate(from.getUTCDate() - (defaultDays - 1));
    from.setUTCHours(0, 0, 0, 0);
  }
  if (from > to) throw new ApiError(400, "The report start date must be on or before the end date");
  return { from, to };
}

function parseDate(value: string, endOfDay: boolean): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new ApiError(400, "Report dates must use YYYY-MM-DD format");
  }
  const date = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new ApiError(400, "Report date is invalid");
  }
  return date;
}

export function parseGroupBy(value: string | null): GroupBy {
  if (value === "week" || value === "month" || value === "year") return value;
  return "day";
}

export function bucketKey(date: Date, groupBy: GroupBy): string {
  if (groupBy === "year") {
    return String(date.getUTCFullYear());
  }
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

export function bucketKeysInRange(from: Date, to: Date, groupBy: GroupBy): string[] {
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));

  if (groupBy === "week") {
    const daysFromMonday = (cursor.getUTCDay() + 6) % 7;
    cursor.setUTCDate(cursor.getUTCDate() - daysFromMonday);
  } else if (groupBy === "month") {
    cursor.setUTCDate(1);
  } else if (groupBy === "year") {
    cursor.setUTCMonth(0, 1);
  }

  const keys: string[] = [];
  while (cursor <= to) {
    if (keys.length === 500) {
      throw new ApiError(400, "Choose a shorter date range or a broader reporting interval");
    }
    keys.push(bucketKey(cursor, groupBy));
    if (groupBy === "day") cursor.setUTCDate(cursor.getUTCDate() + 1);
    else if (groupBy === "week") cursor.setUTCDate(cursor.getUTCDate() + 7);
    else if (groupBy === "month") cursor.setUTCMonth(cursor.getUTCMonth() + 1);
    else cursor.setUTCFullYear(cursor.getUTCFullYear() + 1);
  }
  return keys;
}

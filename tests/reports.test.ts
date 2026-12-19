import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { bucketKey, bucketKeysInRange, parseGroupBy, parseRange } from "@/lib/reports";

describe("report date ranges", () => {
  it("includes the entire selected UTC date range", () => {
    const range = parseRange(new URLSearchParams("from=2026-10-01&to=2026-10-03"));

    expect(range.from.toISOString()).toBe("2026-10-01T00:00:00.000Z");
    expect(range.to.toISOString()).toBe("2026-10-03T23:59:59.999Z");
  });

  it.each(["2026-02-30", "not-a-date"])("rejects invalid date %s", (date) => {
    expect(() => parseRange(new URLSearchParams(`from=${date}`))).toThrow(ApiError);
  });

  it("rejects a start date after the end date", () => {
    expect(() =>
      parseRange(new URLSearchParams("from=2026-10-03&to=2026-10-01")),
    ).toThrow("start date must be on or before");
  });
});

describe("report time buckets", () => {
  it("supports daily, weekly, monthly, and yearly groupings", () => {
    const date = new Date("2026-01-01T12:00:00.000Z");

    expect(bucketKey(date, "day")).toBe("2026-01-01");
    expect(bucketKey(date, "week")).toBe("2026-W01");
    expect(bucketKey(date, "month")).toBe("2026-01");
    expect(bucketKey(date, "year")).toBe("2026");
    expect(parseGroupBy("year")).toBe("year");
  });

  it("fills empty date buckets and aligns weekly buckets to Monday", () => {
    expect(
      bucketKeysInRange(
        new Date("2026-10-04T00:00:00.000Z"),
        new Date("2026-10-08T23:59:59.999Z"),
        "week",
      ),
    ).toEqual(["2026-W40", "2026-W41"]);
    expect(
      bucketKeysInRange(
        new Date("2026-01-15T00:00:00.000Z"),
        new Date("2026-03-02T23:59:59.999Z"),
        "month",
      ),
    ).toEqual(["2026-01", "2026-02", "2026-03"]);
  });
});

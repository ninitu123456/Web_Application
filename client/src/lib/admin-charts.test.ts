import { describe, expect, it } from "vitest";
import { barScale, distribution } from "./admin-charts";
describe("admin aggregate chart data", () => {
  it("uses actual state counts for the donut total and segment proportions", () => {
    const chart = distribution([
      { label: "Đang mở", count: 3 },
      { label: "Đã đóng", count: 1 },
      { label: "Đã trao lại", count: 0 },
    ]);
    expect(chart.total).toBe(4);
    expect(chart.background).toContain("0% 75%");
    expect(chart.background).toContain("75% 100%");
    expect(chart.background).not.toMatch(/NaN|Infinity/);
  });
  it("renders an explicit zero total without dividing by zero", () => {
    expect(distribution([])).toEqual({ total: 0, background: "#e6ecf8" });
    expect(distribution([{ label: "Chờ", count: 0 }])).toEqual({
      total: 0,
      background: "#e6ecf8",
    });
    expect(barScale([])).toBe(1);
    expect(barScale([0, 0])).toBe(1);
  });
  it("scales sparse daily counts without inventing missing days or a date range", () => {
    const counts = [2, 19, 0, 5];
    expect(barScale(counts)).toBe(19);
    expect(counts).toEqual([2, 19, 0, 5]);
  });
});

describe("filled chart days", () => {
  it("keeps every day of the window, including days without activity", async () => {
    const { fillDays, niceMax } = await import("./admin-charts");
    const rows = fillDays(
      [{ date: "2026-11-29", count: 5 }],
      30,
      new Date("2026-11-29T10:00:00Z"),
    );
    expect(rows).toHaveLength(30);
    expect(rows[0]).toEqual({ date: "2026-10-31", count: 0 });
    expect(rows.at(-1)).toEqual({ date: "2026-11-29", count: 5 });
    expect(niceMax([0])).toBe(4);
    expect(niceMax([7])).toBe(8);
    expect(niceMax([14])).toBe(20);
  });
});

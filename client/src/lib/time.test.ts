import { describe, expect, it } from "vitest";
import { dayLabel, rowTime, timeAgo } from "./time";

// 29/11/2026 10:00 in Ho Chi Minh City.
const now = Date.parse("2026-11-29T03:00:00Z");

describe("time labels", () => {
  it("counts back from now", () => {
    expect(timeAgo("2026-11-29T02:59:45Z", now)).toBe("vừa xong");
    expect(timeAgo("2026-11-29T02:55:00Z", now)).toBe("5 phút trước");
    expect(timeAgo("2026-11-28T23:00:00Z", now)).toBe("4 giờ trước");
    expect(timeAgo("2026-11-27T03:00:00Z", now)).toBe("2 ngày trước");
    expect(timeAgo("2026-11-01T03:00:00Z", now)).toBe("01/11/2026");
  });

  it("groups by local calendar day", () => {
    expect(dayLabel("2026-11-28T17:30:00Z", now)).toBe("Hôm nay");
    expect(dayLabel("2026-11-28T13:14:00Z", now)).toBe("Hôm qua");
    expect(dayLabel("2026-11-20T13:14:00Z", now)).toBe("20/11/2026");
  });

  it("uses minutes today and the clock time before today", () => {
    expect(rowTime("2026-11-29T02:59:00Z", now)).toBe("1 phút");
    expect(rowTime("2026-11-28T13:14:00Z", now)).toBe("20:14");
  });
});

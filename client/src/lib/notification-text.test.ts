import { describe, expect, it } from "vitest";
import { notificationText, stripEntityId } from "./notification-text";
import type { Notification } from "./extended-types";

const row = (patch: Partial<Notification>): Notification => ({
  id: 1,
  type: "NEW_CLAIM",
  message: "Có yêu cầu nhận đồ mới (#12).",
  isRead: false,
  createdAt: "2026-11-29T00:00:00Z",
  ...patch,
});
const plain = (value: ReturnType<typeof notificationText>) =>
  value.parts.map((part) => part.text).join("");

describe("notification text", () => {
  it("strips the stored database ID from older messages", () => {
    expect(stripEntityId("Có yêu cầu nhận đồ mới (#12).")).toBe(
      "Có yêu cầu nhận đồ mới.",
    );
    expect(stripEntityId("Có gợi ý ghép nối mới.")).toBe(
      "Có gợi ý ghép nối mới.",
    );
  });

  it("writes claim sentences with bold names", () => {
    const text = notificationText(
      row({ itemTitle: "Bình giữ nhiệt", actorName: "Phạm Đức Minh" }),
    );
    expect(plain(text)).toBe("Phạm Đức Minh muốn nhận lại Bình giữ nhiệt.");
    expect(text.parts.filter((part) => part.strong).map((p) => p.text)).toEqual(
      ["Phạm Đức Minh", "Bình giữ nhiệt"],
    );
    expect(text.sub).toBe("Kiểm tra bằng chứng và duyệt yêu cầu");
    const approved = notificationText(
      row({ type: "CLAIM_APPROVED", itemTitle: "Tai nghe", actorName: "Lan" }),
    );
    expect(plain(approved)).toBe("Lan đã chấp thuận yêu cầu nhận Tai nghe.");
  });

  it("shows a rejection reason only when there is one", () => {
    const base = { type: "CLAIM_REJECTED", itemTitle: "Máy tính Casio" };
    expect(notificationText(row({ ...base, reason: "Sai màu" })).sub).toBe(
      "Lý do: Sai màu",
    );
    expect(notificationText(row(base)).sub).not.toContain("Lý do");
  });

  it("describes AI matches with the other post when it is public", () => {
    const text = notificationText(
      row({
        type: "NEW_MATCH",
        itemTitle: "AirPods",
        matchTitle: "Tai nghe trắng",
        matchLocation: "Thư viện",
      }),
    );
    expect(plain(text)).toBe("AI tìm thấy tin có thể trùng với AirPods.");
    expect(text.sub).toBe("Tai nghe trắng · Thư viện");
    expect(
      notificationText(row({ type: "NEW_MATCH", itemTitle: "AirPods" })).sub,
    ).toBeNull();
  });

  it("falls back to the stored sentence without its ID", () => {
    for (const type of ["NEW_CLAIM", "ITEM_HIDDEN", "SOMETHING_NEW"]) {
      const text = notificationText(row({ type }));
      expect(plain(text)).toBe("Có yêu cầu nhận đồ mới.");
      expect(plain(text)).not.toContain("#");
    }
  });
});

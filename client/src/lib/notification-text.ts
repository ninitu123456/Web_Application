import type { Notification } from "./extended-types";

/** A run of text; `strong` runs are names that the row shows in bold. */
export type TextPart = { text: string; strong?: boolean };
export interface NotificationText {
  parts: TextPart[];
  sub: string | null;
}

/** Older rows were stored as "<message> (#<id>)." — never show that ID. */
export function stripEntityId(message: string) {
  const text = message.replace(/\s*\(#\d+\)\.?\s*$/, "").trim();
  return text && !/[.!?…]$/.test(text) ? `${text}.` : text;
}

const b = (text: string): TextPart => ({ text, strong: true });
const t = (text: string): TextPart => ({ text });

/** Sentence and second line for one notification, built from its type and names. */
export function notificationText(row: Notification): NotificationText {
  const item = row.itemTitle?.trim();
  const actor = row.actorName?.trim();
  const fallback = { parts: [t(stripEntityId(row.message))], sub: null };
  switch (row.type) {
    case "NEW_CLAIM":
      if (!item || !actor) return fallback;
      return {
        parts: [b(actor), t(" muốn nhận lại "), b(item), t(".")],
        sub: "Kiểm tra bằng chứng và duyệt yêu cầu",
      };
    case "CLAIM_APPROVED":
      if (!item || !actor) return fallback;
      return {
        parts: [b(actor), t(" đã chấp thuận yêu cầu nhận "), b(item), t(".")],
        sub: "Hẹn lịch để nhận lại đồ của bạn",
      };
    case "CLAIM_REJECTED":
      if (!item) return fallback;
      return {
        parts: [t("Yêu cầu nhận "), b(item), t(" đã bị từ chối.")],
        sub: row.reason?.trim()
          ? `Lý do: ${row.reason.trim()}`
          : "Bạn có thể tiếp tục tìm trong Khám phá",
      };
    case "CLAIM_COMPLETED":
      if (!item) return fallback;
      return {
        parts: [t("Đã hoàn tất bàn giao "), b(item), t(".")],
        sub: "Cả hai bên đã xác nhận",
      };
    case "NEW_MATCH":
    case "AI_VISUAL_SIMILAR_ITEM": {
      if (!item) return fallback;
      const match = [row.matchTitle, row.matchLocation]
        .map((value) => value?.trim())
        .filter(Boolean)
        .join(" · ");
      return {
        parts: [t("AI tìm thấy tin có thể trùng với "), b(item), t(".")],
        sub: match || null,
      };
    }
    default: {
      const message = stripEntityId(row.message);
      return item && message
        ? { parts: [t(message)], sub: item }
        : { parts: [t(message)], sub: null };
    }
  }
}

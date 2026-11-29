import type { ClaimStatus, Handover, ItemStatus, ItemType } from "./types";

export interface ConversationThread {
  item: {
    id: number;
    userId: number;
    title: string;
    type: ItemType;
    status: ItemStatus;
    eventDate: string;
    category: string;
    location: string;
    imageUrl: string | null;
  };
  /** OWNER/CLAIMANT for Claims; OWNER/FINDER for an item mentioned in chat. */
  role: "OWNER" | "CLAIMANT" | "FINDER";
  /** reviewedAt: when the owner approved; places the handover in the chat timeline. */
  claim: { id: number; status: ClaimStatus; reviewedAt?: string | null } | null;
  handover: Handover | null;
}
export interface ConversationContext {
  peer: { id: string; fullName: string } | null;
  threads: ConversationThread[];
}
export interface ProgressStep {
  label: string;
  hint?: string;
  state: "done" | "current" | "todo";
}

/** The trade timeline shown beside a conversation. */
export function progressSteps(thread: ConversationThread): ProgressStep[] {
  const steps: [string, boolean, string?][] = [];
  if (thread.claim) {
    const status = thread.claim.status;
    const handover = thread.handover;
    const approved = status === "APPROVED" || status === "COMPLETED";
    steps.push(
      ["Gửi yêu cầu nhận lại", true],
      [
        "Người nhặt xác minh và chấp thuận",
        approved,
        "Dựa trên câu trả lời và bằng chứng",
      ],
      [
        "Thống nhất lịch hẹn",
        handover?.appointment?.status === "ACCEPTED",
        "Đề xuất ngay trong khung chat",
      ],
      [
        "Hoàn tất bàn giao",
        status === "COMPLETED",
        `${Number(Boolean(handover?.ownerConfirmedAt)) + Number(Boolean(handover?.claimantConfirmedAt))}/2 bên đã xác nhận`,
      ],
    );
  } else {
    const closed =
      thread.item.status === "RETURNED" || thread.item.status === "CLOSED";
    steps.push(
      ["Báo nhặt được", true],
      ["Xác minh qua tin nhắn", closed, "Chủ đồ mô tả đặc điểm riêng"],
      ["Hẹn gặp trao đồ", closed],
      ["Chủ đồ đóng tin", closed, "Sau khi nhận lại đồ"],
    );
  }
  const firstOpen =
    thread.claim?.status === "COMPLETED"
      ? -1
      : steps.findIndex(([, done]) => !done);
  return steps.map(([label, done, hint], index) => ({
    label,
    hint:
      index === firstOpen || (thread.claim && index === 3) ? hint : undefined,
    state: done ? "done" : index === firstOpen ? "current" : "todo",
  }));
}

const time = (value: string) =>
  new Date(value).toLocaleString("vi-VN", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
/** Chat line posted after a handover action so both sides keep a record. */
export function handoverMessage(
  change: string,
  handover: Handover,
  title: string,
  role: "OWNER" | "CLAIMANT" = "CLAIMANT",
) {
  const slot = handover.appointment
    ? `${time(handover.appointment.at)} tại ${handover.appointment.place}`
    : "";
  switch (change) {
    case "proposed":
      return `📅 Mình đề xuất hẹn trao “${title}”: ${slot}. Bạn bấm “Đồng ý” trên thẻ lịch hẹn nếu tiện nhé.`;
    case "accepted":
      return `✅ Đã chốt lịch hẹn: ${slot}. Hẹn gặp bạn!`;
    case "confirmed":
      return role === "OWNER"
        ? `📦 Mình đã xác nhận giao “${title}”.${handover.claimStatus === "COMPLETED" ? " Hai bên đã xác nhận, bàn giao hoàn tất." : " Bạn xác nhận sau khi nhận được đồ nhé."}`
        : `📦 Mình đã xác nhận nhận được “${title}”.${handover.claimStatus === "COMPLETED" ? " Hai bên đã xác nhận, bàn giao hoàn tất." : " Đang chờ người giao xác nhận."}`;
    default:
      return "";
  }
}

/**
 * Where the handover card sits in the chat timeline: at the latest
 * confirmation (handed over / received), otherwise at the approval. Proposing
 * or accepting an appointment does not move it to the bottom.
 */
export function handoverAnchor(thread: ConversationThread): string | null {
  const stamps = [
    thread.handover?.ownerConfirmedAt,
    thread.handover?.claimantConfirmedAt,
  ].filter((value): value is string => Boolean(value));
  if (stamps.length)
    return stamps.reduce((latest, value) =>
      Date.parse(value) > Date.parse(latest) ? value : latest,
    );
  return thread.claim?.reviewedAt ?? null;
}
/** Index of the first message after the anchor; the card renders before it. */
export function handoverSlot(
  messages: { createdAt: string }[],
  anchor: string | null,
): number {
  if (!anchor) return 0;
  const time = Date.parse(anchor);
  const index = messages.findIndex(
    (message) => Date.parse(message.createdAt) > time,
  );
  return index === -1 ? messages.length : index;
}

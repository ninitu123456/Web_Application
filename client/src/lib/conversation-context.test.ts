import { describe, expect, it } from "vitest";
import {
  handoverAnchor,
  handoverMessage,
  handoverSlot,
  progressSteps,
  type ConversationThread,
} from "./conversation-context";

const item = {
  id: 1,
  userId: 2,
  title: "Ví",
  type: "FOUND",
  status: "CLAIMED",
  eventDate: "2026-11-20",
  category: "Ví",
  location: "Thư viện",
  imageUrl: null,
} as const;
const handover = {
  claimId: 9,
  claimStatus: "APPROVED",
  appointment: {
    at: "2026-11-27T09:00:00Z",
    place: "Sảnh A",
    status: "PROPOSED",
    proposedBy: 2,
  },
  ownerConfirmedAt: null,
  claimantConfirmedAt: null,
  dispute: null,
  ownerId: 2,
  claimantId: 1,
} as const;
describe("progressSteps", () => {
  it("marks the first unfinished claim step as current", () => {
    const thread = {
      item,
      role: "CLAIMANT",
      claim: { id: 9, status: "APPROVED" },
      handover,
    } as ConversationThread;
    expect(progressSteps(thread).map((step) => step.state)).toEqual([
      "done",
      "done",
      "current",
      "todo",
    ]);
    const done = {
      ...thread,
      claim: { id: 9, status: "COMPLETED" },
      handover: {
        ...handover,
        claimStatus: "COMPLETED",
        appointment: { ...handover.appointment, status: "ACCEPTED" },
      },
    } as ConversationThread;
    expect(progressSteps(done).every((step) => step.state === "done")).toBe(
      true,
    );
    const legacy = { ...done, handover: null };
    expect(progressSteps(legacy)[2].state).toBe("todo");
    expect(progressSteps(legacy)[3].hint).toBe("0/2 bên đã xác nhận");
  });
  it("tracks found-it chats by the LOST item status", () => {
    const open = {
      item: { ...item, type: "LOST", status: "OPEN" },
      role: "FINDER",
      claim: null,
      handover: null,
    } as ConversationThread;
    expect(progressSteps(open)[1].state).toBe("current");
    const returned = {
      ...open,
      item: { ...open.item, status: "RETURNED" },
    } as ConversationThread;
    expect(progressSteps(returned).every((step) => step.state === "done")).toBe(
      true,
    );
  });
  it("writes chat notes for appointment actions", () => {
    expect(handoverMessage("proposed", handover as never, "Ví")).toContain(
      "Sảnh A",
    );
    expect(handoverMessage("disputed", handover as never, "Ví")).toBe("");
    expect(
      handoverMessage("confirmed", handover as never, "Ví", "OWNER"),
    ).toContain("xác nhận giao");
    expect(
      handoverMessage("confirmed", handover as never, "Ví", "OWNER"),
    ).not.toContain("Mình đã xác nhận nhận");
    expect(
      handoverMessage("confirmed", handover as never, "Ví", "CLAIMANT"),
    ).toContain("xác nhận nhận được");
  });
});

describe("handover card position in the chat", () => {
  const base = {
    item: {
      id: 1,
      userId: 1,
      title: "Tai nghe",
      type: "FOUND" as const,
      status: "CLAIMED" as const,
      eventDate: "2026-11-28",
      category: "Điện tử",
      location: "Thư viện",
      imageUrl: null,
    },
    role: "OWNER" as const,
    claim: {
      id: 9,
      status: "APPROVED" as const,
      reviewedAt: "2026-11-29T08:00:00.000Z",
    },
    handover: {
      claimId: 9,
      claimStatus: "APPROVED" as const,
      ownerId: 1,
      claimantId: 2,
      appointment: {
        at: "2026-11-30T03:00:00.000Z",
        place: "Sảnh A",
        status: "ACCEPTED" as const,
        proposedBy: 2,
      },
      ownerConfirmedAt: null,
      claimantConfirmedAt: null,
      dispute: null,
    },
  };
  const messages = [
    "2026-11-29T07:00:00.000Z",
    "2026-11-29T09:00:00.000Z",
    "2026-11-29T10:00:00.000Z",
  ].map((createdAt) => ({ createdAt }));
  it("stays at the approval time while only an appointment changes", () => {
    expect(handoverAnchor(base)).toBe("2026-11-29T08:00:00.000Z");
    expect(handoverSlot(messages, handoverAnchor(base))).toBe(1);
  });
  it("moves to the latest handed-over or received confirmation", () => {
    const confirmed = {
      ...base,
      handover: {
        ...base.handover,
        ownerConfirmedAt: "2026-11-29T09:30:00.000Z",
        claimantConfirmedAt: "2026-11-29T11:00:00.000Z",
      },
    };
    expect(handoverAnchor(confirmed)).toBe("2026-11-29T11:00:00.000Z");
    expect(handoverSlot(messages, handoverAnchor(confirmed))).toBe(3);
  });
  it("goes first when there is no time to place it by", () => {
    expect(handoverSlot(messages, null)).toBe(0);
  });
});

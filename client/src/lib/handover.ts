import type { Handover } from "./types";

/** Presentation derived from existing backend fields; no workflow state is stored. */
export function handoverView(handover: Handover) {
  const owner = Boolean(handover.ownerConfirmedAt);
  const claimant = Boolean(handover.claimantConfirmedAt);
  const count = Number(owner) + Number(claimant);
  const completed = handover.claimStatus === "COMPLETED";
  const disputed = Boolean(handover.dispute && !handover.dispute.resolvedAt);
  const legacy = completed && count < 2;
  const title = completed
    ? legacy
      ? "Bàn giao đã hoàn tất"
      : "Bàn giao thành công"
    : disputed
      ? "Bàn giao đang được xem xét"
      : count === 2
        ? "Đang cập nhật kết quả bàn giao"
        : owner
          ? "Chờ người nhận xác nhận"
          : claimant
            ? "Chờ người giao xác nhận"
            : "Chờ bàn giao đồ vật";
  const steps: { label: string; state: "done" | "current" | "todo" }[] = [
    { label: "Chờ bàn giao", state: count || completed ? "done" : "current" },
    {
      label: "Người giao xác nhận",
      state: owner ? "done" : !completed && claimant ? "current" : "todo",
    },
    {
      label: "Người nhận xác nhận",
      state: claimant ? "done" : !completed && owner ? "current" : "todo",
    },
    {
      label: "Hoàn tất bàn giao",
      state: completed ? "done" : count === 2 ? "current" : "todo",
    },
  ];
  return { owner, claimant, count, completed, disputed, legacy, title, steps };
}

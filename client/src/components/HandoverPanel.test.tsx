import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { HandoverPanel } from "./HandoverPanel";
import { handoverView } from "../lib/handover";
import type { Handover } from "../lib/types";

const mocks = vi.hoisted(() => ({
  resource: vi.fn(),
  user: { id: 10, fullName: "Minh", role: "USER" },
}));
vi.mock("../lib/hooks", () => ({ useResource: mocks.resource }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
const initial: Handover = {
  claimId: 7,
  claimStatus: "APPROVED",
  appointment: null,
  ownerConfirmedAt: null,
  claimantConfirmedAt: null,
  dispute: null,
  ownerId: 10,
  claimantId: 20,
};
let handover: Handover;
let loading: boolean;
let error: unknown;
beforeEach(() => {
  handover = { ...initial };
  loading = false;
  error = undefined;
  mocks.user.id = 10;
  mocks.resource.mockImplementation((path: string | null) =>
    path?.includes("/handover")
      ? {
          loading,
          error,
          data: loading || error ? undefined : { data: handover },
        }
      : { loading: false },
  );
});
function render(
  role: "OWNER" | "CLAIMANT" = "OWNER",
  status: "CLAIMED" | "CLOSED" = "CLAIMED",
) {
  return renderToStaticMarkup(
    <MemoryRouter>
      <HandoverPanel
        claimId={7}
        role={role}
        item={{ id: 4, title: "Ví sinh viên", status, imageUrl: null }}
        claimantName="Lan"
      />
    </MemoryRouter>,
  );
}
describe("handover states and role permissions", () => {
  it("offers only the viewer's confirmation, even without an appointment", () => {
    expect(render()).toContain("Tôi đã giao đồ");
    expect(render()).not.toContain("Tôi đã nhận được đồ");
    mocks.user.id = 20;
    expect(render("CLAIMANT")).toContain("Tôi đã nhận được đồ");
    expect(render("CLAIMANT")).not.toContain("Tôi đã giao đồ");
  });
  it.each(["ownerConfirmedAt", "claimantConfirmedAt"] as const)(
    "shows %s independently and prevents another confirmation by that side",
    (field) => {
      handover[field] = "2026-11-29T08:00:00Z";
      const ownerFirst = field === "ownerConfirmedAt";
      const view = handoverView(handover);
      expect(view.count).toBe(1);
      expect(view.steps.map((step) => step.state)).toEqual(
        ownerFirst
          ? ["done", "done", "current", "todo"]
          : ["done", "current", "done", "todo"],
      );
      mocks.user.id = ownerFirst ? 10 : 20;
      const html = render(ownerFirst ? "OWNER" : "CLAIMANT");
      expect(html).toContain("1/2 bên xác nhận");
      expect(html).not.toContain(
        ownerFirst ? "Tôi đã giao đồ" : "Tôi đã nhận được đồ",
      );
      expect(html).not.toContain("Đổi lịch hẹn");
      expect(html).not.toContain("Đề xuất lịch hẹn");
      expect(html).toContain("29/11/2026");
    },
  );
  it("shows success only after backend completion and keeps legacy evidence honest", () => {
    handover.ownerConfirmedAt = handover.claimantConfirmedAt =
      "2026-11-29T08:00:00Z";
    expect(render()).toContain("Đang cập nhật kết quả bàn giao");
    expect(render()).not.toContain("Tôi đã giao đồ");
    handover.claimStatus = "COMPLETED";
    expect(render()).toContain("Bàn giao thành công");
    expect(render()).not.toContain("Báo sự cố");
    handover.ownerConfirmedAt = null;
    expect(render()).toContain("chưa có đủ dữ liệu xác nhận");
    expect(handoverView(handover).steps[1].state).toBe("todo");
    expect(render()).not.toContain("Hai bên đã xác nhận. Món đồ");
  });
  it("blocks unrelated viewers, disputed handovers and unavailable item states", () => {
    mocks.user.id = 99;
    expect(render()).toContain("Bạn không có quyền xác nhận");
    expect(render()).not.toContain("Tôi đã giao đồ");
    mocks.user.id = 10;
    expect(render("OWNER", "CLOSED")).not.toContain("Tôi đã giao đồ");
    handover.dispute = {
      reason: "Sai món đồ",
      by: 20,
      at: "2026-11-29T08:00:00Z",
      resolvedAt: null,
    };
    expect(render()).toContain("Bàn giao đang được xem xét");
    expect(render()).not.toContain("Tôi đã giao đồ");
    expect(render()).not.toContain("Đề xuất lịch hẹn");
  });
  it("renders loading and recoverable errors instead of disappearing", () => {
    loading = true;
    expect(render()).toContain("Đang tải dữ liệu");
    loading = false;
    error = new Error("Mất kết nối");
    expect(render()).toContain('role="alert"');
    expect(render()).not.toContain("Tôi đã giao đồ");
  });
});

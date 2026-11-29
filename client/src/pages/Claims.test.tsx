import { describe, expect, it, vi, beforeEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import type { Claim } from "../lib/types";

const resource = vi.hoisted(() => vi.fn());
vi.mock("../lib/hooks", () => ({ useResource: resource }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: { id: 7 } }) }));
vi.mock("../lib/api", () => ({
  api: vi.fn(),
  invalidate: vi.fn(),
  errorText: () => "Không thể tải nội dung.",
}));
import { ClaimAnswers, ReceivedClaims } from "./Claims";

const claim: Claim = {
  id: 41,
  claimantId: 20,
  itemId: 5,
  proofDescription: null,
  status: "PENDING",
  submittedAt: "2026-11-29T03:39:00.000Z",
  reviewedAt: null,
  completedAt: null,
  claimant: { id: 20, fullName: "Lương Quốc Đạt" },
  answers: [
    {
      questionId: 1,
      position: 1,
      question: "Mã số sinh viên trên thẻ là gì?",
      answer: "24520188",
    },
  ],
};
const html = (node: React.ReactNode) =>
  renderToStaticMarkup(<MemoryRouter>{node}</MemoryRouter>);

describe("claim answers", () => {
  it("lists question/answer pairs and hides the free-text proof when it is null", () => {
    const out = html(<ClaimAnswers claim={claim} />);
    expect(out).toContain("Mã số sinh viên trên thẻ là gì?");
    expect(out).toContain("24520188");
    expect(out).not.toContain("Mô tả bằng chứng");
    expect(out).not.toContain("BẰNG CHỨNG SỞ HỮU");
  });
  it("still shows a legacy claim's free-text proof", () => {
    const out = html(
      <ClaimAnswers
        claim={{ ...claim, answers: [], proofDescription: "Có tên tôi" }}
      />,
    );
    expect(out).toContain("Mô tả bằng chứng");
    expect(out).toContain("Có tên tôi");
  });
});

describe("owner review card", () => {
  beforeEach(() =>
    resource.mockReturnValue({
      loading: false,
      data: { success: true, data: [claim] },
    }),
  );
  it("shows answers and the approve/reject decision without database IDs", () => {
    const out = html(<ReceivedClaims itemId={5} canAct />);
    expect(out).toContain("Lương Quốc Đạt");
    expect(out).toContain("Chờ bạn duyệt");
    expect(out).toContain("Câu trả lời xác minh");
    expect(out).toContain("Câu trả lời có khớp với món đồ không?");
    expect(out).toContain("Chấp thuận");
    expect(out).toContain("Từ chối");
    expect(out).toContain("Báo cáo yêu cầu này");
    expect(out).not.toMatch(/#41|Yêu cầu #/);
    expect(out).not.toContain("Bằng chứng riêng tư");
  });
  it("hides the decision for viewers who cannot act", () => {
    const out = html(<ReceivedClaims itemId={5} canAct={false} />);
    expect(out).not.toContain("Câu trả lời có khớp với món đồ không?");
    expect(out).toContain("Đang chờ chủ tin duyệt.");
  });
});

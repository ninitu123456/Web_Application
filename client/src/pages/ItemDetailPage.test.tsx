import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import type { Item, User, Suggestion } from "../lib/types";
import { ItemDetailPage } from "./ItemDetailPage";

const mocks = vi.hoisted(() => ({
  resource: vi.fn(),
  user: null as User | null,
}));
vi.mock("../lib/hooks", () => ({ useResource: mocks.resource }));
vi.mock("../lib/auth", () => ({ useAuth: () => ({ user: mocks.user }) }));
vi.mock("../lib/api", () => ({
  api: vi.fn(),
  itemDetail: vi.fn(),
  invalidate: vi.fn(),
  sessionToken: () => null,
  subscribe: () => () => {},
  errorText: () => "Không thể tải nội dung.",
}));

const item: Item = {
  id: 5,
  userId: 7,
  title: "LOST local backpack",
  description: "Synthetic item",
  type: "LOST",
  status: "OPEN",
  categoryId: 1,
  locationId: 1,
  color: "Blue",
  eventDate: "2026-11-07",
  images: [],
  createdAt: "2026-11-07",
  updatedAt: "2026-11-07",
};
const suggestion: Suggestion = {
  item: {
    ...item,
    id: 6,
    userId: 9,
    type: "FOUND",
    title: "FOUND local backpack",
  },
  reasons: ["IMAGE"],
  similarityBand: "VERY_HIGH",
};
let current: Item;
let panel: Record<string, unknown>;
function render() {
  return renderToStaticMarkup(
    <MemoryRouter
      initialEntries={[
        {
          pathname: "/do-vat/5",
          state: { exploreFrom: "/kham-pha?type=LOST" },
        },
      ]}
    >
      <Routes>
        <Route path="/do-vat/:id" element={<ItemDetailPage />} />
      </Routes>
    </MemoryRouter>,
  );
}
beforeEach(() => {
  vi.stubEnv("VITE_AI_VISUAL_SUGGESTIONS_ENABLED", "true");
  mocks.user = {
    id: 7,
    fullName: "Synthetic owner",
    email: "owner@example.test",
    role: "USER",
  };
  current = { ...item };
  panel = {
    loading: false,
    data: {
      success: true,
      visualState: "ready",
      data: { visual: [suggestion], information: [], totalUnique: 1 },
    },
  };
  mocks.resource.mockImplementation((path: string | null) =>
    path === null
      ? { loading: false }
      : path === "/items/5"
        ? { loading: false, data: { success: true, data: current } }
        : path.endsWith("/suggestions")
          ? panel
          : { loading: false, data: { success: true, data: [] } },
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  mocks.resource.mockReset();
});

describe("redesigned item detail with AI integration", () => {
  it("offers reverse LOST suggestions to the FOUND owner without changing Claim controls", () => {
    current = { ...item, type: "FOUND" };
    panel = {
      loading: false,
      data: {
        success: true,
        visualState: "ready",
        data: {
          visual: [
            {
              ...suggestion,
              item: {
                ...suggestion.item,
                type: "LOST",
                title: "LOST reverse suggestion",
              },
            },
          ],
          information: [],
          totalUnique: 1,
        },
      },
    };
    const html = render();
    expect(html).toContain("LOST reverse suggestion");
    expect(html).toContain("Giống về hình ảnh");
    expect(html).toContain("Yêu cầu nhận được");
    expect(html).not.toContain("Gửi yêu cầu nhận lại");
  });
  it("keeps owner AI suggestions, official matches tab, detail link and explore navigation together", () => {
    const html = render();
    expect(html).toContain("Giống về hình ảnh");
    expect(html).toContain("FOUND local backpack");
    expect(html).toContain("Rất giống");
    expect(html).not.toContain("0.974");
    expect(html).toContain('href="/do-vat/6"');
    expect(html).toContain('href="/kham-pha?type=LOST"');
    expect(html).toContain("Gợi ý từ AI");
    expect(mocks.resource).toHaveBeenCalledWith(
      "/items/5/suggestions",
      { page: 1, limit: 6, visual: "true" },
      0,
    );
  });
  it("keeps the feature flag and owner/privacy gate after the redesign", () => {
    vi.stubEnv("VITE_AI_VISUAL_SUGGESTIONS_ENABLED", "false");
    expect(render()).not.toContain("visual-suggestions-title");
    vi.stubEnv("VITE_AI_VISUAL_SUGGESTIONS_ENABLED", "true");
    mocks.user = { ...mocks.user!, id: 9 };
    expect(render()).not.toContain("visual-suggestions-title");
  });
  it("keeps FOUND recovery, Claim and chat actions without showing LOST-only AI", () => {
    current = { ...item, type: "FOUND" };
    mocks.user = { ...mocks.user!, id: 9 };
    const html = render();
    expect(html).toContain("Đây là đồ của bạn?");
    expect(html).toContain("Gửi yêu cầu nhận lại");
    expect(html).toContain("Nhắn tin");
    expect(html).not.toContain("visual-suggestions-title");
  });
  it("hides AI suggestions for an owner when moderation hides the LOST item", () => {
    current = { ...item, visibility: "HIDDEN" };
    expect(render()).not.toContain("visual-suggestions-title");
    expect(mocks.resource).not.toHaveBeenCalledWith("/items/5/suggestions");
  });
  it.each(["loading", "empty", "error"] as const)(
    "keeps the AI %s state inside the redesigned LOST page",
    (state) => {
      panel =
        state === "loading"
          ? { loading: true }
          : state === "error"
            ? { loading: false, error: new Error("network") }
            : {
                loading: false,
                data: {
                  success: true,
                  visualState: "ready",
                  data: { visual: [], information: [], totalUnique: 0 },
                },
              };
      const html = render();
      expect(html).toContain('id="suggestions-title"');
      expect(html).toContain(
        state === "loading"
          ? 'role="status"'
          : state === "error"
            ? "Thử tải lại"
            : "Chưa có gợi ý đồ vật phù hợp",
      );
    },
  );
});

describe("owner-only suggestions UX", () => {
  it.each(["USER", "ADMIN", null] as const)(
    "removes the entire suggestions tab/region for %s non-owner",
    (role) => {
      mocks.user = role
        ? { id: 9, fullName: "Other", email: "other@example.test", role }
        : null;
      const html = render();
      expect(html).not.toContain("Gợi ý từ AI");
      expect(html).not.toContain("Đăng nhập để xem gợi ý");
      expect(
        mocks.resource.mock.calls.some(([path]) =>
          String(path).endsWith("/suggestions"),
        ),
      ).toBe(false);
    },
  );
});

it.each(["LOST", "FOUND"] as const)(
  "denies all non-owner roles symmetrically for %s",
  (type) => {
    current = { ...item, type };
    for (const role of ["USER", "ADMIN", null] as const) {
      mocks.resource.mockClear();
      mocks.user = role
        ? { id: 9, fullName: "Other", email: "other@example.test", role }
        : null;
      const html = render();
      expect(html).not.toContain("Gợi ý từ AI");
      expect(
        mocks.resource.mock.calls.some(([path]) =>
          String(path).endsWith("/suggestions"),
        ),
      ).toBe(false);
    }
  },
);

describe("post detail redesign", () => {
  const withStats = (stats: Record<string, number>) =>
    mocks.resource.mockImplementation((path: string | null) =>
      path === null
        ? { loading: false }
        : path === "/items/5"
          ? { loading: false, data: { success: true, data: current } }
          : path.endsWith("/stats")
            ? { loading: false, data: { success: true, data: stats } }
            : path.endsWith("/suggestions")
              ? panel
              : { loading: false, data: { success: true, data: [] } },
    );
  it("shows the owner's LOST stats from the API and the close action, without a duplicate posting date", () => {
    withStats({ views: 12, saves: 3, claims: 0, pendingClaims: 0 });
    const html = render();
    expect(html).toContain("Tin của bạn");
    expect(html).toContain("Đăng 07/11/2026");
    expect(html).toContain(">12<");
    expect(html).toContain("gợi ý AI");
    expect(html).toContain("Đã tìm thấy");
    expect(html).not.toContain("Ngày đăng");
    expect(html).not.toContain("kết quả phù hợp từ các nguồn gợi ý");
    expect(html).toContain('href="/bai-dang-cua-toi"');
  });
  it("opens the FOUND owner page on received requests when one is pending", () => {
    current = { ...item, type: "FOUND", status: "CLAIM_PENDING" };
    withStats({ views: 0, saves: 0, claims: 1, pendingClaims: 1 });
    const html = render();
    expect(html).toContain("Xem yêu cầu (1)");
    expect(html).toContain("chờ bạn duyệt");
    expect(html).toMatch(/aria-selected="true"[^>]*>.*?Yêu cầu nhận được/);
    expect(html).toContain("Xác minh");
    expect(html).not.toContain("Yêu cầu #");
  });
  it("shows the claim call-to-action with the question count and the how-to card for visitors", () => {
    current = {
      ...item,
      type: "FOUND",
      verificationQuestions: [
        { id: 1, position: 1, question: "Bên trong có gì?" },
        { id: 2, position: 2, question: "Móc khóa hình gì?" },
      ],
      owner: { id: 7, fullName: "Bùi Gia Huy", returnedCount: 0 },
    };
    mocks.user = { ...mocks.user!, id: 9 };
    const html = render();
    expect(html).toContain("Trả lời 2 câu hỏi xác minh của người nhặt");
    expect(html).toContain("Nhận lại đồ như thế nào?");
    expect(html).toContain("Bùi Gia Huy");
    expect(html).toContain('id="contact-action"');
    expect(html).not.toContain("Nhắn tin hỏi thêm");
    expect(html).not.toContain("Chờ yêu cầu nhận lại");
  });
});

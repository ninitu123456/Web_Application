// Local, synthetic UI audit. No production API writes or real accounts.
import { chromium, webkit, expect } from "@playwright/test";
import { createServer } from "vite";
import { Server } from "socket.io";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import {
  attachFixtureServer,
  installAuditFixtures as installFixtures,
} from "./mobile-audit-fixture-server.mjs";
import { routes } from "./mobile-audit-routes.mjs";

const baseline = process.argv.includes("--baseline");
const interactionsOnly = process.argv.includes("--interactions-only");
const root = fileURLToPath(new URL("../", import.meta.url));
const artifacts = resolve(
  root,
  "../presentation/screenshots/mobile-final-audit",
);
await mkdir(artifacts, { recursive: true });
process.env.VITE_API_BASE_URL = "/api";
process.env.VITE_AI_VISUAL_SUGGESTIONS_ENABLED = "true";
const originals = new Map();
if (baseline) {
  for (const file of [
    "src/components/Layout.tsx",
    "src/main.tsx",
    "src/pages/HomePage.tsx",
    "src/pages/MessagesPage.tsx",
    "src/styles/components.css",
    "src/styles/responsive.css",
    "src/styles/flows.css",
    "src/styles/account.css",
    "src/pages/admin/admin.css",
    "index.html",
  ])
    originals.set(
      resolve(root, file).replaceAll("\\", "/"),
      execFileSync("git", ["show", `aee62a6:client/${file}`], {
        cwd: root,
        encoding: "utf8",
      }),
    );
}
const server = await createServer({
  root,
  plugins: [
    {
      name: "mobile-audit-baseline",
      enforce: "pre",
      async configureServer(server) {
        await attachFixtureServer(server);
      },
      load(id) {
        return originals.get(id.split("?")[0]);
      },
      transformIndexHtml: {
        order: "pre",
        handler(html) {
          return baseline
            ? originals.get(resolve(root, "index.html").replaceAll("\\", "/"))
            : html;
        },
      },
    },
  ],
  server: { host: "127.0.0.1", port: 5175, strictPort: true },
});
const sockets = new Server(server.httpServer);
await server.listen();
const base = "http://127.0.0.1:5175";
const results = [];
const errors = [];
const phase = baseline ? "before" : "after";
const sizes = [
  [320, 700],
  [360, 800],
  [375, 812],
  [390, 844],
  [414, 896],
  [430, 932],
  [768, 1024],
  [1440, 900],
];
const guestNames = new Set([
  "home",
  "explore",
  "detail",
  "login",
  "register",
  "reset",
  "reset-token",
  "about",
  "contact",
  "search-first",
  "not-found",
]);
const scenarios = [];

async function shot(page, name, fullPage = false) {
  await page.locator("img").evaluateAll((images) =>
    Promise.all(
      images.map((img) => {
        img.loading = "eager";
        return img.decode().catch(() => {});
      }),
    ),
  );
  await page.screenshot({
    path: resolve(artifacts, `${phase}-${name}.png`),
    fullPage,
    // Full-document evidence expands only the scrolling region; viewport shots
    // below always use the actual, unmodified layout and dock.
    ...(fullPage && !baseline
      ? {
          style:
            ".app-bg{height:auto!important}.page-scroll{overflow:visible!important}",
        }
      : {}),
  });
}
async function go(page, path, loading = false) {
  // Drain the preceding page's fetches before document navigation. WebKit can
  // log an access-control error for a fetch canceled during document teardown,
  // including same-origin real HTTP (not just intercepted responses).
  await page.waitForLoadState("networkidle");
  await page.goto(base + path);
  await page.locator("h1").first().waitFor({ state: "attached" });
  await page.evaluate(() => document.fonts.ready);
  // Page headings precede API data on several admin routes. Measure the loaded
  // UI, while explicit loading scenarios intentionally keep their spinner.
  if (!loading) {
    await expect(page.locator(".spinner")).toHaveCount(0);
    await expect(
      page.getByRole("status", { name: "Đang tải đồ vật" }),
    ).toBeHidden();
  }
}
async function reload(page) {
  await page.waitForLoadState("networkidle");
  await page.reload();
  await page.waitForLoadState("networkidle");
}
async function geometry(page) {
  return page.evaluate(() => {
    const rect = (selector) => {
      const el = document.querySelector(selector);
      return el ? el.getBoundingClientRect().toJSON() : null;
    };
    return {
      width: innerWidth,
      height: innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      contentScrollWidth: document.querySelector(".page-scroll")?.scrollWidth,
      header: rect(".header"),
      nav: rect(".bottom-nav"),
      content: rect(".page-scroll"),
      main: rect("main"),
    };
  });
}
async function hit(locator) {
  await locator.scrollIntoViewIfNeeded();
  await expect
    .poll(
      () =>
        locator.evaluate((el) => {
          const b = el.getBoundingClientRect();
          const top = document.elementFromPoint(
            b.x + b.width / 2,
            b.y + b.height / 2,
          );
          return (
            b.width > 0 &&
            b.height > 0 &&
            b.top >= 0 &&
            b.bottom <= innerHeight + 1 &&
            !!top &&
            (top === el || el.contains(top))
          );
        }),
      { message: `Unobscured target: ${locator}` },
    )
    .toBe(true);
}
async function modal(page, name) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  const b = await dialog.boundingBox();
  expect(b.x).toBeGreaterThanOrEqual(0);
  expect(b.y).toBeGreaterThanOrEqual(0);
  expect(b.x + b.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
  expect(b.y + b.height).toBeLessThanOrEqual(page.viewportSize().height + 1);
  const buttons = dialog.getByRole("button");
  for (const button of await buttons.all()) await hit(button);
  await shot(page, name);
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(dialog).toBeHidden();
}
async function interactions(page, guest, engine) {
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await guest.setViewportSize({ width, height });
    await go(guest, "/");
    for (const [label, path] of [
      ["Đăng nhập", "/dang-nhap"],
      ["Đăng ký", "/dang-ky"],
    ]) {
      const link = guest
        .locator(".header-actions")
        .getByRole("link", { name: label, exact: true });
      await hit(link);
      if (width <= 760) {
        const b = await link.boundingBox();
        expect(b.height).toBeGreaterThanOrEqual(44);
      }
      await link.click();
      await expect(guest).toHaveURL(base + path);
      await guest.goBack();
      await expect(guest.locator(".header")).toBeVisible();
    }
    if (width <= 760) {
      const toggle = guest.getByRole("button", {
        name: "Mở điều hướng",
        exact: true,
      });
      await toggle.click();
      await hit(
        guest
          .getByRole("navigation", { name: "Điều hướng chính" })
          .getByRole("link", { name: "Liên hệ" }),
      );
      await guest.keyboard.press("Escape");
      await expect(toggle).toBeFocused();
      await go(page, "/da-luu");
      await expect(page.locator('.bottom-nav a[href="/ho-so"]')).toHaveClass(
        /active/,
      );
      await expect(page.locator(".bottom-count")).toHaveText("2");
      await page.getByRole("button", { name: "Menu tài khoản" }).click();
      await hit(page.getByRole("menuitem", { name: "Cài đặt tài khoản" }));
      await page.getByRole("menuitem", { name: "Cài đặt tài khoản" }).click();
      await expect(page).toHaveURL(base + "/ho-so/cai-dat");
      await page.getByRole("button", { name: /Khu tài khoản/ }).click();
      await page
        .getByRole("navigation", { name: "Mục tài khoản" })
        .getByRole("link", { name: /Đã lưu/ })
        .click();
      await expect(
        page.getByRole("navigation", { name: "Mục tài khoản" }),
      ).toBeHidden();
    }
    await go(page, "/do-vat/2");
    const claim = page.getByRole("button", { name: /Gửi yêu cầu nhận lại/ });
    await hit(claim);
    await claim.click();
    await page
      .getByRole("textbox", { name: /Đặc điểm riêng của hộp sạc/ })
      .fill("Bằng chứng thử nghiệm dài. ".repeat(30));
    await modal(page, `${engine}-claim-modal-${width}`);
    await go(page, "/do-vat/3?tab=claims");
    await page
      .getByRole("button", { name: "Chấp thuận", exact: true })
      .first()
      .click();
    await modal(page, `${engine}-claim-review-modal-${width}`);
    await page
      .getByRole("button", { name: "Tôi đã giao đồ", exact: true })
      .first()
      .click();
    await modal(page, `${engine}-handover-modal-${width}`);
    await go(page, "/tin-nhan?hoi-thoai=1");
    await page
      .getByLabel("Tin nhắn", { exact: true })
      .fill("Tin nhắn kiểm thử giao diện");
    await hit(page.getByLabel("Tin nhắn", { exact: true }));
    await hit(page.getByRole("button", { name: "Gửi tin nhắn", exact: true }));
    await shot(page, `${engine}-chat-${width}`);
    await page
      .getByRole("button", { name: "Gửi tin nhắn", exact: true })
      .click();
    await expect(page.getByLabel("Tin nhắn", { exact: true })).toHaveValue("");
    if (width <= 760) {
      await page
        .getByLabel("Tin nhắn", { exact: true })
        .fill("Mô phỏng bàn phím");
      // Emulate Safari's visual-only resize (layout viewport stays unchanged).
      await page.evaluate(() => {
        Object.defineProperty(visualViewport, "height", {
          configurable: true,
          get: () => 420,
        });
        visualViewport.dispatchEvent(new Event("resize"));
      });
      await expect
        .poll(() =>
          page
            .locator(".bottom-nav")
            .evaluate((el) => el.getBoundingClientRect().bottom),
        )
        .toBeLessThanOrEqual(420);
      await hit(page.getByLabel("Tin nhắn", { exact: true }));
      await hit(
        page.getByRole("button", { name: "Gửi tin nhắn", exact: true }),
      );
      await shot(page, `${engine}-chat-visual-keyboard-${width}`);
      const toolBox = await page
        .getByRole("button", { name: "Đề xuất lịch hẹn", exact: true })
        .boundingBox();
      expect(toolBox.width).toBeGreaterThanOrEqual(44);
      expect(toolBox.height).toBeGreaterThanOrEqual(44);
      await reload(page);
      await page.setViewportSize({ width: height, height: width });
      if (height <= 760)
        await hit(
          page.getByRole("link", { name: "Quay lại danh sách hội thoại" }),
        );
      await hit(page.locator(".chat-heading h2"));
      await hit(
        page.getByRole("button", { name: "Thao tác với cuộc trò chuyện" }),
      );
      await hit(page.getByLabel("Tin nhắn", { exact: true }));
      await hit(
        page.getByRole("button", { name: "Gửi tin nhắn", exact: true }),
      );
      await shot(page, `${engine}-chat-landscape-${width}`);
      await page.setViewportSize({ width, height });
      await go(page, "/do-vat/2");
      await page.getByRole("button", { name: /Gửi yêu cầu nhận lại/ }).click();
      await page.setViewportSize({ width, height: 420 });
      await modal(page, `${engine}-claim-short-${width}`);
      await page.setViewportSize({ width, height });
      await page.getByRole("button", { name: /Gửi yêu cầu nhận lại/ }).click();
      await page.evaluate(() => {
        Object.defineProperty(visualViewport, "height", {
          configurable: true,
          get: () => 420,
        });
        visualViewport.dispatchEvent(new Event("resize"));
      });
      await expect
        .poll(() =>
          page
            .getByRole("dialog")
            .evaluate((el) => el.getBoundingClientRect().bottom),
        )
        .toBeLessThanOrEqual(420);
      await modal(page, `${engine}-claim-visual-keyboard-${width}`);
      await reload(page);
    }
    scenarios.push({
      engine,
      width,
      height,
      authentication: true,
      menu: true,
      claim: true,
      handover: true,
      composer: true,
    });
    console.log(`${engine} interactions ${width} PASS`);
  }
}
try {
  for (const [engine, type] of [
    ["chromium", chromium],
    ["webkit", webkit],
  ]) {
    if (
      process.env.FINDIT_AUDIT_ENGINE &&
      process.env.FINDIT_AUDIT_ENGINE !== engine
    )
      continue;
    const browser = await type.launch({ headless: true });
    try {
      const contexts = [];
      const pages = {};
      for (const role of ["guest", "USER", "ADMIN"]) {
        const context = await browser.newContext({
          reducedMotion: "reduce",
          hasTouch: true,
        });
        contexts.push(context);
        await installFixtures(context, {
          authenticated: role !== "guest",
          role,
        });
        const p = await context.newPage();
        p.setDefaultTimeout(12000);
        p.on("pageerror", (e) => errors.push(`${engine}: ${e.message}`));
        p.on("console", (m) => {
          if (m.type() === "error") errors.push(`${engine}: ${m.text()}`);
        });
        pages[role] = p;
      }
      const page = pages.guest;
      for (const [width, height] of interactionsOnly
        ? []
        : [
            [320, 700],
            [390, 844],
            [1440, 900],
          ]) {
        await page.setViewportSize({ width, height });
        await go(page, "/");
        await shot(page, `${engine}-home-${width}`, true);
        await shot(page, `${engine}-guest-header-${width}`);
        await page.locator(".how").scrollIntoViewIfNeeded();
        await shot(page, `${engine}-how-${width}`);
        await page
          .locator(".how")
          .evaluate((el) => el.scrollIntoView({ block: "start" }));
        await shot(page, `${engine}-how-title-${width}`);
        if (!baseline && width <= 760) {
          await hit(page.locator(".how-card").last());
          await shot(page, `${engine}-how-last-${width}`);
        }
        results.push({
          engine,
          route: "/",
          ...(await geometry(page)),
          loginVisible: await page
            .locator('.header-actions a[href="/dang-nhap"]')
            .isVisible(),
        });
      }
      if (baseline) {
        for (const [width, height] of [
          [320, 700],
          [390, 844],
          [1440, 900],
        ]) {
          const p = pages.USER;
          await p.setViewportSize({ width, height });
          await go(p, "/tin-nhan?hoi-thoai=1");
          await p
            .getByLabel("Tin nhắn", { exact: true })
            .fill("Tin nhắn kiểm thử");
          await shot(p, `${engine}-chat-${width}`);
          await go(p, "/do-vat/2");
          await p.getByRole("button", { name: /Gửi yêu cầu nhận lại/ }).click();
          await shot(p, `${engine}-claim-modal-${width}`);
          await p.getByRole("button", { name: "Hủy", exact: true }).click();
          await go(p, "/do-vat/3?tab=claims");
          await p
            .getByRole("button", { name: "Tôi đã giao đồ", exact: true })
            .first()
            .click();
          await shot(p, `${engine}-handover-modal-${width}`);
          await p.getByRole("button", { name: "Hủy", exact: true }).click();
          await pages.ADMIN.setViewportSize({ width, height });
          await go(pages.ADMIN, "/quan-tri/nhat-ky");
          await shot(pages.ADMIN, `${engine}-activity-${width}`);
          await go(p, "/thong-bao");
          await shot(p, `${engine}-notifications-${width}`);
        }
      } else {
        for (const [width, height] of interactionsOnly ? [] : sizes) {
          for (const [name, path] of routes) {
            const role = path.startsWith("/quan-tri")
              ? "ADMIN"
              : guestNames.has(name)
                ? "guest"
                : "USER";
            const p = pages[role];
            await p.setViewportSize({ width, height });
            await go(p, path);
            if (name === "notifications" && width <= 760) {
              expect(
                await p
                  .locator(".acc-notice-text")
                  .first()
                  .evaluate((el) => el.getBoundingClientRect().width),
              ).toBeGreaterThanOrEqual(100);
              await hit(
                p
                  .getByRole("button", { name: "Đánh dấu đã đọc", exact: true })
                  .first(),
              );
              if ([320, 390].includes(width))
                await shot(p, `${engine}-notifications-${width}`);
            }
            if (name === "admin-activity" && width <= 760) {
              expect(
                await p
                  .locator(".adm-log-row p")
                  .first()
                  .evaluate((el) => el.getBoundingClientRect().width),
              ).toBeGreaterThanOrEqual(100);
              await p
                .getByRole("button", { name: "Xem chi tiết", exact: true })
                .first()
                .click();
              await hit(
                p
                  .getByRole("button", { name: "Ẩn chi tiết", exact: true })
                  .first(),
              );
              if ([320, 390].includes(width))
                await shot(p, `${engine}-activity-${width}`);
            }
            const g = await geometry(p);
            expect(
              g.scrollWidth,
              `${engine} ${name} ${width} document`,
            ).toBeLessThanOrEqual(width + 1);
            if (g.contentScrollWidth)
              expect(
                g.contentScrollWidth,
                `${engine} ${name} ${width} scroller`,
              ).toBeLessThanOrEqual(width + 1);
            if (width <= 760 && g.content) {
              expect(g.content.y).toBeGreaterThanOrEqual(g.header.bottom - 1);
              expect(g.content.bottom).toBeLessThanOrEqual(g.nav.y);
              expect(g.nav.bottom).toBeLessThanOrEqual(height);
              if (await p.locator(".footer").isVisible()) {
                await hit(p.locator(".footer a").last());
                await p.locator(".footer-bottom").scrollIntoViewIfNeeded();
                const end = await p.locator(".footer-bottom").boundingBox();
                expect(end.y + end.height).toBeLessThanOrEqual(g.nav.y);
              }
              await p
                .locator(".page-scroll")
                .evaluate((el) => el.scrollTo(0, 0));
            }
            if (
              width === 320 ||
              (width === 1440 &&
                ["home", "admin", "detail", "profile"].includes(name))
            )
              await shot(
                p,
                `${engine}-route-${name}-${width}`,
                name !== "chat" && name !== "chat-list",
              );
            results.push({ engine, name, path, role, ...g });
          }
          console.log(
            `${engine} ${width}x${height}: ${routes.length} routes PASS`,
          );
        }
        await interactions(pages.USER, pages.guest, engine);
        const p = pages.USER;
        await p.setViewportSize({ width: 320, height: 700 });
        await go(p, "/do-vat/2");
        // Replace native sharing only in this synthetic test.
        await p.evaluate(() => {
          Object.defineProperty(navigator, "share", {
            configurable: true,
            value: undefined,
          });
          Object.defineProperty(navigator, "clipboard", {
            configurable: true,
            value: { writeText: async () => {} },
          });
        });
        await p
          .getByRole("button", { name: "Chia sẻ", exact: true })
          .first()
          .click();
        await expect(p.locator(".toast")).toBeVisible();
        const toastBox = await p.locator(".toast").boundingBox();
        expect(toastBox.y + toastBox.height).toBeLessThanOrEqual(
          (await p.locator(".bottom-nav").boundingBox()).y,
        );
        await hit(
          p.getByRole("button", { name: "Đóng thông báo", exact: true }),
        );
        await shot(p, `${engine}-toast-320`);
        await p.evaluate(() => {
          Object.defineProperty(visualViewport, "height", {
            configurable: true,
            get: () => 420,
          });
          visualViewport.dispatchEvent(new Event("resize"));
        });
        await expect
          .poll(() =>
            p
              .locator(".toast")
              .evaluate((el) => el.getBoundingClientRect().bottom),
          )
          .toBeLessThanOrEqual(328);
        await hit(
          p.getByRole("button", { name: "Đóng thông báo", exact: true }),
        );
        await shot(p, `${engine}-toast-visual-keyboard-320`);
        await p
          .getByRole("button", { name: "Đóng thông báo", exact: true })
          .click();
        await reload(p);
        await p
          .locator(".app-bg")
          .evaluate((el) =>
            el.style.setProperty("--mobile-safe-bottom", "34px"),
          );
        await expect
          .poll(() =>
            p
              .locator(".bottom-nav")
              .evaluate((el) => el.getBoundingClientRect().bottom),
          )
          .toBe(666);
        await hit(p.locator(".footer a").last());
        await shot(p, `${engine}-safe-area-320`);
        // Authorization remains the real client behavior; fixtures only supply identity.
        await go(pages.guest, "/dang-bai");
        await expect(pages.guest).toHaveURL(/\/dang-nhap/);
        await pages.USER.waitForLoadState("networkidle");
        await pages.USER.goto(base + "/quan-tri");
        await expect(
          pages.USER.getByText("Khu vực này chỉ dành cho quản trị viên.", {
            exact: true,
          }),
        ).toBeVisible();
        for (const mode of ["loading", "empty", "error", "processing"]) {
          const c = await browser.newContext({
            viewport: { width: 320, height: 700 },
            reducedMotion: "reduce",
          });
          await installFixtures(c, { mode, role: "USER" });
          const p = await c.newPage();
          p.on("pageerror", (e) => errors.push(`${engine}: ${e.message}`));
          await go(
            p,
            mode === "processing" ? "/do-vat/1" : "/kham-pha",
            mode === "loading",
          );
          if (mode === "loading")
            await expect(
              p.getByRole("status", { name: "Đang tải đồ vật" }),
            ).toBeVisible();
          if (mode === "empty")
            await expect(
              p.getByText("Chưa tìm thấy đồ vật phù hợp", { exact: true }),
            ).toBeVisible();
          if (mode === "error")
            await hit(
              p.getByRole("button", { name: /Thử lại|Thử tải lại/ }).first(),
            );
          if (mode === "processing")
            await expect(p.getByText(/Ảnh đang được phân tích/)).toBeVisible();
          await shot(p, `${engine}-state-${mode}-320`);
          await c.close();
        }
        // Check GSAP against the actual mobile scroller with motion enabled.
        const animated = await browser.newContext({
          viewport: { width: 390, height: 844 },
          reducedMotion: "no-preference",
        });
        await installFixtures(animated, { authenticated: false });
        const a = await animated.newPage();
        a.on("pageerror", (e) => errors.push(`${engine}: ${e.message}`));
        await go(a, "/");
        for (const card of await a.locator(".how-card").all()) {
          await card.scrollIntoViewIfNeeded();
          await expect(card).toHaveCSS("opacity", "1");
        }
        await shot(a, `${engine}-how-animated-390`);
        await animated.close();
      }
      for (const context of contexts) {
        for (const p of context.pages())
          await p.waitForLoadState("networkidle");
        await context.close();
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await writeFile(
    resolve(
      artifacts,
      `${phase}${interactionsOnly ? "-interactions" : ""}-results.json`,
    ),
    JSON.stringify({ baseline, results, scenarios, errors }, null, 2),
  );
  await new Promise((done) => sockets.close(done));
  await server.close();
}
console.log(JSON.stringify({ phase, checks: results.length, errors }, null, 2));
if (!baseline) expect(errors).toEqual([]);

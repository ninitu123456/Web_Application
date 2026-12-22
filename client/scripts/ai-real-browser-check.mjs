import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
import { resolve } from "node:path";

export async function realAiBrowser({ url, email, password, artifacts }) {
  const browser = await chromium.launch({
    channel: process.env.FINDIT_BROWSER_CHANNEL || "chrome",
    headless: true,
  });
  try {
    const context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
    context.setDefaultTimeout(15000);
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === url
        ? route.continue()
        : route.abort(),
    );
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    async function loginAs(email, password) {
      const accountMenu = page.getByRole("button", {
        name: "Menu tài khoản",
        exact: true,
      });
      if (await accountMenu.isVisible()) {
        await accountMenu.click();
        await page
          .getByRole("menuitem", { name: "Đăng xuất", exact: true })
          .click();
        await expect(accountMenu).toBeHidden();
      }
      await page.goto(url + "/dang-nhap");
      await page.getByLabel("Email", { exact: true }).fill(email);
      await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
      await page
        .getByRole("button", { name: "Đăng nhập →", exact: true })
        .click();
      await expect(page).toHaveURL(url + "/");
      await accountMenu.click();
      const ownPosts = page.getByRole("menuitem", {
        name: "Đồ của tôi",
        exact: true,
      });
      await expect(ownPosts).toBeVisible();
      await expect(ownPosts).toHaveAttribute("href", "/bai-dang-cua-toi");
      await expect(page.locator(".account-head small")).toHaveText(email);
      await page.keyboard.press("Escape");
      await expect(ownPosts).toBeHidden();
    }
    await loginAs(email, password);
    return {
      loginAs,
      async upload(itemId, images) {
        await page.goto(url + `/do-vat/${itemId}/sua`);
        await expect(
          page.getByRole("heading", {
            name: "Sửa tin đăng",
            exact: true,
          }),
        ).toBeVisible();
        await page.locator('input[type="file"]').setInputFiles(images);
        for (let step = 0; step < 3; step++) {
          const next = page.getByRole("button", {
            name: "Tiếp tục",
            exact: true,
          });
          if (!(await next.isVisible())) break;
          await next.click();
        }
        await expect(
          page.getByRole("region", { name: "Xem trước tin đăng" }),
        ).toBeVisible();
        const uploaded = page.waitForResponse(
          (response) =>
            response.url().endsWith(`/api/items/${itemId}/images`) &&
            response.request().method() === "POST",
        );
        await page
          .getByRole("button", { name: "Lưu thay đổi", exact: true })
          .click();
        assert.equal((await uploaded).status(), 201);
        await expect(page).toHaveURL(url + `/do-vat/${itemId}`);
      },
      async suggestions(itemId, expected, screenshot) {
        await page.goto(url + `/do-vat/${itemId}?tab=matches`);
        const panel = page.locator(".ai-suggestions");
        await expect(panel).toBeVisible();
        await expect(
          panel.getByRole("heading", { name: "Gợi ý từ AI" }),
        ).toBeVisible();
        const visualRows = panel.locator(".ai-row.visual-suggestion");
        await expect(visualRows).toHaveCount(expected.length);
        for (const [index, item] of expected.entries()) {
          const card = visualRows.nth(index);
          await expect(card).toHaveAttribute(
            "data-item-id",
            String(item.itemId),
          );
          await expect(card.locator("h3")).toHaveText(item.title);
          const band =
            item.cosineScore >= 0.85
              ? "Rất giống"
              : item.cosineScore >= 0.7
                ? "Khá giống"
                : "Có thể liên quan";
          await expect(
            card.locator(".ai-source").filter({ hasText: "Giống về hình ảnh" }),
          ).toHaveText(`Giống về hình ảnh · ${band}`);
          await expect(card).not.toContainText(item.cosineScore.toFixed(3));
          const image = card.locator(".ai-thumb img").last();
          await expect(image).toBeVisible();
          await image.scrollIntoViewIfNeeded();
          await expect
            .poll(() =>
              image.evaluate(
                (image) => image.complete && image.naturalWidth > 0,
              ),
            )
            .toBe(true);
        }
        await expect(panel.getByText(/Dữ liệu minh họa/)).toHaveCount(0);
        if (!expected.length)
          await expect(
            panel.getByText("Chưa có gợi ý đồ vật phù hợp", { exact: true }),
          ).toBeVisible();
        if (screenshot)
          for (const width of [390, 1440]) {
            await page.setViewportSize({ width, height: 1000 });
            assert.ok(
              await page.evaluate(
                () => document.documentElement.scrollWidth <= innerWidth,
              ),
            );
            await page.screenshot({
              path: resolve(
                artifacts,
                `real-clip-${screenshot === "found" ? "found-" : ""}${width}.png`,
              ),
              fullPage: true,
            });
          }
      },
      async close() {
        try {
          assert.deepEqual(errors, []);
        } finally {
          await browser.close();
        }
      },
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}

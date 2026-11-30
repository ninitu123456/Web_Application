// Run after a client build with VITE_API_BASE_URL=/api. All API traffic is synthetic.
import { chromium, expect } from "@playwright/test";
import { preview } from "vite";
import { Server } from "socket.io";
import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import {
  installFixtures,
  items,
  claims,
  handover as original,
  user,
} from "./mobile-fixtures.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const directory = fileURLToPath(
  new URL("../../.cache/handover-check/", import.meta.url),
);
await mkdir(directory, { recursive: true });
const server = await preview({
  root,
  configFile: false,
  preview: { host: "127.0.0.1", port: 0 },
});
const sockets = new Server(server.httpServer);
const address = server.httpServer.address();
const base = `http://127.0.0.1:${address.port}`;
// Capture the full card without fixed navigation or chat scroll clipping.
const snapshotStyle =
  ".header,.bottom-nav{visibility:hidden!important}.chat-layout,.chat-main,.chat-history{height:auto!important;max-height:none!important;overflow:visible!important}.chat-heading{position:static!important}";
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({ reducedMotion: "reduce" });
  await installFixtures(context);
  let viewer = 1,
    state,
    item,
    claim,
    fail = false,
    slow = false,
    reject = false;
  let confirmations = 0;
  const stamp = "2026-11-29T08:00:00.000Z";
  function reset(owner = false, claimant = false, completed = false) {
    fail = slow = reject = false;
    state = {
      ...original,
      appointment: { ...original.appointment, status: "ACCEPTED" },
      ownerConfirmedAt: owner ? stamp : null,
      claimantConfirmedAt: claimant ? stamp : null,
      claimStatus: completed ? "COMPLETED" : "APPROVED",
      dispute: null,
    };
    item = {
      ...items[2],
      status: completed ? "RETURNED" : "CLAIMED",
      owner: { id: 1, fullName: "Minh", returnedCount: 3 },
    };
    claim = {
      ...claims[1],
      status: state.claimStatus,
      item: { ...item, category: "Điện tử", location: "Thư viện" },
      completedAt: completed ? stamp : null,
    };
  }
  reset();
  await context.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api/, "");
    const json = (data) => route.fulfill({ json: { success: true, data } });
    const list = (data) =>
      route.fulfill({
        json: {
          success: true,
          data,
          pagination: {
            page: 1,
            limit: 100,
            total: data.length,
            totalPages: 1,
          },
        },
      });
    if (path === "/users/me")
      return json({
        ...user,
        id: viewer,
        fullName: viewer === 1 ? "Minh" : "Lan",
        role: "USER",
      });
    if (path === "/items/3") return json(item);
    if (path === "/items/mine") return list(viewer === 1 ? [item] : []);
    if (path === "/items/3/claims" || path === "/claims/mine")
      return list([claim]);
    if (path === "/claims/2/handover") {
      if (slow) await new Promise((resolve) => setTimeout(resolve, 1200));
      if (fail)
        return route.fulfill({
          status: 503,
          json: { success: false, message: "Chưa thể tải thông tin bàn giao" },
        });
      return json(state);
    }
    if (path === "/claims/2/handover/confirm") {
      confirmations++;
      await new Promise((resolve) => setTimeout(resolve, 200));
      if (reject)
        return route.fulfill({
          status: 409,
          json: { success: false, message: "Trạng thái bàn giao đã thay đổi" },
        });
      state[viewer === 1 ? "ownerConfirmedAt" : "claimantConfirmedAt"] = stamp;
      if (state.ownerConfirmedAt && state.claimantConfirmedAt) {
        state.claimStatus = claim.status = "COMPLETED";
        item.status = claim.item.status = "RETURNED";
        claim.completedAt = stamp;
      }
      return json(state);
    }
    if (path === "/conversations/1/context")
      return json({
        peer: {
          id: viewer === 1 ? "2" : "1",
          fullName: viewer === 1 ? "Lan" : "Minh",
        },
        threads: [
          {
            item: {
              ...item,
              imageUrl: item.images[0].url,
              category: "Điện tử",
              location: "Thư viện",
            },
            role: viewer === 1 ? "OWNER" : "CLAIMANT",
            claim,
            handover: state,
          },
        ],
      });
    return route.fallback();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const panel = page.getByRole("region", {
    name: "Bàn giao đồ vật",
    exact: true,
  });
  async function open(chat = false) {
    await page.goto(
      base +
        (chat
          ? "/tin-nhan?hoi-thoai=1"
          : "/yeu-cau-cua-toi" + (viewer === 1 ? "?tab=gui-den-toi" : "")),
    );
    await expect(panel).toBeVisible();
  }
  async function noOverflow() {
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const overflow = await panel.evaluate(
      (el) => el.scrollWidth > el.clientWidth + 1,
    );
    expect(overflow).toBe(false);
    // The account/chat redesign embeds the card without a repeated item summary.
    if (await panel.locator(".handover-item-summary").count())
      expect(
        await panel
          .locator(".handover-item-summary > div:nth-child(2)")
          .evaluate((el) => el.getBoundingClientRect().width),
      ).toBeGreaterThan(90);
    for (const person of await panel.locator(".handover-person").all())
      expect(
        await person.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
      ).toBe(true);
  }
  async function confirmationState(owner, claimant) {
    const people = panel.locator(".handover-person");
    await expect(people).toHaveCount(2);
    await expect(panel.locator(".handover-person.confirmed")).toHaveCount(
      Number(owner) + Number(claimant),
    );
    for (const [index, confirmed] of [owner, claimant].entries()) {
      if (confirmed) await expect(people.nth(index)).toHaveClass(/confirmed/);
      else await expect(people.nth(index)).not.toHaveClass(/confirmed/);
    }
  }
  let checks = 0;
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const role of [1, 2]) {
      viewer = role;
      for (const [owner, claimant, complete] of [
        [false, false, false],
        [true, false, false],
        [false, true, false],
        [true, true, true],
      ]) {
        reset(owner, claimant, complete);
        await open();
        await confirmationState(owner, claimant);
        if (complete)
          await expect(
            panel.getByText("Bàn giao thành công", { exact: true }),
          ).toBeVisible();
        const mine = role === 1 ? owner : claimant;
        await expect(
          panel.getByRole("button", {
            name: role === 1 ? "Tôi đã giao đồ" : "Tôi đã nhận được đồ",
            exact: true,
          }),
        ).toHaveCount(mine || complete ? 0 : 1);
        await noOverflow();
        checks++;
        if (role === 1 && !owner && !claimant && [320, 1440].includes(width))
          await panel.screenshot({
            path: `${directory}/waiting-${width}.png`,
            style: snapshotStyle,
          });
        if (role === 2 && owner && claimant && width === 390)
          await panel.screenshot({
            path: `${directory}/completed-mobile.png`,
            style: snapshotStyle,
          });
      }
    }
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  viewer = 1;
  reset();
  await open();
  await panel
    .getByRole("button", { name: "Tôi đã giao đồ", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Xác nhận", exact: true })
    .dblclick();
  await expect(
    panel.getByText("Chờ người nhận xác nhận", { exact: true }),
  ).toBeVisible();
  expect(confirmations).toBe(1);
  expect(state.claimStatus).toBe("APPROVED");
  viewer = 2;
  await open();
  await panel
    .getByRole("button", { name: "Tôi đã nhận được đồ", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Xác nhận", exact: true })
    .click();
  await expect(
    panel.getByText("Bàn giao thành công", { exact: true }),
  ).toBeVisible();
  expect(confirmations).toBe(2);
  await expect(panel.getByRole("button")).toHaveCount(0);

  reset();
  fail = true;
  await open();
  await expect(panel.getByRole("alert")).toBeVisible();
  fail = false;
  await panel.getByRole("button", { name: "Thử tải lại", exact: true }).click();
  await expect(
    panel.getByRole("button", { name: "Tôi đã nhận được đồ", exact: true }),
  ).toBeVisible();
  reset();
  slow = true;
  await open();
  await expect(
    panel.getByText("Đang tải dữ liệu…", { exact: true }),
  ).toBeVisible();
  await confirmationState(false, false);
  reset();
  state.dispute = { reason: "Sai món đồ", by: 2, at: stamp, resolvedAt: null };
  await open();
  await expect(
    panel.getByText("Bàn giao đang được xem xét", { exact: true }),
  ).toBeVisible();
  await expect(panel.getByRole("button")).toHaveCount(0);
  reset(false, false, true);
  await open();
  await expect(panel.getByText(/chưa có đủ dữ liệu xác nhận/)).toBeVisible();
  await expect(
    panel.getByText("Đã xác nhận giao đồ", { exact: true }),
  ).toHaveCount(0);
  reset();
  item.status = claim.item.status = "CLOSED";
  await open();
  await expect(
    panel.getByRole("button", { name: "Tôi đã nhận được đồ", exact: true }),
  ).toHaveCount(0);
  reset();
  viewer = 99;
  await open();
  await expect(
    panel.getByText("Bạn không có quyền xác nhận bàn giao này.", {
      exact: true,
    }),
  ).toBeVisible();
  reset();
  viewer = 2;
  reject = true;
  await open();
  await panel
    .getByRole("button", { name: "Tôi đã nhận được đồ", exact: true })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Xác nhận", exact: true })
    .click();
  await expect(panel.getByRole("alert")).toBeVisible();
  expect(state.claimantConfirmedAt).toBe(null);
  // Another browser confirms: focusing this tab must refresh authoritative data.
  reset();
  viewer = 1;
  await open();
  await confirmationState(false, false);
  state.claimantConfirmedAt = stamp;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(
    panel.getByText("Chờ người giao xác nhận", { exact: true }),
  ).toBeVisible();
  await confirmationState(false, true);
  state.ownerConfirmedAt = stamp;
  state.claimStatus = claim.status = "COMPLETED";
  item.status = claim.item.status = "RETURNED";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(
    panel.getByText("Bàn giao thành công", { exact: true }),
  ).toBeVisible();
  for (const width of [320, 768, 1440]) {
    reset();
    viewer = 1;
    await page.setViewportSize({ width, height: 900 });
    await open(true);
    await expect(
      panel.getByRole("button", { name: "Tôi đã giao đồ", exact: true }),
    ).toBeVisible();
    await noOverflow();
    await page.screenshot({ path: `${directory}/chat-viewport-${width}.png` });
    await panel.screenshot({
      path: `${directory}/chat-${width}.png`,
      style: snapshotStyle,
    });
  }
  expect(errors).toEqual([]);
  console.log(
    `PASS: ${checks} role/state/viewport combinations; confirmation dialog, duplicate click, completion, errors/retry, loading, dispute, legacy data, invalid item, permissions and chat. Screenshots: ${directory}`,
  );
} finally {
  await browser?.close();
  await new Promise((resolve) => sockets.close(resolve));
  await new Promise((resolve) => server.httpServer.close(resolve));
}

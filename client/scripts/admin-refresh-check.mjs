import { expect } from "@playwright/test";
import assert from "node:assert/strict";
import { resolve } from "node:path";

// Fault/empty fixtures are confined to the isolated browser test, never app code.
export async function adminRefreshCheck({ page, url, artifacts, reportId }) {
  assert.ok(process.env.FINDIT_ISOLATED_DATADIR);
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(`${url}/quan-tri`);
  await expect(
    page.getByRole("heading", { name: "Tổng quan hệ thống", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".adm-ring")).toBeVisible();
  assert.equal(
    await page.locator(".header").count(),
    0,
    "Public header is absent in admin",
  );
  await expect(
    page.locator('.adm-queue a[href="/quan-tri/bao-cao"]'),
  ).toContainText("Báo cáo vi phạm");
  // Every day of the window has a column, including days without activity.
  await expect(page.locator(".adm-column button")).toHaveCount(30);
  await page.locator(".adm-column button").last().focus();
  await expect(page.locator(".adm-column button").last()).toHaveAttribute(
    "data-tooltip",
    /thao tác/,
  );
  // The focused column's tooltip sits over the summary link; leave the chart first.
  await page.locator(".adm-column button").last().blur();
  await page.getByText("Xem bảng số liệu", { exact: true }).click();
  await expect(page.locator(".admin-data-table table")).toBeVisible();
  await page.screenshot({
    path: resolve(artifacts, "desktop-admin-dashboard.png"),
    fullPage: true,
  });
  for (const width of [360, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      `Dashboard fits ${width}px`,
    );
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({
    path: resolve(artifacts, "mobile-admin-dashboard.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });

  // The resolved filter is a pressed status card; the first report opens by itself.
  await page.goto(`${url}/quan-tri/bao-cao?status=RESOLVED&page=1`);
  const resolvedCard = page.getByRole("button", { name: /Đã xử lý/ });
  await expect(resolvedCard).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".adm-report h2")).toBeVisible();
  const record = page.locator(
    `a[href="/quan-tri/bao-cao/${reportId}?status=RESOLVED&page=1"]`,
  );
  await record.click();
  await expect(record).toHaveAttribute("aria-current", "page");
  const reason = (
    await record.locator(".adm-split-top strong").textContent()
  )?.trim();
  assert.ok(reason, "Report row shows its reason");
  await expect(
    page
      .locator(".adm-report")
      .getByRole("heading", { name: reason, exact: true }),
  ).toBeVisible();
  // Breadcrumb names the report by its reason, never by an id.
  await expect(page.locator(".adm-breadcrumb strong")).toHaveText(reason);
  assert.doesNotMatch(
    await page.locator("main").innerText(),
    new RegExp(`#${reportId}\\b`),
  );
  await page.screenshot({
    path: resolve(artifacts, "desktop-admin-reports.png"),
    fullPage: true,
  });
  await page.reload();
  await expect(
    page.locator(".adm-report .badge").filter({ hasText: "Đã giải quyết" }),
  ).toBeVisible();
  assert.equal(
    await page
      .getByRole("button", { name: "Bắt đầu xem xét", exact: true })
      .count(),
    0,
    "Terminal report cannot be reopened",
  );
  await page.setViewportSize({ width: 360, height: 800 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "Reports fit 360px",
  );
  await page.screenshot({
    path: resolve(artifacts, "mobile-admin-reports.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goBack();
  await page.goForward();
  await expect(resolvedCard).toHaveAttribute("aria-pressed", "true");

  // Later list pages stay in the URL while a record is open.
  await page.goto(`${url}/quan-tri/bao-cao/${reportId}?status=RESOLVED&page=2`);
  await expect(page.locator(".adm-report h2")).toBeVisible();
  assert.equal(new URL(page.url()).searchParams.get("page"), "2");
  // Choosing another status card resets pagination.
  await page.getByRole("button", { name: /Chờ xem xét/ }).click();
  assert.equal(
    new URL(page.url()).searchParams.get("page"),
    null,
    "Changing the status resets pagination",
  );
  await page.route("**/api/admin/dashboard**", (route) =>
    route.fulfill({
      status: 503,
      contentType: "application/json",
      body: JSON.stringify({ success: false }),
    }),
  );
  await page.goto(`${url}/quan-tri`);
  await expect(
    page.getByRole("alert").filter({ hasText: "Chưa thể tải nội dung" }),
  ).toBeVisible();
  await page.unroute("**/api/admin/dashboard**");
  await page.getByRole("button", { name: "Thử tải lại", exact: true }).click();
  await expect(page.locator(".adm-ring")).toBeVisible();
  await page.route("**/api/admin/dashboard**", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    const data = body.data;
    data.users = { total: 0, active: 0, suspended: 0, admins: 0 };
    for (const key of ["items", "claims", "reports"]) {
      for (const field of Object.keys(data[key])) {
        if (field !== "byStatus") data[key][field] = 0;
      }
      for (const status of Object.keys(data[key].byStatus))
        data[key].byStatus[status] = 0;
    }
    data.matches.total = 0;
    data.categories = [];
    data.recentActivity = [];
    data.monthlyItems = [];
    data.recentLogs = [];
    if (data.queue)
      for (const key of Object.keys(data.queue)) data.queue[key] = 0;
    if (data.growth)
      for (const key of Object.keys(data.growth)) data.growth[key] = 0;
    await route.fulfill({ response, json: body });
  });
  await page.reload();
  // Empty windows still draw every day, all as empty columns.
  await expect(page.locator(".adm-column button.empty")).toHaveCount(30);
  await expect(page.locator(".adm-kpi strong").first()).toHaveText("0");
  assert.doesNotMatch(await page.locator("main").innerText(), /NaN|Infinity/);
  await expect(
    page.getByText("Chưa có bài đăng.", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: resolve(artifacts, "mobile-admin-dashboard-empty.png"),
    fullPage: true,
  });
  await page.unroute("**/api/admin/dashboard**");
  await page.setViewportSize({ width: 1440, height: 1000 });
}

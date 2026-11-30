// Synthetic geometry/paint regression. This is not an iOS device test.
import { chromium, webkit } from "@playwright/test";
import { createServer } from "vite";
import { Server } from "socket.io";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import {
  attachFixtureServer,
  installAuditFixtures,
} from "./mobile-audit-fixture-server.mjs";

const baseline = process.argv.includes("--baseline");
const phase = baseline ? "before" : "after";
const port = baseline ? 5177 : 5176;
const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(
  root,
  "../presentation/screenshots/mobile-dock-regression",
);
await mkdir(output, { recursive: true });
process.env.VITE_API_BASE_URL = "/api";
const originals = new Map();
if (baseline)
  for (const file of [
    "src/components/Layout.tsx",
    "src/styles/components.css",
    "src/styles/responsive.css",
  ]) {
    originals.set(
      resolve(root, file).replaceAll("\\", "/"),
      execFileSync("git", ["show", `d763603:client/${file}`], {
        cwd: root,
        encoding: "utf8",
      }),
    );
  }
const server = await createServer({
  root,
  plugins: [
    {
      name: "dock-regression",
      enforce: "pre",
      configureServer: attachFixtureServer,
      load(id) {
        return originals.get(id.split("?")[0]);
      },
    },
  ],
  server: { host: "127.0.0.1", port, strictPort: true },
});
const sockets = new Server(server.httpServer);
const results = [],
  errors = [];
await server.listen();
const base = `http://127.0.0.1:${port}`;
const settle = (page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
async function go(page, path) {
  await page.waitForLoadState("networkidle");
  await page.goto(base + path);
  await page.locator("h1").first().waitFor({ state: "attached" });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
  await settle(page);
}
async function measure(page, label, screenshot = false) {
  if (
    screenshot &&
    /how-entry|how-title|how-middle|rotated-portrait/.test(label)
  )
    await page.waitForTimeout(1100); // capture the settled GSAP reveal as well
  await settle(page);
  const value = await page.evaluate(() => {
    const rect = (selector) =>
      document.querySelector(selector)?.getBoundingClientRect().toJSON();
    const content = document.querySelector(".page-scroll");
    const nav = rect(".bottom-nav"),
      scroll = rect(".page-scroll"),
      header = rect(".header"),
      dock = rect(".mobile-dock");
    const failures = [],
      leaks = [];
    const vv = {
      height: visualViewport?.height ?? innerHeight,
      top: visualViewport?.offsetTop ?? 0,
      scale: visualViewport?.scale ?? 1,
    };
    if (nav?.height) {
      if (scroll.bottom > nav.top + 0.5)
        failures.push("content intersects nav");
      if (scroll.top < header.bottom - 0.5)
        failures.push("content intersects header");
      if (nav.bottom > vv.top + vv.height + 0.5)
        failures.push("nav outside visual viewport");
      if (dock && scroll.bottom > dock.top + 0.5)
        failures.push("content intersects dock row");
      if (
        Math.abs(window.scrollY) > 0.5 ||
        document.documentElement.scrollHeight > innerHeight + 1
      )
        failures.push("document also scrolls in portrait");
      // Inspect the entire dock strip, including its gap and rounded corners.
      // Ignore top-layer dialogs: they intentionally cover navigation.
      if (!document.querySelector("dialog[open]")) {
        for (
          let y = scroll.bottom + 1;
          y < Math.min(nav.bottom + 8, vv.height);
          y += 4
        ) {
          for (let x = 2; x < innerWidth; x += 8) {
            const hits = document.elementsFromPoint(x, y);
            const leaked = hits.find(
              (el) => el !== content && content.contains(el),
            );
            if (leaked)
              leaks.push({
                x,
                y,
                element: leaked.tagName + "." + leaked.className,
              });
          }
        }
      }
      if (leaks.length)
        failures.push("page content painted/hit below scrollport");
    } else if (location.pathname.startsWith("/quan-tri")) {
      if (document.documentElement.scrollWidth > innerWidth + 1)
        failures.push("admin horizontal overflow");
    } else failures.push("missing mobile nav");
    return {
      route: location.pathname,
      width: innerWidth,
      height: innerHeight,
      vv,
      documentScrollY: scrollY,
      scrollTop: content?.scrollTop,
      scroll,
      header,
      nav,
      dock,
      leaks: leaks.slice(0, 5),
      failures,
    };
  });
  results.push({ label, ...value });
  if (screenshot)
    await page.screenshot({ path: resolve(output, `${phase}-${label}.png`) });
}
async function scrollTo(page, selector, fraction = 0) {
  await page
    .locator(selector)
    .first()
    .evaluate((el, fraction) => {
      const scroller = el.closest(".page-scroll");
      const r = el.getBoundingClientRect(),
        s = scroller.getBoundingClientRect();
      scroller.scrollTop += r.top - s.top - fraction * s.height;
    }, fraction);
}
async function visualHeight(page, height, event) {
  await page.evaluate(
    ({ height, event }) => {
      Object.defineProperty(visualViewport, "height", {
        configurable: true,
        get: () => height,
      });
      visualViewport.dispatchEvent(new Event(event));
    },
    { height, event },
  );
  await settle(page);
}
try {
  for (const [engine, type] of [
    ["chromium", chromium],
    ["webkit", webkit],
  ]) {
    const browser = await type.launch();
    try {
      for (const [width, height] of [
        [320, 700],
        [375, 812],
        [390, 844],
        [430, 932],
      ]) {
        const context = await browser.newContext({
          viewport: { width, height },
          isMobile: true,
          hasTouch: true,
          reducedMotion: "no-preference",
        });
        await installAuditFixtures(context, { authenticated: false });
        const page = await context.newPage();
        page.on("pageerror", (error) =>
          errors.push(`${engine}: ${error.message}`),
        );
        page.on("console", (msg) => {
          if (msg.type() === "error") errors.push(`${engine}: ${msg.text()}`);
        });
        const prefix = `${engine}-${width}`;
        await go(page, "/");
        await page.waitForTimeout(2200); // allow the intro, not reduced-motion substitutes
        await measure(page, `${prefix}-home-top`, true);
        await scrollTo(page, "#how-title", 0.9);
        await measure(page, `${prefix}-how-entry`, true);
        await scrollTo(page, ".how", 0.02);
        await measure(page, `${prefix}-how-title`, true);
        await scrollTo(page, ".how-card:nth-child(2)", 0.2);
        await page.waitForTimeout(1000);
        await measure(page, `${prefix}-how-middle`, true);
        // Fine sweep across the section boundary; no screenshot styles or scrollIntoView.
        const start = await page
          .locator(".page-scroll")
          .evaluate((el) => el.scrollTop);
        for (let i = 0; i <= 24; i++) {
          await page.locator(".page-scroll").evaluate(
            (el, top) => {
              el.scrollTop = top;
            },
            Math.max(0, start - 700 + i * 50),
          );
          await measure(page, `${prefix}-sweep-${i}`);
        }
        await scrollTo(page, ".footer-bottom");
        await measure(page, `${prefix}-home-end`, true);
        // Actual layout viewport resize, including both sides of the 760px breakpoint.
        await page.setViewportSize({ width: height, height: width });
        await page
          .locator("#how-title")
          .evaluate((el) => el.scrollIntoView({ block: "center" }));
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(300);
        await scrollTo(page, "#how-title", 0.15);
        await measure(page, `${prefix}-rotated-portrait`, true);
        await page.setViewportSize({ width, height: height - 100 });
        await measure(page, `${prefix}-toolbar-layout`, true);
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(150); // drain native resize before replaying a different event
        // Controlled viewport replay: layout height stays unchanged. Scroll-only
        // notification checks resynchronization beyond the old resize-only test.
        await visualHeight(page, height - 100, "scroll");
        await measure(page, `${prefix}-toolbar-scroll-only`, true);
        await visualHeight(page, height, "resize");
        await measure(page, `${prefix}-toolbar-restored`, true);
        // Containing-block diagnostic. It is synthetic, not the actual how-title:
        // a positioned route child must belong to the scrolling content, never ICB.
        await page.locator(".page-scroll").evaluate((el) => {
          el.scrollTop = 0;
          const probe = document.createElement("span");
          probe.id = "dock-containment-probe";
          probe.style.cssText =
            "position:absolute;left:0;bottom:0;width:12px;height:12px;background:red";
          el.append(probe);
        });
        await measure(page, `${prefix}-positioned-child-diagnostic`);
        await page
          .locator("#dock-containment-probe")
          .evaluate((el) => el.remove());
        await page.waitForLoadState("networkidle");
        await context.close();

        const user = await browser.newContext({
          viewport: { width, height },
          isMobile: true,
          hasTouch: true,
        });
        await installAuditFixtures(user, { role: "USER" });
        const p = await user.newPage();
        p.on("pageerror", (error) =>
          errors.push(`${engine}: ${error.message}`),
        );
        p.on("console", (msg) => {
          if (msg.type() === "error") errors.push(`${engine}: ${msg.text()}`);
        });
        for (const [name, route] of [
          ["explore", "/kham-pha"],
          ["detail", "/do-vat/2"],
          ["chat", "/tin-nhan?hoi-thoai=1"],
          ["profile", "/ho-so"],
        ]) {
          await go(p, route);
          for (const [stage, ratio] of [
            ["top", 0],
            ["middle", 0.5],
            ["end", 1],
          ]) {
            await p.locator(".page-scroll").evaluate((el, ratio) => {
              el.scrollTop = ratio * (el.scrollHeight - el.clientHeight);
            }, ratio);
            await measure(p, `${prefix}-${name}-${stage}`, true);
          }
          await visualHeight(p, height - 100, "scroll");
          await measure(p, `${prefix}-${name}-toolbar`, true);
          await visualHeight(p, height, "resize");
        }
        await go(p, "/do-vat/2");
        await p.getByRole("button", { name: /Gửi yêu cầu nhận lại/ }).click();
        await measure(p, `${prefix}-claim`, true);
        const dialog = await p.getByRole("dialog").boundingBox();
        if (dialog.y < 0 || dialog.y + dialog.height > height + 1)
          errors.push(`${prefix}: dialog outside viewport`);
        await p.waitForLoadState("networkidle");
        await user.close();

        const admin = await browser.newContext({
          viewport: { width, height },
          isMobile: true,
          hasTouch: true,
        });
        await installAuditFixtures(admin, { role: "ADMIN" });
        const a = await admin.newPage();
        a.on("pageerror", (error) =>
          errors.push(`${engine}: ${error.message}`),
        );
        a.on("console", (msg) => {
          if (msg.type() === "error") errors.push(`${engine}: ${msg.text()}`);
        });
        await go(a, "/quan-tri/nhat-ky");
        await measure(a, `${prefix}-admin`, true);
        await a.waitForLoadState("networkidle");
        await admin.close();
      }
    } finally {
      await browser.close();
    }
  }
} finally {
  await writeFile(
    resolve(output, `${phase}-results.json`),
    JSON.stringify(
      { baselineRef: "d763603", baseline, results, errors },
      null,
      2,
    ),
  );
  await new Promise((done) => sockets.close(done));
  await server.close();
}
const failed = results.filter((r) => r.failures.length);
console.log(
  JSON.stringify(
    {
      phase,
      checks: results.length,
      failed: failed.map((r) => ({ label: r.label, failures: r.failures })),
      errors,
    },
    null,
    2,
  ),
);
if (failed.length || errors.length) process.exitCode = 1;

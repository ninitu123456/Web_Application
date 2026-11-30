// Reproduce the user-confirmed hero overlap with real GSAP animations enabled.
import { chromium, webkit } from "@playwright/test";
import { createServer } from "vite";
import { Server } from "socket.io";
import { mkdir, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import {
  attachFixtureServer,
  installAuditFixtures,
} from "./mobile-audit-fixture-server.mjs";

const baseline = process.argv.includes("--baseline");
const phase = baseline ? "before" : "after";
const root = fileURLToPath(new URL("../", import.meta.url));
const output = resolve(root, "../presentation/screenshots/home-hero-spacing");
const cssPath = resolve(root, "src/styles/responsive.css").replaceAll(
  "\\",
  "/",
);
const original = baseline
  ? execFileSync("git", ["show", "a3211bb:client/src/styles/responsive.css"], {
      cwd: root,
      encoding: "utf8",
    })
  : undefined;
await mkdir(output, { recursive: true });
process.env.VITE_API_BASE_URL = "/api";
const server = await createServer({
  root,
  plugins: [
    {
      name: "hero-spacing-fixtures",
      enforce: "pre",
      configureServer: attachFixtureServer,
      load(id) {
        if (id.split("?")[0] === cssPath) return original;
      },
    },
  ],
  server: { host: "127.0.0.1", port: baseline ? 5179 : 5178, strictPort: true },
});
const sockets = new Server(server.httpServer);
await server.listen();
const base = `http://127.0.0.1:${baseline ? 5179 : 5178}`;
const results = [],
  errors = [];
async function sample(page, label, animated) {
  await page.locator(".hero-stats").waitFor({ state: "attached" });
  const result = await page.evaluate(
    (duration) =>
      new Promise((done) => {
        const start = performance.now(),
          frames = [];
        function tick() {
          const entries = [...document.querySelectorAll(".hero-entry")];
          const stats = document.querySelector(".hero-stats");
          const box = stats.getBoundingClientRect();
          const cards = entries.map((el) => ({
            rect: el.getBoundingClientRect().toJSON(),
            transform: getComputedStyle(el).transform,
            inline: el.style.transform,
          }));
          frames.push({
            ms: performance.now() - start,
            gap: box.top - Math.max(...cards.map((c) => c.rect.bottom)),
            stats: box.toJSON(),
            cards,
          });
          if (performance.now() - start < duration) requestAnimationFrame(tick);
          else {
            const last = frames.at(-1),
              worst = frames.reduce((a, b) => (a.gap < b.gap ? a : b));
            done({
              width: innerWidth,
              frameCount: frames.length,
              minGap: worst.gap,
              finalGap: last.gap,
              worst,
              last,
              transition: getComputedStyle(entries[0]).transitionProperty,
              scrollWidth: document.documentElement.scrollWidth,
            });
          }
        }
        tick();
      }),
    animated ? 2600 : 150,
  );
  const failures = [];
  if (result.minGap < 16)
    failures.push("action cards overlap/approach statistics during animation");
  if (Math.abs(result.finalGap - 20) > 0.5)
    failures.push("settled hero gap is not 20px");
  if (result.scrollWidth > result.width + 1)
    failures.push("horizontal overflow");
  results.push({ label, animated, ...result, failures });
  // Capture the actual viewport after scrolling; no screenshot CSS overrides.
  await page.evaluate(() => document.fonts.ready);
  await page
    .locator(".hero-stats")
    .evaluate((el) => el.scrollIntoView({ block: "center" }));
  await page.screenshot({ path: resolve(output, `${phase}-${label}.png`) });
}
try {
  for (const [engine, type] of [
    ["chromium", chromium],
    ["webkit", webkit],
  ]) {
    const browser = await type.launch();
    try {
      for (const motion of ["no-preference", "reduce"])
        for (const width of [320, 375, 390, 414, 430]) {
          const context = await browser.newContext({
            viewport: { width, height: 844 },
            isMobile: true,
            hasTouch: true,
            reducedMotion: motion,
          });
          await installAuditFixtures(context, { authenticated: false });
          const page = await context.newPage();
          page.on("pageerror", (error) =>
            errors.push(`${engine}: ${error.message}`),
          );
          page.on("console", (msg) => {
            if (msg.type() === "error") errors.push(`${engine}: ${msg.text()}`);
          });
          await page.goto(base);
          await sample(
            page,
            `${engine}-${width}-${motion}`,
            motion === "no-preference",
          );
          if (motion === "no-preference" && width === 430) {
            await page.waitForLoadState("networkidle");
            await page.reload();
            await sample(page, `${engine}-${width}-reload`, true);
            await page.setViewportSize({ width: 844, height: 430 });
            await page.waitForTimeout(300);
            await page.setViewportSize({ width: 430, height: 844 });
            await sample(
              page,
              `${engine}-${width}-portrait-after-rotation`,
              true,
            );
            // SPA unmount/remount runs the same intro again.
            await page.locator(".bottom-nav a[href='/kham-pha']").click();
            await page.locator(".explore-page").waitFor();
            await page.locator(".bottom-nav a[href='/']").click();
            await sample(page, `${engine}-${width}-spa-return`, true);
          }
          await page.waitForLoadState("networkidle");
          await context.close();
        }
      const desktop = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        reducedMotion: "reduce",
      });
      await installAuditFixtures(desktop, { authenticated: false });
      const p = await desktop.newPage();
      await p.goto(base);
      await p.waitForLoadState("networkidle");
      await p.evaluate(() => document.fonts.ready);
      await p.screenshot({
        path: resolve(output, `${phase}-${engine}-desktop-1440.png`),
      });
      await desktop.close();
    } finally {
      await browser.close();
    }
  }
} finally {
  await writeFile(
    resolve(output, `${phase}-results.json`),
    JSON.stringify(
      { baselineRef: "a3211bb", baseline, results, errors },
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
      failed: failed.map((r) => ({
        label: r.label,
        minGap: r.minGap,
        finalGap: r.finalGap,
        failures: r.failures,
      })),
      errors,
    },
    null,
    2,
  ),
);
if (failed.length || errors.length) process.exitCode = 1;

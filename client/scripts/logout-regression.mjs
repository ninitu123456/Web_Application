import assert from "node:assert/strict";

// Run against the real local application, e.g. from the isolated R1 harness.
// The caller supplies synthetic credentials through login(); never persist them.
export async function verifyLogoutRegression({
  page,
  origin,
  role,
  protectedRoute,
  login,
  heldTokenStatus,
  screenshot,
}) {
  const results = [];
  for (let iteration = 1; iteration <= 3; iteration++) {
    await login();
    const heldToken = await page.evaluate(() =>
      sessionStorage.getItem("findit.session"),
    );
    assert.ok(heldToken, "Login must establish the browser session");
    if (iteration === 1) await screenshot(`TC-R1-19-${role}-before`);
    const navigations = [];
    const observe = (frame) => {
      if (frame === page.mainFrame())
        navigations.push(new URL(frame.url()).pathname);
    };
    page.on("framenavigated", observe);
    try {
      if (role === "USER") {
        await page
          .getByRole("button", { name: "Menu tài khoản", exact: true })
          .click();
        await page
          .getByRole("menuitem", { name: "Đăng xuất", exact: true })
          .click();
      } else {
        await page
          .getByRole("button", { name: "Đăng xuất", exact: true })
          .click();
      }
      await page.waitForURL(origin + "/", { timeout: 5000 });
      await page
        .getByText("Đang tải trang chủ…", { exact: true })
        .waitFor({ state: "hidden" });
      // Detect a late competing Navigate, after the home route has settled.
      await page.waitForTimeout(500);
      assert.equal(page.url(), origin + "/");
      assert.equal(
        navigations.includes("/dang-nhap"),
        false,
        "Logout must not detour through login",
      );
      assert.equal(
        await page.evaluate(() => sessionStorage.getItem("findit.session")),
        null,
      );
      assert.equal(
        await page
          .getByRole("button", { name: "Menu tài khoản", exact: true })
          .count(),
        0,
      );
      if (iteration === 1) await screenshot(`TC-R1-19-${role}-home`);
    } catch (error) {
      await screenshot(`TC-R1-19-${role}-regression-failure`);
      throw error;
    } finally {
      page.off("framenavigated", observe);
    }
    assert.equal(
      await heldTokenStatus(heldToken),
      200,
      "Local logout must retain existing JWT semantics",
    );
    await page.goto(origin + protectedRoute);
    await page.waitForURL((url) => url.pathname === "/dang-nhap");
    assert.equal(new URL(page.url()).searchParams.get("next"), protectedRoute);
    if (iteration === 1) await screenshot(`TC-R1-19-${role}-protected-denied`);
    await page.reload();
    assert.equal(new URL(page.url()).pathname, "/dang-nhap");
    assert.equal(
      await page.evaluate(() => sessionStorage.getItem("findit.session")),
      null,
    );
    results.push({
      role,
      iteration,
      home: "/",
      navigations,
      sessionCleared: true,
      protectedRedirect: "/dang-nhap",
      heldJwtStatus: 200,
    });
  }
  return results;
}

// Serve the existing synthetic DTOs over real same-origin HTTP. WebKit can
// report CORS errors when a Playwright-fulfilled fetch is aborted by navigation.
// Keeping the actual transport avoids that interception race without filtering
// console errors or changing application API behavior.
import { installFixtures } from "./mobile-fixtures.mjs";

export async function attachFixtureServer(server) {
  const handlers = new Map();
  for (const role of ["USER", "ADMIN", "guest"]) {
    for (const mode of ["ready", "loading", "empty", "error", "processing"]) {
      await installFixtures(
        {
          addInitScript: async () => {},
          route: async (_pattern, handler) =>
            handlers.set(`${role}:${mode}`, handler),
        },
        { role, mode, authenticated: role !== "guest" },
      );
    }
  }
  server.middlewares.use(async (req, res, next) => {
    if (!req.url?.startsWith("/api/")) return next();
    const key = `${req.headers["x-audit-role"] || "USER"}:${req.headers["x-audit-mode"] || "ready"}`;
    const handler = handlers.get(key);
    if (!handler) {
      res.statusCode = 400;
      res.end("Invalid fixture identity");
      return;
    }
    try {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body = Buffer.concat(chunks).toString();
      await handler({
        request: () => ({
          url: () => `http://127.0.0.1${req.url}`,
          method: () => req.method,
          postData: () => body,
          postDataJSON: () => JSON.parse(body),
        }),
        fulfill: async ({ status = 200, json }) => {
          if (res.destroyed) return;
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json");
          res.end(JSON.stringify(json));
        },
      });
    } catch (error) {
      next(error);
    }
  });
}

export async function installAuditFixtures(context, options = {}) {
  const { role = "USER", mode = "ready", authenticated = true } = options;
  await context.setExtraHTTPHeaders({
    "x-audit-role": authenticated ? role : "guest",
    "x-audit-mode": mode,
  });
  // Reuse session setup, while the HTTP server owns the data transport.
  await installFixtures(
    {
      addInitScript: context.addInitScript.bind(context),
      route: async () => {},
    },
    options,
  );
}

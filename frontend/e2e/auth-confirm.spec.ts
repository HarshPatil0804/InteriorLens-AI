import { createServer, type Server } from "node:http";
import { test, expect } from "@playwright/test";

const TOKEN = "e2e-synthetic-token-hash-1234567890";
const CONFIRM_PATH = "/auth/confirm";

type HostilePage = { html: string; headers?: Record<string, string> };

async function startHostileServer(pages: Record<string, HostilePage>): Promise<{ server: Server; origin: string }> {
  const server = createServer((request, response) => {
    const page = pages[(request.url ?? "/").split("?")[0]];
    if (!page) {
      response.writeHead(404);
      response.end();
      return;
    }
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", ...(page.headers ?? {}) });
    response.end(page.html);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Test server has no address");
  return { server, origin: `http://127.0.0.1:${address.port}` };
}

async function stopHostileServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve) => server.close(() => resolve()));
}

function hostileFormPage(action: string, token: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"></head><body>
<form method="post" action="${action}">
<input type="hidden" name="token_hash" value="${token}">
<input type="hidden" name="type" value="email">
<input type="hidden" name="csrf" value="${"b".repeat(64)}">
<button type="submit">Send</button>
</form></body></html>`;
}

test("confirmation page strips the token from the URL, sets strict headers and never consumes on GET", async ({
  page,
  context,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  const external: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (new URL(url).origin === baseURL) return route.continue();
    external.push(url);
    return route.abort();
  });

  const response = await page.goto(
    `/auth/confirm?token_hash=${TOKEN}&type=email&next=${encodeURIComponent("https://evil.invalid/steal")}`,
  );
  expect(response?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe(CONFIRM_PATH);
  expect(page.url()).not.toContain(TOKEN);
  expect(page.url()).not.toContain("evil.invalid");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Confirm your email address");
  await expect(page.getByRole("button", { name: "Confirm email" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Confirm email" })).toHaveCSS("min-height", "44px");
  const form = page.locator('form[action="/auth/confirm"]');
  await expect(form).toHaveAttribute("method", "post");
  await expect(form.locator('input[name="token_hash"]')).toHaveValue(TOKEN);
  await expect(form.locator('input[name="type"]')).toHaveValue("email");
  await expect(form.locator('input[name="csrf"]')).toHaveValue(/^[a-f0-9]{64}$/);
  await expect(page.locator('script[src], link[href], img[src]')).toHaveCount(0);

  const headers = response!.headers();
  expect(headers["cache-control"]).toContain("no-store");
  expect(headers["pragma"]).toBe("no-cache");
  expect(headers["expires"]).toBe("0");
  expect(headers["referrer-policy"]).toBe("origin");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  const csp = headers["content-security-policy"];
  expect(csp).toContain("form-action 'self'");
  expect(csp).toContain("default-src 'none'");
  expect(csp).not.toContain("unsafe-inline");
  const nonce = csp.match(/script-src 'nonce-([^']+)'/)?.[1];
  expect(nonce).toBeTruthy();
  expect(csp).toContain(`style-src 'nonce-${nonce}'`);
  // Browsers hide the nonce content attribute after parsing, so read the DOM property.
  const domNonces = await page.evaluate(() => ({
    script: (document.querySelector("script") as HTMLScriptElement | null)?.nonce,
    style: (document.querySelector("style") as HTMLStyleElement | null)?.nonce,
  }));
  expect(domNonces).toEqual({ script: nonce, style: nonce });
  expect(external).toEqual([]);

  const cookies = await context.cookies();
  expect(cookies.filter((cookie) => cookie.name.startsWith("sb-"))).toEqual([]);
  const csrfCookies = cookies.filter((cookie) => cookie.name === "il-confirm-csrf");
  expect(csrfCookies).toHaveLength(1);
  expect(csrfCookies[0].httpOnly).toBe(true);
  expect(csrfCookies[0].path).toBe("/auth/confirm");
  expect(csrfCookies[0].sameSite).toBe("Lax");
  expect(csrfCookies[0].value).toMatch(/^email\.[a-f0-9]{64}$/);

  // A scanner-like second GET with the same token never consumes it or creates a session.
  const scanner = await page.request.get(
    `/auth/confirm?token_hash=${TOKEN}&type=email`,
    { maxRedirects: 0 },
  );
  expect(scanner.status()).toBe(200);
  expect(await scanner.text()).toContain("Confirm your email address");
  const afterScanner = await context.cookies();
  expect(afterScanner.filter((cookie) => cookie.name.startsWith("sb-"))).toEqual([]);
  expect(afterScanner.filter((cookie) => cookie.name === "il-recovery")).toEqual([]);
  expect(errors).toEqual([]);
});

test("recovery confirmation page uses the recovery type and invalid GET links fail safely", async ({
  page,
  baseURL,
}) => {
  await page.goto(`/auth/confirm?token_hash=${TOKEN}&type=recovery`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Continue password reset");
  await expect(page.getByRole("button", { name: "Continue" })).toBeVisible();
  await expect(page.locator('input[name="type"]')).toHaveValue("recovery");
  expect(new URL(page.url()).search).toBe("");

  for (const path of [
    "/auth/confirm",
    "/auth/confirm?token_hash=a%20b&type=email",
    `/auth/confirm?token_hash=${TOKEN}&type=signup`,
    `/auth/confirm?token_hash=${TOKEN}&type=recovery&next=https://evil.invalid`,
  ]) {
    const response = await page.goto(`${baseURL}${path}`.replace(baseURL!, ""), { waitUntil: "domcontentloaded" });
    if (path.includes("next=")) {
      expect(response?.status()).toBe(200);
      continue;
    }
    await expect(page).toHaveURL(/\/auth\/error\?reason=link-invalid$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("This link is not valid");
  }
});

test("confirmation POST rejects missing Origin and mismatched CSRF, and invalid tokens fail safely", async ({
  context,
  baseURL,
}) => {
  const page = await context.newPage();
  await page.goto(`/auth/confirm?token_hash=${TOKEN}&type=email`);
  const csrf = await page.locator('input[name="csrf"]').inputValue();
  const cookies = await context.cookies();
  expect(cookies.filter((cookie) => cookie.name.startsWith("sb-"))).toEqual([]);

  const noOrigin = await context.request.post("/auth/confirm", {
    form: { token_hash: TOKEN, type: "email", csrf },
    maxRedirects: 0,
  });
  expect(noOrigin.status()).toBe(403);
  expect(noOrigin.headers()["cache-control"]).toContain("no-store");

  const crossOrigin = await context.request.post("/auth/confirm", {
    headers: { origin: "https://evil.invalid" },
    form: { token_hash: TOKEN, type: "email", csrf },
    maxRedirects: 0,
  });
  expect(crossOrigin.status()).toBe(403);

  const wrongCsrf = await context.request.post("/auth/confirm", {
    headers: { origin: baseURL! },
    form: { token_hash: TOKEN, type: "email", csrf: "b".repeat(64) },
    maxRedirects: 0,
  });
  expect(wrongCsrf.status()).toBe(403);

  // The CSRF cookie is bound to type=email, so swapping to recovery fails before the provider.
  const swappedType = await context.request.post("/auth/confirm", {
    headers: { origin: baseURL! },
    form: { token_hash: TOKEN, type: "recovery", csrf },
    maxRedirects: 0,
  });
  expect(swappedType.status()).toBe(403);

  // Same-origin POST with valid CSRF and a malformed token fails before any provider call.
  const invalidToken = await context.request.post("/auth/confirm", {
    headers: { origin: baseURL! },
    form: { token_hash: "a b", type: "email", csrf },
    maxRedirects: 0,
  });
  expect(invalidToken.status()).toBe(303);
  expect(invalidToken.headers()["location"]).toBe("/auth/error?reason=link-invalid");
  const after = await context.cookies();
  expect(after.filter((cookie) => cookie.name.startsWith("sb-"))).toEqual([]);
  expect(after.filter((cookie) => cookie.name === "il-confirm-csrf")).toEqual([]);
  await page.close();
});

test("native browser form posts pass Origin validation for signup and recovery without leaking the token", async ({
  page,
  context,
  baseURL,
}) => {
  for (const type of ["email", "recovery"] as const) {
    const posts: Array<{ headers: Record<string, string>; url: string }> = [];
    const onRequest = (request: import("@playwright/test").Request) => {
      if (request.method() === "POST" && request.url().includes(CONFIRM_PATH)) {
        posts.push({ headers: request.headers(), url: request.url() });
      }
    };
    page.on("request", onRequest);
    await page.goto(`/auth/confirm?token_hash=${TOKEN}&type=${type}`);
    expect(new URL(page.url()).search).toBe("");
    await expect(page.locator('input[name="type"]')).toHaveValue(type);
    const button = type === "email" ? "Confirm email" : "Continue";
    const [response] = await Promise.all([
      page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(CONFIRM_PATH)),
      page.getByRole("button", { name: button }).click(),
    ]);
    expect(posts).toHaveLength(1);
    const headers = posts[0].headers;
    // Chromium sends the real Origin only when the page does not use no-referrer.
    expect(headers["origin"]).toBe(baseURL);
    expect(headers["referer"] ?? "").not.toContain(TOKEN);
    expect(headers["referer"] ?? "").not.toContain(CONFIRM_PATH);
    if (headers["referer"]) {
      const referer = new URL(headers["referer"]);
      expect(referer.origin).toBe(baseURL);
      expect(referer.pathname).toBe("/");
      expect(referer.search).toBe("");
    }
    expect(posts[0].url).toBe(`${baseURL}${CONFIRM_PATH}`);
    // The browser POST passed Origin and CSRF checks; the test provider is unreachable.
    expect(response.status()).toBe(303);
    expect(response.headers()["location"]).toMatch(
      /^\/auth\/error\?reason=(callback-failed|link-invalid|link-expired)$/,
    );
    await expect(page).toHaveURL(/\/auth\/error\?reason=(callback-failed|link-invalid|link-expired)$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const text = await page.locator("body").innerText();
    expect(text).not.toContain(TOKEN);
    expect(text).not.toContain("FORBIDDEN");
    expect(text).not.toContain("correlationId");
    await expect
      .poll(async () => (await context.cookies()).filter((cookie) => cookie.name === "il-confirm-csrf").length)
      .toBe(0);
    const cookies = await context.cookies();
    expect(cookies.filter((cookie) => cookie.name === "il-recovery")).toEqual([]);
    expect(cookies.filter((cookie) => cookie.name.startsWith("sb-"))).toEqual([]);
    page.off("request", onRequest);
  }
});

test("browser-generated cross-origin and null Origin form posts get a safe HTML rejection page", async ({ page }) => {
  const hostileToken = "synthetic-token-hash-from-hostile-page";
  const action = "http://127.0.0.1:3000/auth/confirm";
  const html = hostileFormPage(action, hostileToken);
  const { server, origin } = await startHostileServer({
    "/cross-origin": { html, headers: { "referrer-policy": "origin" } },
    "/null-origin": { html, headers: { "referrer-policy": "no-referrer" } },
  });
  try {
    for (const path of ["/cross-origin", "/null-origin"] as const) {
      await page.goto(`${origin}${path}`);
      const [response] = await Promise.all([
        page.waitForResponse((r) => r.request().method() === "POST" && r.url() === action),
        page.getByRole("button", { name: "Send" }).click(),
      ]);
      expect(response.status()).toBe(403);
      const requestHeaders = response.request().headers();
      expect(requestHeaders["origin"]).toBe(path === "/cross-origin" ? origin : "null");
      expect(response.headers()["content-type"]).toContain("text/html");
      expect(response.headers()["referrer-policy"]).toBe("origin");
      expect(response.headers()["cache-control"]).toContain("no-store");
      const csp = response.headers()["content-security-policy"] ?? "";
      expect(csp).toContain("default-src 'none'");
      expect(csp).not.toContain("unsafe-inline");
      await expect(page).toHaveURL(action);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Confirmation could not continue");
      const text = await page.locator("body").innerText();
      expect(text).toContain("This confirmation request was blocked.");
      expect(text).not.toContain("FORBIDDEN");
      expect(text).not.toContain('"error"');
      expect(text).not.toContain("correlationId");
      expect(text).not.toContain(hostileToken);
    }
  } finally {
    await stopHostileServer(server);
  }
});

test("browser-generated bad CSRF, type swap and stale-tab replay fail closed with HTML", async ({
  page,
  context,
  baseURL,
}) => {
  await page.goto(`/auth/confirm?token_hash=${TOKEN}&type=email`);
  await page.locator('input[name="csrf"]').evaluate((element) => {
    (element as HTMLInputElement).value = "b".repeat(64);
  });
  const [tampered] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(CONFIRM_PATH)),
    page.getByRole("button", { name: "Confirm email" }).click(),
  ]);
  expect(tampered.status()).toBe(403);
  expect(tampered.request().headers()["origin"]).toBe(baseURL);
  expect(tampered.headers()["content-type"]).toContain("text/html");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Confirmation could not continue");
  const tamperedText = await page.locator("body").innerText();
  expect(tamperedText).not.toContain("FORBIDDEN");
  expect(tamperedText).not.toContain('"error"');
  expect(tamperedText).not.toContain(TOKEN);

  await page.goto(`/auth/confirm?token_hash=${TOKEN}&type=email`);
  await page.locator('input[name="type"]').evaluate((element) => {
    (element as HTMLInputElement).value = "recovery";
  });
  const [swapped] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(CONFIRM_PATH)),
    page.getByRole("button", { name: "Confirm email" }).click(),
  ]);
  expect(swapped.status()).toBe(403);
  expect(swapped.request().headers()["origin"]).toBe(baseURL);
  expect(swapped.headers()["content-type"]).toContain("text/html");
  expect((await context.cookies()).filter((cookie) => cookie.name === "il-recovery")).toEqual([]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Confirmation could not continue");

  const tabA = await context.newPage();
  const tabB = await context.newPage();
  await tabA.goto(`/auth/confirm?token_hash=${TOKEN}&type=email`);
  await tabB.goto(`/auth/confirm?token_hash=${TOKEN}&type=email`);
  const [first] = await Promise.all([
    tabA.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(CONFIRM_PATH)),
    tabA.getByRole("button", { name: "Confirm email" }).click(),
  ]);
  expect(first.status()).toBe(303);
  await expect(tabA).toHaveURL(/\/auth\/error\?reason=/);
  await expect
    .poll(async () => (await context.cookies()).filter((cookie) => cookie.name === "il-confirm-csrf").length)
    .toBe(0);
  const [replay] = await Promise.all([
    tabB.waitForResponse((r) => r.request().method() === "POST" && r.url().includes(CONFIRM_PATH)),
    tabB.getByRole("button", { name: "Confirm email" }).click(),
  ]);
  expect(replay.status()).toBe(403);
  expect(replay.request().headers()["origin"]).toBe(baseURL);
  expect(replay.headers()["content-type"]).toContain("text/html");
  await expect(tabB.getByRole("heading", { level: 1 })).toHaveText("Confirmation could not continue");
  await tabA.close();
  await tabB.close();
});

test("same-origin browser sign-out clears the recovery marker cookie", async ({ page, context, baseURL }) => {
  const recoverySessionId = "8a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
  await context.addCookies([
    {
      name: "il-recovery",
      value: recoverySessionId,
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/sign-in");
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.url().endsWith("/auth/signout")),
    page.evaluate(() => fetch("/auth/signout", { method: "POST", credentials: "same-origin" })),
  ]);
  expect(response.status()).toBe(303);
  await expect
    .poll(async () => (await context.cookies()).filter((cookie) => cookie.name === "il-recovery").length)
    .toBe(0);
});

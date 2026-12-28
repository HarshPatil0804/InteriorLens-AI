import { test, expect, type Page } from "@playwright/test";

const PROVIDER = "https://project-ref.supabase.co";
const sizes = [
  ["mobile-360", 360, 800],
  ["mobile-390", 390, 844],
  ["tablet", 768, 1024],
  ["laptop", 1024, 768],
  ["desktop", 1440, 900],
] as const;

type Audit = {
  overflow: boolean;
  panel: { left: number; right: number; width: number } | null;
  text: Array<{ sample: string; font: number; contrast: number; visible: boolean }>;
  targets: Array<{ label: string; height: number }>;
};

async function auditLayout(page: Page): Promise<Audit> {
  return page.evaluate(() => {
    function color(value: string): [number, number, number] {
      const match = value.match(/rgba?\(([^)]+)\)/);
      const parts = match ? match[1].split(",").map((part) => Number(part.trim())) : [0, 0, 0];
      return [parts[0], parts[1], parts[2]];
    }
    function luminance(rgb: [number, number, number]) {
      const [r, g, b] = rgb.map((component) => {
        const value = component / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    }
    function background(element: Element): string {
      let current: Element | null = element;
      while (current) {
        const value = getComputedStyle(current).backgroundColor;
        const rgb = color(value);
        const alpha = value.includes("rgba") ? Number(value.split(",")[3]) : 1;
        if (alpha > 0 && !(rgb[0] === 0 && rgb[1] === 0 && rgb[2] === 0 && alpha === 0)) return value;
        current = current.parentElement;
      }
      return "rgb(255, 255, 255)";
    }
    const text = [
      ...document.querySelectorAll(
        "header .name, header .stage, header .connection, .auth-panel h1, .auth-intro, .auth-panel label, .field-hint, .button, .auth-link, .auth-notice h2, .auth-notice p, .auth-message, .identity-list dt, .identity-list dd",
      ),
    ].map((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const bg = luminance(color(background(element)));
      const fg = luminance(color(style.color));
      return {
        sample: (element.textContent ?? "").trim().slice(0, 28),
        font: parseFloat(style.fontSize),
        contrast: (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05),
        visible: rect.width > 0 && rect.height > 0 && rect.left >= -1 && rect.right <= innerWidth + 1,
      };
    });
    const panelElement = document.querySelector(".auth-panel");
    const panelRect = panelElement?.getBoundingClientRect();
    const targets = [...document.querySelectorAll("main button, main .auth-link, main .link-button, main a.auth-link")].map(
      (element) => ({
        label: (element.textContent ?? "").trim().slice(0, 24),
        height: element.getBoundingClientRect().height,
      }),
    );
    return {
      overflow: document.documentElement.scrollWidth > innerWidth,
      panel: panelRect
        ? { left: panelRect.left, right: panelRect.right, width: panelRect.width }
        : null,
      text,
      targets,
    };
  });
}

async function checkPage(page: Page, name: string, info: { outputPath: (name: string) => string }) {
  const audit = await auditLayout(page);
  expect(audit.overflow, `${name} horizontal overflow`).toBe(false);
  expect(audit.panel, `${name} panel`).not.toBeNull();
  const panel = audit.panel!;
  expect(panel.left).toBeGreaterThanOrEqual(0);
  expect(panel.right).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  for (const item of audit.text) {
    expect(item.visible, `${name} text visible: ${item.sample}`).toBe(true);
    expect(item.font, `${name} font size: ${item.sample}`).toBeGreaterThanOrEqual(14);
    expect(item.contrast, `${name} contrast: ${item.sample}`).toBeGreaterThanOrEqual(4.5);
  }
  for (const target of audit.targets) {
    expect(target.height, `${name} target height: ${target.label}`).toBeGreaterThanOrEqual(44);
  }
  await page.screenshot({ path: info.outputPath(`${name}.png`), fullPage: true });
}

for (const [name, width, height] of sizes) {
  test(`unauthenticated workspace redirects to sign-in at ${name}`, async ({ page, baseURL }, info) => {
    await page.setViewportSize({ width, height });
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
    const response = await page.goto("/workspace");
    expect(response?.status()).toBe(200);
    await expect(page).toHaveURL(/\/sign-in\?next=%2Fworkspace&reason=signin-required$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign in to your workspace");
    await expect(page.getByLabel("Email")).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Continue with Google" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeEnabled();
    const headers = response!.headers();
    expect(headers["cache-control"]).toContain("no-store");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["referrer-policy"]).toBe("same-origin");
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["access-control-allow-origin"]).toBeUndefined();
    expect(external).toEqual([]);
    await checkPage(page, `sign-in-${name}`, info);
    expect(errors).toEqual([]);
  });
}

test("sign-in form validation, password visibility and mocked invalid credentials", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const errors: string[] = [];
  const providerRequests: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    // The mocked provider intentionally returns HTTP 400; Chromium logs that
    // as a resource error. All other console errors still fail the test.
    if (message.type() === "error" && !message.text().includes("status of 400")) {
      errors.push(message.text());
    }
  });
  await page.route(`${PROVIDER}/**`, async (route) => {
    providerRequests.push(route.request().url());
    await route.fulfill({
      status: 400,
      contentType: "application/json",
      headers: { "access-control-allow-origin": "*" },
      body: JSON.stringify({
        error: "invalid_grant",
        error_code: "invalid_credentials",
        error_description: "Invalid login credentials",
        msg: "Invalid login credentials",
      }),
    });
  });
  await page.goto("/sign-in");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator('main [role="alert"]')).toHaveText("Enter a valid email address.");
  expect(providerRequests).toEqual([]);

  await page.getByLabel("Email").fill("owner@example.test");
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
  await expect(page.getByRole("button", { name: "Hide password" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Hide password" }).click();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.locator('main [role="alert"]')).toHaveText("Email or password is incorrect.");
  await expect(page.locator("body")).not.toContainText("Invalid login credentials");
  expect(providerRequests.length).toBeGreaterThan(0);
  for (const request of providerRequests) {
    expect(new URL(request).origin).toBe(PROVIDER);
    expect(new URL(request).pathname.startsWith("/auth/v1/token")).toBe(true);
  }
  const cookies = await context.cookies();
  expect(cookies.filter((cookie) => cookie.name.includes("-auth-token"))).toEqual([]);
  const storage = await page.evaluate(() => ({
    local: window.localStorage.length,
    session: window.sessionStorage.length,
    cookie: document.cookie,
    text: document.body.innerText,
  }));
  expect(storage.local).toBe(0);
  expect(storage.session).toBe(0);
  expect(storage.cookie).not.toContain("access_token");
  expect(storage.cookie).not.toContain("refresh_token");
  expect(storage.text).not.toContain("wrong-password");
  expect(errors).toEqual([]);
});

test("keyboard navigation and visible focus on the sign-in form", async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await page.goto("/sign-in");
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("Tab");
  const email = page.getByLabel("Email");
  await expect(email).toBeFocused();
  await expect(email).toHaveCSS("outline-style", "solid");
  await expect(email).toHaveCSS("outline-width", "3px");
  await page.keyboard.type("owner@example.test");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  await page.keyboard.type("password-value");
  await page.keyboard.press("Tab");
  const toggle = page.getByRole("button", { name: "Show password" });
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS("outline-style", "solid");
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("type", "text");
  await page.keyboard.press("Tab");
  const submit = page.getByRole("button", { name: "Sign in" });
  await expect(submit).toBeFocused();
  await expect(submit).toHaveCSS("outline-style", "solid");
});

test("authentication pages stay usable at 360, 390, 768, 1024 and 1440 widths", async ({ page }, info) => {
  const pages = [
    ["sign-up", "/sign-up", "Create your account"],
    ["forgot-password", "/forgot-password", "Reset your password"],
    ["check-email", "/check-email", "Check your email"],
    ["auth-error", "/auth/error?reason=link-expired", "This link has expired"],
  ] as const;
  for (const [name, width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const [label, path, heading] of pages) {
      const response = await page.goto(path);
      expect(response?.status()).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
      await checkPage(page, `${label}-${name}`, info);
    }
    expect(errors).toEqual([]);
  }
});

test("callback rejects unsafe inputs and invalid session cookie shows expired state", async ({ page, context, baseURL }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.goto("/auth/callback?next=https://evil.invalid/steal");
  await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:3000\/auth\/error\?reason=link-invalid$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This link is not valid");
  await expect(page.locator("body")).not.toContainText("evil.invalid");

  await page.goto("/auth/callback?error_code=otp_expired&error_description=provider-private-detail");
  await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:3000\/auth\/error\?reason=link-expired$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("This link has expired");
  await expect(page.locator("body")).not.toContainText("provider-private-detail");
  await expect(page.getByRole("link", { name: "Request a new link" })).toHaveAttribute("href", "/forgot-password");

  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reset link problem");
  await expect(page.locator('main [role="alert"]')).toContainText("This reset link is invalid or has expired");

  // A recovery marker without a valid session cannot open the reset form.
  await context.addCookies([
    {
      name: "il-recovery",
      value: "8a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
      url: baseURL!,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/reset-password");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Reset link problem");
  await expect(page.locator('main [role="alert"]')).toContainText("This reset link is invalid or has expired");

  await context.addCookies([
    {
      name: "sb-project-ref-auth-token",
      value: "invalid-session-value",
      url: baseURL!,
      httpOnly: false,
      sameSite: "Lax",
    },
  ]);
  await page.goto("/workspace");
  await expect(page).toHaveURL(/^http:\/\/127\.0\.0\.1:3000\/sign-in\?next=%2Fworkspace&reason=session-expired$/);
  await expect(page.locator('main [role="alert"]')).toContainText("Your session has expired");
  await expect(page.getByLabel("Email")).toBeVisible();

  const noOrigin = await context.request.post("/auth/signout", { maxRedirects: 0 });
  expect(noOrigin.status()).toBe(403);
  expect(noOrigin.headers()["cache-control"]).toContain("no-store");
  const crossOrigin = await context.request.post("/auth/signout", {
    headers: { origin: "https://evil.invalid" },
    maxRedirects: 0,
  });
  expect(crossOrigin.status()).toBe(403);
  const sameOrigin = await context.request.fetch("/auth/signout", {
    method: "POST",
    headers: { origin: baseURL! },
    maxRedirects: 0,
  });
  expect(sameOrigin.status()).toBe(303);
  expect(sameOrigin.headers()["location"]).toBe("/sign-in?reason=signed-out");
  expect(sameOrigin.headers()["location"]).not.toContain("localhost");
  expect(sameOrigin.headers()["cache-control"]).toContain("no-store");
  const afterSignout = await context.cookies();
  expect(afterSignout.filter((cookie) => cookie.name === "il-recovery")).toEqual([]);
  expect(afterSignout.filter((cookie) => cookie.name === "il-confirm-csrf")).toEqual([]);
  expect(afterSignout.filter((cookie) => cookie.name.startsWith("sb-"))).toEqual([]);
});

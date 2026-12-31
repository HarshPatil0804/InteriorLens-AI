import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { generateKeyPairSync, randomUUID, sign as cryptoSign } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import net from "node:net";
import path from "node:path";
import { test, expect, type Browser, type Page, type Response as PlaywrightResponse } from "@playwright/test";

const ROOT = path.resolve(process.cwd(), "..");
const FRONTEND = process.cwd();
const BACKEND = "http://127.0.0.1:8000";
const SUB_A = "11111111-1111-4111-8111-111111111111";
const SUB_B = "22222222-2222-4222-8222-222222222222";
const EMAIL_A = "owner-a@example.test";
const EMAIL_B = "owner-b@example.test";
const PASSWORD_A = "synthetic-password-a";
const PASSWORD_B = "synthetic-password-b";
const PUBLISHABLE_KEY = "sb_publishable_e2e_room_key_1234567890";

type Account = { id: string; email: string; password: string };

type FakeProvider = {
  server: Server;
  origin: string;
  close: () => Promise<void>;
};

function pythonExecutable(): string {
  return process.platform === "win32"
    ? path.join(ROOT, ".venv", "Scripts", "python.exe")
    : path.join(ROOT, ".venv", "bin", "python");
}

function stopChild(child: ChildProcess | null): void {
  if (!child || child.exitCode !== null || !child.pid) return;
  if (process.platform === "win32") {
    const taskkill = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe");
    spawnSync(taskkill, ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (!address || typeof address === "string") {
        server.close();
        reject(new Error("Could not allocate a loopback port."));
        return;
      }
      const port = address.port;
      server.close(() => resolve(port));
    });
  });
}

async function healthy(url: string): Promise<boolean> {
  try {
    const response = await fetch(url, { cache: "no-store" });
    return response.status === 200;
  } catch {
    return false;
  }
}

async function waitForUrl(url: string, child: ChildProcess | null, label: string, timeoutMs = 120_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) throw new Error(`${label} exited before it became ready.`);
    if (await healthy(url)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`${label} did not become ready.`);
}

async function readRequestText(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

function b64url(value: string | Buffer): string {
  return Buffer.from(value).toString("base64url");
}

async function startFakeSupabase(browserOrigin: () => string): Promise<FakeProvider> {
  const accounts: Account[] = [
    { id: SUB_A, email: EMAIL_A, password: PASSWORD_A },
    { id: SUB_B, email: EMAIL_B, password: PASSWORD_B },
  ];
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const publicJwk = { ...publicKey.export({ format: "jwk" }), kid: "e2e-room-key", alg: "RS256", use: "sig" };
  const accessTokens = new Map<string, Account>();
  const refreshTokens = new Map<string, Account>();
  let origin = "";

  function issue(account: Account) {
    const now = Math.floor(Date.now() / 1000);
    const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT", kid: "e2e-room-key" }));
    const payload = b64url(JSON.stringify({
      iss: `${origin}/auth/v1`,
      aud: "authenticated",
      sub: account.id,
      email: account.email,
      role: "authenticated",
      aal: "aal1",
      is_anonymous: false,
      session_id: randomUUID(),
      iat: now,
      exp: now + 3600,
      app_metadata: { provider: "email", providers: ["email"] },
      user_metadata: {},
    }));
    const signature = cryptoSign("RSA-SHA256", Buffer.from(`${header}.${payload}`), privateKey).toString("base64url");
    const accessToken = `${header}.${payload}.${signature}`;
    const refreshToken = `refresh-${randomUUID()}`;
    accessTokens.set(accessToken, account);
    refreshTokens.set(refreshToken, account);
    return {
      access_token: accessToken,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: now + 3600,
      refresh_token: refreshToken,
      user: {
        id: account.id,
        aud: "authenticated",
        role: "authenticated",
        email: account.email,
        email_confirmed_at: new Date(now * 1000).toISOString(),
        phone: "",
        confirmed_at: new Date(now * 1000).toISOString(),
        last_sign_in_at: new Date(now * 1000).toISOString(),
        app_metadata: { provider: "email", providers: ["email"] },
        user_metadata: {},
        identities: [],
        created_at: new Date(now * 1000).toISOString(),
        updated_at: new Date(now * 1000).toISOString(),
        is_anonymous: false,
      },
    };
  }

  function send(response: ServerResponse, status: number, body?: unknown): void {
    const headers: Record<string, string> = {
      "Access-Control-Allow-Origin": browserOrigin(),
      "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info, x-supabase-api-version",
      "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
      "Vary": "Origin",
    };
    if (body === undefined) {
      response.writeHead(status, headers);
      response.end();
      return;
    }
    response.writeHead(status, { ...headers, "Content-Type": "application/json" });
    response.end(JSON.stringify(body));
  }

  const server = createServer(async (request, response) => {
    try {
      if (request.method === "OPTIONS") {
        send(response, 204);
        return;
      }
      const url = new URL(request.url ?? "/", "http://127.0.0.1");
      const pathname = url.pathname;
      if (request.method === "GET" && pathname === "/auth/v1/.well-known/jwks.json") {
        send(response, 200, { keys: [publicJwk] });
        return;
      }
      if (request.method === "POST" && pathname === "/auth/v1/token") {
        const raw = await readRequestText(request);
        let body: Record<string, unknown> = {};
        try {
          body = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          body = Object.fromEntries(new URLSearchParams(raw));
        }
        if (url.searchParams.get("grant_type") === "refresh_token" || body.grant_type === "refresh_token") {
          const account = refreshTokens.get(String(body.refresh_token ?? ""));
          if (!account) {
            send(response, 400, { error: "invalid_grant", error_description: "Invalid Refresh Token", msg: "Invalid Refresh Token" });
            return;
          }
          send(response, 200, issue(account));
          return;
        }
        const email = String(body.email ?? "").toLowerCase();
        const password = String(body.password ?? "");
        const account = accounts.find((item) => item.email === email && item.password === password);
        if (!account) {
          send(response, 400, {
            error: "invalid_grant",
            error_code: "invalid_credentials",
            error_description: "Invalid login credentials",
            msg: "Invalid login credentials",
          });
          return;
        }
        send(response, 200, issue(account));
        return;
      }
      if (request.method === "GET" && pathname === "/auth/v1/user") {
        const token = (request.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
        const account = accessTokens.get(token);
        if (!account) {
          send(response, 401, { error: "invalid_token", msg: "Invalid token" });
          return;
        }
        const session = issue(account);
        send(response, 200, session.user);
        return;
      }
      if (request.method === "POST" && pathname === "/auth/v1/logout") {
        send(response, 204);
        return;
      }
      send(response, 404, { error: "not_found", msg: "Not found" });
    } catch {
      send(response, 500, { error: "server_error", msg: "Provider test error" });
    }
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Fake provider has no address.");
  origin = `http://127.0.0.1:${address.port}`;
  return {
    server,
    origin,
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

async function signIn(page: Page, origin: string, email: string, password: string) {
  await page.goto(`${origin}/sign-in`);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/workspace$/);
  await expect(page.getByRole("heading", { level: 1, name: "Your workspace" })).toBeVisible();
}

async function uploadRoom(page: Page, samplesDir: string, name: string, file: string) {
  await page.getByLabel("Room name").fill(name);
  await page.getByLabel("Photograph").setInputFiles(path.join(samplesDir, file));
  await page.getByRole("button", { name: "Add room" }).click();
}

async function waitForPreviewsLoaded(page: Page, expected: number) {
  await expect(page.locator(".room-card img, .room-detail img")).toHaveCount(expected);
  await page.waitForFunction(() => {
    const images = [...document.querySelectorAll(".room-card img, .room-detail img")] as HTMLImageElement[];
    return images.length > 0 && images.every((image) => image.complete && image.naturalWidth > 0);
  });
}

test("room upload, rejection, preview, responsive layouts and account switching", async ({ browser }, info) => {
  test.setTimeout(300_000);
  expect(await healthy(`${BACKEND}/health`), "port 8000 must be free before this test").toBe(false);
  const nextPort = await freePort();
  const nextOrigin = `http://127.0.0.1:${nextPort}`;
  const provider = await startFakeSupabase(() => nextOrigin);
  mkdirSync(path.join(ROOT, "tmp"), { recursive: true });
  const workspace = mkdtempSync(path.join(ROOT, "tmp", "phase03d-browser-"));
  const databasePath = path.join(workspace, "browser.db");
  const storagePath = path.join(workspace, "storage");
  const samplesDir = path.join(workspace, "samples");
  const screenshotsDir = path.join(ROOT, "docs", "screenshots", "phase-03d");
  mkdirSync(screenshotsDir, { recursive: true });

  const python = pythonExecutable();
  const backendEnv = {
    ...process.env,
    INTERIORLENS_AUTH_PROVIDER: "supabase",
    SUPABASE_URL: provider.origin,
    SUPABASE_JWT_ISSUER: `${provider.origin}/auth/v1`,
    SUPABASE_JWT_AUDIENCE: "authenticated",
    INTERIORLENS_DATABASE_PATH: databasePath,
    INTERIORLENS_STORAGE_ROOT: storagePath,
    PYTHONUNBUFFERED: "1",
  };

  let backend: ChildProcess | null = null;
  let nextServer: ChildProcess | null = null;
  const pageErrors: string[] = [];
  const previewResponses: PlaywrightResponse[] = [];
  let secondContext: Awaited<ReturnType<Browser["newContext"]>> | null = null;

  try {
    const samples = spawnSync(python, ["scripts/create_room_upload_samples.py", samplesDir], {
      cwd: ROOT, env: backendEnv, encoding: "utf8", timeout: 60_000,
    });
    expect(samples.status, samples.stderr).toBe(0);

    const migration = spawnSync(python, ["-m", "alembic", "-c", "backend/alembic.ini", "upgrade", "head"], {
      cwd: ROOT, env: backendEnv, encoding: "utf8", timeout: 60_000,
    });
    expect(migration.status, migration.stderr).toBe(0);

    backend = spawn(
      python,
      ["-m", "uvicorn", "backend.app.main:app", "--host", "127.0.0.1", "--port", "8000", "--no-access-log", "--no-proxy-headers"],
      { cwd: ROOT, env: backendEnv, stdio: "ignore", windowsHide: true },
    );
    await waitForUrl(`${BACKEND}/health`, backend, "Backend", 30_000);

    const nextBin = path.join(FRONTEND, "node_modules", "next", "dist", "bin", "next");
    nextServer = spawn(
      process.execPath,
      [nextBin, "dev", "--hostname", "127.0.0.1", "--port", String(nextPort)],
      {
        cwd: FRONTEND,
        env: {
          ...process.env,
          NEXT_TELEMETRY_DISABLED: "1",
          NEXT_PUBLIC_SUPABASE_URL: provider.origin,
          NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY,
          INTERIORLENS_NEXT_DIST_DIR: ".next-room-e2e",
          PORT: String(nextPort),
        },
        stdio: "ignore",
        windowsHide: true,
      },
    );
    await waitForUrl(`${nextOrigin}/sign-in`, nextServer, "Next dev server", 120_000);

    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") pageErrors.push(message.text());
    });
    page.on("response", (response) => {
      if (response.url().includes("/preview") && response.request().method() === "GET") previewResponses.push(response);
    });

    // Account A signs in through the real form and fake local provider.
    await signIn(page, nextOrigin, EMAIL_A, PASSWORD_A);
    await expect(page.getByText("No projects yet")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("header.payload.signature");

    // Create a project in the real UI.
    await page.getByRole("button", { name: "New project" }).click();
    await page.getByLabel("Project name").fill("Synthetic room studio");
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page.getByText("Project created.")).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "Synthetic room studio" })).toBeVisible();
    await expect(page.getByText("No rooms yet.")).toBeVisible();

    // The upload route is only delayed so the busy/progress state is observable.
    let delayed = false;
    await page.route(/\/api\/projects\/[^/]+\/rooms$/, async (route) => {
      if (route.request().method() === "POST" && !delayed) {
        delayed = true;
        await new Promise((resolve) => setTimeout(resolve, 600));
      }
      await route.continue();
    });

    await page.getByLabel("Room name").fill("Reading corner");
    await page.getByLabel("Photograph").setInputFiles(path.join(samplesDir, "room-jpeg.jpg"));
    await page.getByRole("button", { name: "Add room" }).click();
    await expect(page.getByRole("button", { name: "Uploading photograph…" })).toBeVisible();
    await expect(page.getByText("Uploading and processing photograph.")).toBeVisible();
    await expect(page.getByText("Room added from photograph.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 4, name: "Reading corner" }).first()).toBeVisible();
    await waitForPreviewsLoaded(page, 2);

    const firstPreview = page.locator(".room-detail img");
    const firstSrc = await firstPreview.getAttribute("src");
    expect(firstSrc).toMatch(/^\/api\/projects\/[0-9a-f-]+\/rooms\/[0-9a-f-]+\/preview$/);
    expect(firstSrc).not.toContain("_next/image");
    const firstPreviewUrl = new URL(firstSrc!, nextOrigin);
    const projectId = firstSrc!.split("/")[3];
    const roomId = firstSrc!.split("/")[5];
    const direct = await context.request.get(`${nextOrigin}${firstPreviewUrl.pathname}`);
    expect(direct.status()).toBe(200);
    expect(direct.headers()["content-type"]).toBe("image/jpeg");
    expect(direct.headers()["cache-control"]).toBe("private, no-store");
    expect(direct.headers()["pragma"]).toBe("no-cache");
    expect(direct.headers()["expires"]).toBe("0");
    expect(direct.headers()["vary"]).toContain("Cookie");
    expect(direct.headers()["x-content-type-options"]).toBe("nosniff");
    expect(direct.headers()["access-control-allow-origin"]).toBeUndefined();
    const directBody = await direct.body();
    expect(directBody.length).toBeGreaterThan(1000);
    expect(directBody.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect(directBody.subarray(-2)).toEqual(Buffer.from([0xff, 0xd9]));
    // Next App Router strips Content-Length from route-handler responses and
    // uses chunked framing. The backend sends the exact length and the BFF validates it.
    if (direct.headers()["content-length"] !== undefined) {
      expect(direct.headers()["content-length"]).toBe(String(directBody.length));
    } else {
      expect(direct.headers()["transfer-encoding"]).toBe("chunked");
    }
    const previewResponse = previewResponses.find((response) => response.url().endsWith(firstPreviewUrl.pathname));
    expect(previewResponse?.status()).toBe(200);
    expect(previewResponse?.headers()["cache-control"]).toBe("private, no-store");
    await expect(page.locator(".room-card img").first()).toHaveAttribute("src", firstSrc!);
    await expect(page.locator(".room-card img").first()).toHaveJSProperty("naturalWidth", 1600);

    // A real rejection path: animated/multi-frame input is refused and adds no room.
    await uploadRoom(page, samplesDir, "Animated sample", "room-animated.webp");
    await expect(page.locator('p[role="alert"]')).toContainText("Animated and multi-frame images are not supported.");
    await expect(page.getByRole("button", { name: "Add room" })).toBeEnabled();
    await expect(page.locator(".room-card")).toHaveCount(1);
    await expect(page.getByText("Animated sample")).toHaveCount(0);

    // A second uploaded photograph creates another card and the selected detail preview switches.
    await uploadRoom(page, samplesDir, "Kitchen light", "room-png.png");
    await expect(page.getByText("Room added from photograph.")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".room-card")).toHaveCount(2);
    await waitForPreviewsLoaded(page, 3);
    await page.getByRole("button", { name: "View room Reading corner" }).click();
    await expect(page.locator(".room-detail img")).toHaveAttribute("src", firstSrc!);
    await waitForPreviewsLoaded(page, 3);
    await page.getByRole("button", { name: "View room Kitchen light" }).click();
    await expect(page.locator(".room-detail img")).toHaveAttribute("src", /\/preview$/);
    await waitForPreviewsLoaded(page, 3);

    // Desktop, tablet and mobile layouts with real preview images.
    for (const [name, width, height] of [["desktop", 1440, 1000], ["tablet", 768, 1024], ["mobile", 390, 844]] as const) {
      await page.setViewportSize({ width, height });
      await page.locator(".room-detail").scrollIntoViewIfNeeded();
      await waitForPreviewsLoaded(page, 3);
      const layout = await page.evaluate(() => {
        const cards = [...document.querySelectorAll(".room-card")];
        const detail = document.querySelector(".room-detail") as HTMLElement | null;
        const images = [...document.querySelectorAll(".room-card img, .room-detail img")] as HTMLImageElement[];
        const detailRect = detail?.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          cardsVisible: cards.every((card) => {
            const rect = card.getBoundingClientRect();
            return rect.left >= -1 && rect.right <= innerWidth + 1 && rect.width > 0;
          }),
          detailVisible: Boolean(detailRect && detailRect.left >= -1 && detailRect.right <= innerWidth + 1 && detailRect.width > 0),
          previewsLoaded: images.length === 3 && images.every((image) => image.complete && image.naturalWidth > 0),
          columns: getComputedStyle(document.querySelector(".room-list")!).gridTemplateColumns.split(" ").length,
          detailSrc: (detail?.querySelector("img") as HTMLImageElement | null)?.getAttribute("src") ?? "",
        };
      });
      expect(layout.overflow, `${name} horizontal overflow`).toBe(false);
      expect(layout.cardsVisible, `${name} room cards inside viewport`).toBe(true);
      expect(layout.detailVisible, `${name} room detail inside viewport`).toBe(true);
      expect(layout.previewsLoaded, `${name} previews loaded`).toBe(true);
      expect(layout.detailSrc, `${name} detail preview`).toMatch(/^\/api\/projects\/[^/]+\/rooms\/[^/]+\/preview$/);
      if (name === "mobile") expect(layout.columns, "mobile room list is single column").toBe(1);
      await page.screenshot({
        path: path.join(screenshotsDir, `room-photographs-${name}.png`),
        fullPage: true,
      });
    }
    await page.setViewportSize({ width: 1440, height: 1000 });

    // Account B in a separate browser context cannot see or fetch Account A's room.
    secondContext = await browser.newContext({ viewport: { width: 1024, height: 768 } });
    const pageB = await secondContext.newPage();
    pageB.on("pageerror", (error) => pageErrors.push(error.message));
    await signIn(pageB, nextOrigin, EMAIL_B, PASSWORD_B);
    await expect(pageB.getByText("No projects yet")).toBeVisible();
    await expect(pageB.locator("body")).not.toContainText("Synthetic room studio");
    const denied = await secondContext.request.get(`${nextOrigin}/api/projects/${projectId}/rooms/${roomId}/preview`);
    expect(denied.status()).toBe(404);
    expect(denied.headers()["content-type"]).toContain("application/json");
    expect(denied.headers()["cache-control"]).toBe("private, no-store");
    expect(denied.headers()["vary"]).toContain("Cookie");
    expect(denied.headers()["x-content-type-options"]).toBe("nosniff");
    const deniedText = await denied.text();
    expect(JSON.parse(deniedText).error.code).toBe("NOT_FOUND");
    expect(deniedText).not.toContain("Reading corner");
    expect(deniedText).not.toContain(projectId);
    await secondContext.close();
    secondContext = null;

    // Sign out of Account A, then sign in as Account B in the same browser context.
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/sign-in\?reason=signed-out$/);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in to your workspace" })).toBeVisible();
    await expect(page.locator(".project-detail, .room-detail")).toHaveCount(0);
    const afterSignout = await context.request.get(`${nextOrigin}${firstPreviewUrl.pathname}`);
    expect(afterSignout.status()).toBe(401);
    expect(afterSignout.headers()["cache-control"]).toBe("private, no-store");
    expect(afterSignout.headers()["content-type"]).toContain("application/json");
    expect(JSON.parse(await afterSignout.text()).error.code).toBe("UNAUTHENTICATED");
    await expect(page.locator('img[alt$="room photograph"]')).toHaveCount(0);

    await signIn(page, nextOrigin, EMAIL_B, PASSWORD_B);
    await expect(page.getByText("No projects yet")).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Synthetic room studio");
    await expect(page.locator('img[alt$="room photograph"]')).toHaveCount(0);
    await page.getByRole("button", { name: "New project" }).click();
    await page.getByLabel("Project name").fill("Account B studio");
    await page.getByRole("button", { name: "Create project" }).click();
    await expect(page.getByRole("heading", { level: 2, name: "Account B studio" })).toBeVisible();
    await uploadRoom(page, samplesDir, "B reading room", "room-webp.webp");
    await expect(page.getByText("Room added from photograph.")).toBeVisible({ timeout: 30_000 });
    await waitForPreviewsLoaded(page, 2);
    await page.waitForFunction(() => {
      const image = document.querySelector(".room-detail img") as HTMLImageElement | null;
      return Boolean(image && image.complete && image.naturalWidth > 0);
    });

    expect(pageErrors.filter((message) => !message.includes("status of 415 (Unsupported Media Type)"))).toEqual([]);
    await context.close();
    void info;
  } finally {
    if (secondContext) await secondContext.close().catch(() => undefined);
    stopChild(nextServer);
    stopChild(backend);
    await provider.close().catch(() => undefined);
    rmSync(workspace, { recursive: true, force: true });
    await new Promise((resolve) => setTimeout(resolve, 400));
    rmSync(path.join(FRONTEND, ".next-room-e2e"), { recursive: true, force: true });
  }
});

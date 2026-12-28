import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import path from "node:path";
import { test, expect } from "@playwright/test";

const BACKEND = "http://127.0.0.1:8000";
const root = path.resolve(process.cwd(), "..");
const python = process.platform === "win32"
  ? path.join(root, ".venv", "Scripts", "python.exe")
  : path.join(root, ".venv", "bin", "python");
const sizes = [
  ["mobile", 390, 844],
  ["tablet", 768, 1024],
  ["laptop", 1366, 768],
  ["desktop", 1920, 1080],
] as const;

async function healthy() {
  try {
    const response = await fetch(BACKEND + "/health", { cache: "no-store" });
    return response.status === 200;
  } catch {
    return false;
  }
}

async function startBackend(): Promise<ChildProcess> {
  const child = spawn(
    python,
    [
      "-m",
      "uvicorn",
      "backend.app.main:app",
      "--host",
      "127.0.0.1",
      "--port",
      "8000",
      "--no-access-log",
      "--no-proxy-headers",
    ],
    { cwd: root, stdio: "ignore", windowsHide: true },
  );
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error("Backend exited before it became healthy");
    if (await healthy()) return child;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  stopBackend(child);
  throw new Error("Backend did not become healthy");
}

function stopBackend(child: ChildProcess) {
  if (child.exitCode !== null || !child.pid) return;
  if (process.platform === "win32") {
    const taskkill = path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", "taskkill.exe");
    spawnSync(taskkill, ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    child.kill("SIGTERM");
  }
}

async function waitStopped() {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (!(await healthy())) return;
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw new Error("Backend did not stop");
}

test("real backend connected, disconnected and reload recovery states", async ({ page }, info) => {
  test.setTimeout(120_000);
  expect(await healthy(), "port 8000 must be free before this test").toBe(false);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", msg => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  let backend: ChildProcess | null = null;
  try {
    backend = await startBackend();

    for (const [name, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const response = await page.goto("/");
      expect(response?.status()).toBe(200);
      const status = page.getByRole("status");
      await expect(status).toHaveText("Backend connected");
      await expect(status).toHaveAttribute("data-state", "connected");
      const layout = await page.evaluate(() => {
        const el = document.querySelector('[role="status"]') as HTMLElement;
        const rect = el.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          visible: rect.left >= 0 && rect.right <= innerWidth &&
            rect.top >= 0 && rect.bottom <= innerHeight,
        };
      });
      expect(layout.overflow).toBe(false);
      expect(layout.visible).toBe(true);
      await page.screenshot({ path: info.outputPath(`connected-${name}.png`), fullPage: true });
    }

    stopBackend(backend);
    backend = null;
    await waitStopped();

    for (const [name, width, height] of sizes) {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      const status = page.getByRole("status");
      await expect(status).toHaveText("Backend unavailable. Reload to check again.");
      await expect(status).toHaveAttribute("data-state", "unavailable");
      const text = await page.locator("body").innerText();
      for (const marker of ["127.0.0.1", "8000", "ECONNREFUSED", "Traceback", "Error"]) {
        expect(text).not.toContain(marker);
      }
      const layout = await page.evaluate(() => {
        const el = document.querySelector('[role="status"]') as HTMLElement;
        const rect = el.getBoundingClientRect();
        return {
          overflow: document.documentElement.scrollWidth > innerWidth,
          visible: rect.left >= 0 && rect.right <= innerWidth &&
            rect.top >= 0 && rect.bottom <= innerHeight,
        };
      });
      expect(layout.overflow).toBe(false);
      expect(layout.visible).toBe(true);
      await page.screenshot({ path: info.outputPath(`disconnected-${name}.png`), fullPage: true });
    }

    backend = await startBackend();
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.reload();
    await expect(page.getByRole("status")).toHaveText("Backend connected");
    await expect(page.getByRole("status")).toHaveAttribute("data-state", "connected");
    expect(errors).toEqual([]);
  } finally {
    if (backend) {
      stopBackend(backend);
      await waitStopped().catch(() => undefined);
    }
  }
});

test("connection endpoint rejects invalid inputs and exposes no proxy surface", async ({ request }) => {
  expect(await healthy(), "port 8000 must be free before this test").toBe(false);
  const invalid = await request.get("/api/connection?url=http://example.invalid");
  expect(invalid.status()).toBe(400);
  expect(invalid.headers()["cache-control"]).toBe("no-store");
  expect(invalid.headers()["contract-version"]).toBe("2.2.0");
  expect(invalid.headers()["access-control-allow-origin"]).toBeUndefined();
  const body = await invalid.json();
  expect(Object.keys(body)).toEqual(["error"]);
  expect(Object.keys(body.error).sort()).toEqual([
    "code",
    "correlationId",
    "message",
    "recoverable",
  ]);
  expect(body.error.code).toBe("INVALID_REQUEST");
  expect(JSON.stringify(body)).not.toContain("example.invalid");

  const wrongVersion = await request.get("/api/connection", {
    headers: { "Contract-Version": "2.1.0" },
  });
  expect(wrongVersion.status()).toBe(400);

  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]) {
    const response = await request.fetch("/api/connection", { method });
    expect(response.status()).toBe(405);
    expect(response.headers()["allow"]).toBe("GET");
    expect(response.headers()["access-control-allow-origin"]).toBeUndefined();
    expect(await response.text()).toBe("");
  }

  for (const path of ["/api/connection/health", "/api/health", "/api/connection/8000"]) {
    expect((await request.get(path)).status()).toBe(404);
  }

  const valid = await request.get("/api/connection", {
    headers: {
      "Contract-Version": "2.2.0",
      Authorization: "Bearer client-secret",
      Cookie: "session=client-secret",
      "X-Forwarded-Host": "evil.invalid",
    },
  });
  expect(valid.status()).toBe(200);
  expect(valid.headers()["cache-control"]).toBe("no-store");
  expect(valid.headers()["contract-version"]).toBe("2.2.0");
  expect(valid.headers()["access-control-allow-origin"]).toBeUndefined();
  expect(await valid.json()).toEqual({ connected: false });
});

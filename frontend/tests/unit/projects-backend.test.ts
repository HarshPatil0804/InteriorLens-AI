// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import { requestProjectBackend } from "@/lib/projects/backend";
import { parseProjectListResponse, parseProjectDetailResponse } from "@/lib/projects/contract";

const ORIGIN = "http://127.0.0.1:8000";
const TOKEN = "header.payload.signature";
const USER_ID = "3f0c2a9e-8b1d-4c7a-9e2f-1a2b3c4d5e6f";
const PROJECT_ID = "8a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const project = {
  id: PROJECT_ID,
  name: "Study",
  createdAt: "2026-12-28T09:00:00.000Z",
  updatedAt: "2026-12-28T09:00:00.000Z",
  createdBy: USER_ID,
  status: "active",
  metadata: { roomCount: 1, variantCount: 0, tags: [] },
};

function upstream(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Contract-Version": "3.0.0",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

function mockFetch(impl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("requestProjectBackend", () => {
  test("validates a list response and forwards only the access token", async () => {
    const fetchMock = mockFetch(async () => upstream({ projects: [project], total: 1, page: 1, pageSize: 12 }));
    const result = await requestProjectBackend(TOKEN, "GET", "/projects", {
      query: new URLSearchParams({ page: "1", pageSize: "12" }),
      validate: parseProjectListResponse,
    });
    expect(result.status).toBe("ok");
    if (result.status === "ok") expect(result.data.total).toBe(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`${ORIGIN}/projects?page=1&pageSize=12`);
    expect(init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      "Contract-Version": "3.0.0",
      Accept: "application/json",
    });
    expect(init.cache).toBe("no-store");
    expect(init.credentials).toBe("omit");
    expect(init.redirect).toBe("error");
  });

  test("rejects non-forwardable tokens, unsafe paths and non-exact origins without network calls", async () => {
    const fetchMock = mockFetch(async () => upstream({}));
    for (const token of ["", "opaque", "a.b", "a.b.c d"]) {
      expect((await requestProjectBackend(token, "GET", "/projects", { validate: parseProjectListResponse })).status).toBe("unavailable");
    }
    for (const path of ["/auth/me", "/projects/../auth/me", "/projects?x=1", "/projects#x"]) {
      expect((await requestProjectBackend(TOKEN, "GET", path, { validate: parseProjectListResponse })).status).toBe("unavailable");
    }
    for (const origin of ["http://127.0.0.1:8001", "http://localhost:8000", "https://evil.invalid", "http://127.0.0.1:8000/"]) {
      vi.stubEnv("INTERIORLENS_BACKEND_ORIGIN", origin);
      expect((await requestProjectBackend(TOKEN, "GET", "/projects", { validate: parseProjectListResponse })).status).toBe("unavailable");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects wrong contract versions, reserved fields, extra fields and malformed responses", async () => {
    for (const response of [
      upstream({ projects: [], total: 0, page: 1, pageSize: 12 }, 200, { "Contract-Version": "2.0.0" }),
      upstream({ projects: [{ ...project, clientName: "private" }], total: 1, page: 1, pageSize: 12 }),
      upstream({ projects: [{ ...project, owner: "spoof" }], total: 1, page: 1, pageSize: 12 }),
      upstream({ projects: [], total: 0, page: 1, pageSize: 12, extra: true }),
      upstream({ projects: [], total: -1, page: 1, pageSize: 12 }),
      upstream({ projects: [{ ...project, createdBy: "not-a-uuid" }], total: 1, page: 1, pageSize: 12 }),
      new Response("x".repeat(600_000), { status: 200, headers: { "Contract-Version": "3.0.0" } }),
    ]) {
      mockFetch(async () => response);
      const result = await requestProjectBackend(TOKEN, "GET", "/projects", { validate: parseProjectListResponse });
      expect(result.status).toBe("unavailable");
    }
  });

  test("maps 401, backend errors, deletion and transport failures safely", async () => {
    mockFetch(async () => upstream({ error: {} }, 401));
    expect((await requestProjectBackend(TOKEN, "GET", "/projects", { validate: parseProjectListResponse })).status).toBe("unauthenticated");

    mockFetch(async () => upstream({ error: { code: "NOT_FOUND", message: "Resource not found.", correlationId: "abc", recoverable: false } }, 404));
    const notFound = await requestProjectBackend(TOKEN, "GET", `/projects/${PROJECT_ID}`, { validate: parseProjectDetailResponse });
    expect(notFound).toMatchObject({ status: "error", statusCode: 404 });

    mockFetch(async () => upstream({ privateDetail: "secret" }, 500));
    const failed = await requestProjectBackend(TOKEN, "GET", `/projects/${PROJECT_ID}`, { validate: parseProjectDetailResponse });
    expect(failed.status).toBe("error");
    if (failed.status === "error") {
      expect(failed.error.code).toBe("INTERNAL_ERROR");
      expect(JSON.stringify(failed)).not.toContain("secret");
    }

    mockFetch(async () => new Response(null, { status: 204, headers: { "Contract-Version": "3.0.0" } }));
    expect((await requestProjectBackend(TOKEN, "DELETE", `/projects/${PROJECT_ID}`, { validate: () => null })).status).toBe("deleted");

    mockFetch(async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:8000 C:\\private");
    });
    const down = await requestProjectBackend(TOKEN, "GET", "/projects", { validate: parseProjectListResponse });
    expect(down).toEqual({ status: "unavailable" });
    expect(JSON.stringify(down)).not.toContain("private");
  });
});

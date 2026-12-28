// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const serverMocks = vi.hoisted(() => ({ createServerSupabase: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: serverMocks.createServerSupabase }));

import { GET as listProjects, POST as createProject, PUT as unsupported } from "@/app/api/projects/route";
import {
  DELETE as deleteProject,
  GET as getProject,
  PATCH as patchProject,
  POST as unsupportedItem,
} from "@/app/api/projects/[projectId]/route";

const PROVIDER_URL = "https://project-ref.supabase.co";
const KEY = "sb_publishable_test_key_1234567890";
const USER_ID = "3f0c2a9e-8b1d-4c7a-9e2f-1a2b3c4d5e6f";
const PROJECT_ID = "8a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const TOKEN = "header.payload.signature";
const ORIGIN = "http://localhost:3000";

function configure() {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", PROVIDER_URL);
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", KEY);
}

function sessionClient() {
  return {
    auth: {
      getClaims: vi.fn().mockResolvedValue({ data: { claims: { sub: USER_ID } }, error: null }),
      getSession: vi.fn().mockResolvedValue({
        data: { session: { access_token: TOKEN, user: { id: USER_ID } } },
        error: null,
      }),
    },
  };
}

const project = {
  id: PROJECT_ID,
  name: "Living room refresh",
  description: "Warm neutrals and walnut.",
  createdAt: "2026-12-28T09:00:00.000Z",
  updatedAt: "2026-12-28T09:05:00.000Z",
  createdBy: USER_ID,
  status: "active",
  metadata: { roomCount: 0, variantCount: 0, tags: [] },
};

function upstream(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(status === 204 ? null : JSON.stringify(body), {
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

function request(path = "/api/projects", init: RequestInit = {}) {
  return new Request(`${ORIGIN}${path}`, init);
}

function context(projectId = PROJECT_ID) {
  return { params: Promise.resolve({ projectId }) };
}

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return request(path, {
    method: "POST",
    headers: { origin: ORIGIN, host: "localhost:3000", "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function patch(body: unknown, headers: Record<string, string> = {}) {
  return request(`/api/projects/${PROJECT_ID}`, {
    method: "PATCH",
    headers: { origin: ORIGIN, host: "localhost:3000", "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  configure();
  serverMocks.createServerSupabase.mockResolvedValue(sessionClient());
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("project BFF authentication", () => {
  test("returns 401 UNAUTHENTICATED without calling the backend when no session exists", async () => {
    serverMocks.createServerSupabase.mockResolvedValue({
      auth: {
        getClaims: vi.fn().mockResolvedValue({ data: { claims: null }, error: { message: "invalid" } }),
        getSession: vi.fn(),
      },
    });
    const fetchMock = mockFetch(async () => upstream({}));
    const response = await listProjects(request());
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toBe("Bearer");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((await response.json()).error.code).toBe("UNAUTHENTICATED");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("returns 503 when authentication is not configured", async () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const fetchMock = mockFetch(async () => upstream({}));
    const response = await listProjects(request());
    expect(response.status).toBe(503);
    expect((await response.json()).error.code).toBe("SERVICE_UNAVAILABLE");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("requires same-origin browser requests for create, update and delete", async () => {
    const fetchMock = mockFetch(async () => upstream({}));
    const create = await createProject(post("/api/projects", { name: "Test" }, { origin: "https://evil.invalid" }));
    expect(create.status).toBe(403);
    const update = await patchProject(patch({ name: "Test" }, { origin: "" }), context());
    expect(update.status).toBe(403);
    const remove = await deleteProject(
      request(`/api/projects/${PROJECT_ID}`, { method: "DELETE", headers: { origin: "https://evil.invalid" } }),
      context(),
    );
    expect(remove.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("GET /api/projects", () => {
  test("forwards only the verified token and allowlisted query", async () => {
    const fetchMock = mockFetch(async () => upstream({ projects: [project], total: 1, page: 2, pageSize: 12 }));
    const response = await listProjects(request("/api/projects?page=2&pageSize=12&search=living+room&status=active&sortBy=name&sortOrder=asc"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(await response.json()).toEqual({ projects: [project], total: 1, page: 2, pageSize: 12 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const forwarded = new URL(url);
    expect(forwarded.origin + forwarded.pathname).toBe("http://127.0.0.1:8000/projects");
    expect(forwarded.searchParams.get("page")).toBe("2");
    expect(forwarded.searchParams.get("pageSize")).toBe("12");
    expect(forwarded.searchParams.get("search")).toBe("living room");
    expect(forwarded.searchParams.get("status")).toBe("active");
    expect(forwarded.searchParams.get("sortBy")).toBe("name");
    expect(forwarded.searchParams.get("sortOrder")).toBe("asc");
    expect(init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      "Contract-Version": "3.0.0",
      Accept: "application/json",
    });
    expect(init.credentials).toBe("omit");
    expect(init.redirect).toBe("error");
  });

  test("rejects unknown, duplicate or malformed query values without a backend call", async () => {
    const fetchMock = mockFetch(async () => upstream({}));
    for (const path of [
      "/api/projects?destination=http://evil.invalid",
      "/api/projects?page=1&page=2",
      "/api/projects?page=0",
      "/api/projects?pageSize=101",
      "/api/projects?status=deletedx",
      "/api/projects?sortBy=owner",
      "/api/projects?sortOrder=up",
      "/api/projects?search=a%00b",
      `/api/projects?search=${"a".repeat(201)}`,
    ]) {
      const response = await listProjects(request(path));
      expect(response.status, path).toBe(400);
      expect((await response.json()).error.code).toBe("INVALID_REQUEST");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/projects", () => {
  test("forwards allowlisted create fields and returns the validated project", async () => {
    const fetchMock = mockFetch(async () => upstream({ project }, 201));
    const response = await createProject(post("/api/projects", { name: "Living room refresh", description: "Warm neutrals and walnut." }));
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ project });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ name: "Living room refresh", description: "Warm neutrals and walnut." });
  });

  test("rejects unknown fields, bad names, bad content types and invalid JSON", async () => {
    const fetchMock = mockFetch(async () => upstream({ project }, 201));
    const badBodies: Array<[string, Request]> = [
      ["unknown field", post("/api/projects", { name: "Test", clientName: "private" })],
      ["blank name", post("/api/projects", { name: "   " })],
      ["too long", post("/api/projects", { name: "a".repeat(121) })],
      ["control", post("/api/projects", { name: "bad\u0000name" })],
      ["bad description", post("/api/projects", { name: "Test", description: "bad\u0000" })],
      ["missing content type", request("/api/projects", { method: "POST", headers: { origin: ORIGIN, host: "localhost:3000" }, body: "{}" })],
      ["wrong content type", post("/api/projects", { name: "Test" }, { "content-type": "text/plain" })],
      ["malformed json", request("/api/projects", { method: "POST", headers: { origin: ORIGIN, host: "localhost:3000", "content-type": "application/json" }, body: "{" })],
      ["array body", post("/api/projects", [1, 2])],
    ];
    for (const [name, req] of badBodies) {
      const response = await createProject(req);
      expect(response.status, name).toBeGreaterThanOrEqual(400);
      expect(response.status, name).toBeLessThan(500);
      const body = await response.json();
      expect(body.error, name).toBeTruthy();
      expect(JSON.stringify(body), name).not.toContain("clientName");
      expect(JSON.stringify(body), name).not.toContain("bad\u0000name");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects oversized bodies", async () => {
    const fetchMock = mockFetch(async () => upstream({ project }, 201));
    const response = await createProject(
      post("/api/projects", { name: "Test", description: "x".repeat(70_000) }),
    );
    expect(response.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("GET, PATCH and DELETE /api/projects/{projectId}", () => {
  test("reads a project detail only for a canonical project id", async () => {
    const fetchMock = mockFetch(async () => upstream({ project, rooms: [], variants: [] }));
    const response = await getProject(request(`/api/projects/${PROJECT_ID}`), context());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ project, rooms: [], variants: [] });
    expect(fetchMock.mock.calls[0][0]).toBe(`http://127.0.0.1:8000/projects/${PROJECT_ID}`);

    const badId = await getProject(request("/api/projects/not-a-uuid"), context("not-a-uuid"));
    expect(badId.status).toBe(404);
    expect((await badId.json()).error.code).toBe("NOT_FOUND");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("forwards allowlisted update fields and rejects removed or owner fields", async () => {
    const updated = { ...project, name: "Renamed", status: "archived" };
    const fetchMock = mockFetch(async () => upstream({ project: updated, rooms: [], variants: [] }));
    const response = await patchProject(patch({ name: "Renamed", status: "archived" }), context());
    expect(response.status).toBe(200);
    expect((await response.json()).project.name).toBe("Renamed");
    expect(JSON.parse(String((fetchMock.mock.calls[0][1] as RequestInit).body))).toEqual({ name: "Renamed", status: "archived" });

    for (const body of [
      { clientName: "private" },
      { tags: ["x"] },
      { createdBy: USER_ID },
      { status: "deleted" },
      { name: null },
      {},
    ]) {
      const rejected = await patchProject(patch(body), context());
      expect(rejected.status).toBe(400);
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("soft-deletes with 204 and empty body", async () => {
    const fetchMock = mockFetch(async () => upstream(null, 204));
    // Next.js can expose an empty ReadableStream on bodyless DELETE requests.
    const stream = new ReadableStream({ start(controller) { controller.close(); } });
    const response = await deleteProject(
      request(`/api/projects/${PROJECT_ID}`, {
        method: "DELETE",
        headers: { origin: ORIGIN, host: "localhost:3000" },
        body: stream,
        duplex: "half",
      } as RequestInit),
      context(),
    );
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect((fetchMock.mock.calls[0][1] as RequestInit).method).toBe("DELETE");

    const withBody = await deleteProject(
      request(`/api/projects/${PROJECT_ID}`, {
        method: "DELETE",
        headers: { origin: ORIGIN, host: "localhost:3000" },
        body: "{\"unexpected\":true}",
      }),
      context(),
    );
    expect(withBody.status).toBe(400);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("backend failures and methods", () => {
  test("maps backend errors safely and returns generic service failures", async () => {
    mockFetch(async () => upstream({ error: { code: "NOT_FOUND", message: "Resource not found.", correlationId: "abc", recoverable: false } }, 404));
    const notFound = await getProject(request(`/api/projects/${PROJECT_ID}`), context());
    expect(notFound.status).toBe(404);
    expect((await notFound.json()).error.code).toBe("NOT_FOUND");

    mockFetch(async () => upstream({ unexpected: "secret-backend-detail" }, 500));
    const failed = await getProject(request(`/api/projects/${PROJECT_ID}`), context());
    expect(failed.status).toBe(500);
    const text = JSON.stringify(await failed.json());
    expect(text).not.toContain("secret-backend-detail");
    expect(text).not.toContain("127.0.0.1");

    mockFetch(async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:8000");
    });
    const down = await getProject(request(`/api/projects/${PROJECT_ID}`), context());
    expect(down.status).toBe(503);
    const downText = JSON.stringify(await down.json());
    expect(downText).not.toContain("ECONNREFUSED");
    expect(downText).not.toContain("8000");
  });

  test("rejects unsupported methods with Allow headers", async () => {
    const list = unsupported();
    expect(list.status).toBe(405);
    expect(list.headers.get("allow")).toBe("GET, POST");
    const item = unsupportedItem();
    expect(item.status).toBe(405);
    expect(item.headers.get("allow")).toBe("GET, PATCH, DELETE");
  });
});

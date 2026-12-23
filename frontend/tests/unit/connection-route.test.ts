// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  DELETE,
  GET,
  HEAD,
  OPTIONS,
  PATCH,
  POST,
  PUT,
} from "@/app/api/connection/route";

const ORIGIN = "http://127.0.0.1:8000";

function upstream(
  body: string | Uint8Array = '{"status":"ok"}',
  options: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(body as BodyInit, {
    status: options.status ?? 200,
    headers:
      options.headers ??
      {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Contract-Version": "2.1.0",
      },
  });
}

function request(
  url = "http://localhost/api/connection",
  init: RequestInit = {},
): Request {
  return new Request(url, init);
}

type FetchImpl = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

function mockFetch(response: Response | FetchImpl) {
  const fn =
    typeof response === "function"
      ? vi.fn<FetchImpl>(response)
      : vi.fn<FetchImpl>(async () => response);
  vi.stubGlobal("fetch", fn);
  return fn;
}

async function snapshot(response: Response) {
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(response.headers.get("contract-version")).toBe("2.2.0");
  expect(response.headers.get("content-type")).toBe("application/json");
  expect(response.headers.get("access-control-allow-origin")).toBeNull();
  const text = await response.text();
  expect(Object.keys(JSON.parse(text))).toEqual(["connected"]);
  return JSON.parse(text) as { connected: boolean };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("GET /api/connection", () => {
  test("calls the fixed loopback health route with the 2.1.0 contract", async () => {
    const fetchMock = mockFetch(upstream());
    const response = await GET(
      request("http://localhost/api/connection", {
        headers: {
          "Contract-Version": "2.2.0",
          Authorization: "Bearer client-secret",
          Cookie: "session=client-secret",
        },
      }),
    );
    expect(await snapshot(response)).toEqual({ connected: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:8000/health");
    expect(init?.method).toBe("GET");
    expect(init?.headers).toEqual({ "Contract-Version": "2.1.0" });
    expect(init?.cache).toBe("no-store");
    expect(init?.credentials).toBe("omit");
    expect(init?.redirect).toBe("error");
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(JSON.stringify(init)).not.toContain("client-secret");
  });

  test("accepts only the exact documented origin from the environment", async () => {
    vi.stubEnv("INTERIORLENS_BACKEND_ORIGIN", ORIGIN);
    mockFetch(upstream());
    expect(await snapshot(await GET(request()))).toEqual({ connected: true });

    for (const value of [
      "http://127.0.0.1:8001",
      "http://localhost:8000",
      "https://example.invalid",
      "http://127.0.0.1:8000/",
      "http://127.0.0.1:8000.evil.invalid",
      "",
    ]) {
      vi.stubEnv("INTERIORLENS_BACKEND_ORIGIN", value);
      const fetchMock = mockFetch(upstream());
      expect(await snapshot(await GET(request()))).toEqual({ connected: false });
      expect(fetchMock).not.toHaveBeenCalled();
    }
  });

  test("fails closed when the upstream is unavailable without leaking diagnostics", async () => {
    const fetchMock = mockFetch(async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:8000 C:\\private\\path");
    });
    const response = await GET(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("contract-version")).toBe("2.2.0");
    const text = await response.text();
    expect(JSON.parse(text)).toEqual({ connected: false });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    for (const marker of [
      "ECONNREFUSED",
      "127.0.0.1",
      "8000",
      "private",
      "Error",
      "stack",
    ]) {
      expect(text).not.toContain(marker);
    }
  });

  const malformed: Array<[string, Response]> = [
    ["unexpected status", upstream('{"status":"ok"}', { status: 503 })],
    ["invalid JSON", upstream("not json")],
    ["wrong schema", upstream('{"status":"ready"}')],
    ["extra schema field", upstream('{"status":"ok","gpu":true}')],
    ["empty object", upstream("{}")],
    ["array body", upstream("[]")],
    ["null body", upstream("null")],
    [
      "wrong content type",
      upstream('{"status":"ok"}', {
        headers: {
          "Content-Type": "text/plain",
          "Cache-Control": "no-store",
          "Contract-Version": "2.1.0",
        },
      }),
    ],
    [
      "wrong contract version",
      upstream('{"status":"ok"}', {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Contract-Version": "2.0.0",
        },
      }),
    ],
    [
      "cacheable response",
      upstream('{"status":"ok"}', {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "max-age=60",
          "Contract-Version": "2.1.0",
        },
      }),
    ],
    ["oversized body", upstream("x".repeat(2048))],
    [
      "invalid UTF-8",
      upstream(new Uint8Array([0xff, 0xfe, 0xfd]), {
        headers: {
          "Content-Type": "application/json",
          "Cache-Control": "no-store",
          "Contract-Version": "2.1.0",
        },
      }),
    ],
  ];

  test.each(malformed)("returns false for %s", async (_name, response) => {
    mockFetch(response);
    expect(await snapshot(await GET(request()))).toEqual({ connected: false });
  });

  test("bounds the upstream call with a two second timeout", async () => {
    vi.useFakeTimers();
    const fetchMock = mockFetch(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener(
            "abort",
            () => reject(new Error("aborted")),
            { once: true },
          );
        }),
    );
    const pending = GET(request());
    await vi.advanceTimersByTimeAsync(2000);
    const response = await pending;
    expect(await snapshot(response)).toEqual({ connected: false });
    const [, init] = fetchMock.mock.calls[0];
    expect(init?.signal?.aborted).toBe(true);
  });

  test("does not call upstream when the request is already cancelled", async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchMock = mockFetch(upstream());
    const response = await GET(request(undefined, { signal: controller.signal }));
    expect(await snapshot(response)).toEqual({ connected: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects queries, bodies and unsupported contract versions", async () => {
    const fetchMock = mockFetch(upstream());
    const bad = [
      request("http://localhost/api/connection?target=http://example.invalid"),
      request("http://localhost/api/connection", {
        headers: { "Contract-Version": "2.1.0" },
      }),
      request("http://localhost/api/connection", {
        headers: { "Contract-Version": "2.2.1" },
      }),
      new Request("http://localhost/api/connection", {
        method: "POST",
        body: "payload",
      }),
    ];
    for (const item of bad) {
      const response = await GET(item);
      expect(response.status).toBe(400);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("contract-version")).toBe("2.2.0");
      expect(response.headers.get("content-type")).toBe("application/json");
      expect(response.headers.get("access-control-allow-origin")).toBeNull();
      const body = await response.json();
      expect(Object.keys(body)).toEqual(["error"]);
      expect(Object.keys(body.error).sort()).toEqual([
        "code",
        "correlationId",
        "message",
        "recoverable",
      ]);
      expect(body.error.code).toBe("INVALID_REQUEST");
      expect(body.error.recoverable).toBe(true);
      expect(body.error.correlationId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      );
      expect(JSON.stringify(body)).not.toContain("example.invalid");
      expect(JSON.stringify(body)).not.toContain("2.1.0");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects every non-GET method with Allow: GET and no payload", async () => {
    const fetchMock = mockFetch(upstream());
    const handlers = [POST, PUT, DELETE, PATCH, OPTIONS, HEAD];
    for (const handler of handlers) {
      const response = handler();
      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("GET");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(response.headers.get("contract-version")).toBe("2.2.0");
      expect(response.headers.get("access-control-allow-origin")).toBeNull();
      expect(await response.text()).toBe("");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

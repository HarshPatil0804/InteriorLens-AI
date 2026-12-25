// @vitest-environment node
import { afterEach, describe, expect, test, vi } from "vitest";
import { fetchBackendIdentity, isForwardableAccessToken } from "@/lib/auth/backend";

const ORIGIN = "http://127.0.0.1:8000";
const TOKEN = "header.payload.signature";
const USER_ID = "3f0c2a9e-8b1d-4c7a-9e2f-1a2b3c4d5e6f";

function reply(
  body = JSON.stringify({ user: { id: USER_ID, email: "owner@example.test" } }),
  options: { status?: number; headers?: Record<string, string> } = {},
): Response {
  return new Response(options.status === 401 ? JSON.stringify({ error: {} }) : body, {
    status: options.status ?? 200,
    headers:
      options.headers ??
      {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Contract-Version": "2.3.0",
      },
  });
}

type FetchImpl = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

function mockFetch(impl: FetchImpl) {
  const fn = vi.fn<FetchImpl>(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("fetchBackendIdentity", () => {
  test("forwards only the access token to the fixed FastAPI origin", async () => {
    const fetchMock = mockFetch(async () => reply());
    const result = await fetchBackendIdentity(TOKEN);
    expect(result).toEqual({
      status: "authenticated",
      user: { id: USER_ID, email: "owner@example.test" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(ORIGIN + "/auth/me");
    expect(init?.method).toBe("GET");
    expect(init?.headers).toEqual({ Authorization: `Bearer ${TOKEN}`, "Contract-Version": "2.3.0" });
    expect(init?.cache).toBe("no-store");
    expect(init?.credentials).toBe("omit");
    expect(init?.redirect).toBe("error");
    expect(JSON.stringify(init?.headers)).not.toContain("refresh");
  });

  test("rejects non-access-token values without any network call", async () => {
    const fetchMock = mockFetch(async () => reply());
    for (const token of [
      "",
      "opaque-refresh-token",
      "a.b",
      "a.b.c.d",
      "a..c",
      "a.b.c d",
      "a.b." + "x".repeat(9000),
      "a.b.$$$",
    ]) {
      expect(isForwardableAccessToken(token)).toBe(false);
      expect(await fetchBackendIdentity(token)).toEqual({ status: "unavailable" });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(isForwardableAccessToken(TOKEN)).toBe(true);
  });

  test("accepts only the exact documented backend origin", async () => {
    const fetchMock = mockFetch(async () => reply());
    for (const origin of [
      "http://127.0.0.1:8001",
      "http://localhost:8000",
      "https://evil.invalid",
      "http://127.0.0.1:8000/",
      "http://127.0.0.1:8000.evil.invalid",
      "",
    ]) {
      vi.stubEnv("INTERIORLENS_BACKEND_ORIGIN", origin);
      expect(await fetchBackendIdentity(TOKEN)).toEqual({ status: "unavailable" });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    vi.stubEnv("INTERIORLENS_BACKEND_ORIGIN", ORIGIN);
    expect((await fetchBackendIdentity(TOKEN)).status).toBe("authenticated");
  });

  test("maps 401 to unauthenticated and failures to unavailable", async () => {
    mockFetch(async () => reply("{}", { status: 401 }));
    expect(await fetchBackendIdentity(TOKEN)).toEqual({ status: "unauthenticated" });

    for (const response of [
      reply("{}", { status: 500 }),
      reply("not json"),
      reply(JSON.stringify({ user: { id: USER_ID, email: "a@example.test", token: "secret" } })),
      reply(JSON.stringify({ user: { id: USER_ID, email: "a@example.test" }, token: "secret" })),
      reply(JSON.stringify({ user: { id: "not-a-uuid", email: "a@example.test" } })),
      reply(JSON.stringify({ user: { id: USER_ID, email: 7 } })),
      reply(JSON.stringify({ user: { id: USER_ID, email: "a@example.test" } }), {
        headers: { "Content-Type": "application/json", "Cache-Control": "max-age=60", "Contract-Version": "2.3.0" },
      }),
      reply(JSON.stringify({ user: { id: USER_ID, email: "a@example.test" } }), {
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Contract-Version": "2.1.0" },
      }),
      reply(JSON.stringify({ user: { id: USER_ID, email: "a@example.test" } }), {
        headers: { "Content-Type": "text/plain", "Cache-Control": "no-store", "Contract-Version": "2.3.0" },
      }),
      reply("x".repeat(5000)),
    ]) {
      mockFetch(async () => response);
      expect(await fetchBackendIdentity(TOKEN)).toEqual({ status: "unavailable" });
    }
    mockFetch(async () => {
      throw new Error("ECONNREFUSED 127.0.0.1:8000 C:\\private");
    });
    expect(await fetchBackendIdentity(TOKEN)).toEqual({ status: "unavailable" });
  });

  test("accepts a null email, any canonical UUID version and bounds the request with a timeout", async () => {
    mockFetch(async () => reply(JSON.stringify({ user: { id: USER_ID, email: null } })));
    expect(await fetchBackendIdentity(TOKEN)).toEqual({ status: "authenticated", user: { id: USER_ID, email: null } });

    const otherVersion = "01890f5c-7b6a-7c3e-8a2b-1c2d3e4f5a6b";
    mockFetch(async () => reply(JSON.stringify({ user: { id: otherVersion, email: null } })));
    expect(await fetchBackendIdentity(TOKEN)).toEqual({ status: "authenticated", user: { id: otherVersion, email: null } });

    mockFetch(async () => reply(JSON.stringify({ user: { id: USER_ID.toUpperCase(), email: null } })));
    expect(await fetchBackendIdentity(TOKEN)).toEqual({ status: "unavailable" });

    vi.useFakeTimers();
    const fetchMock = mockFetch(
      (_url: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
        }),
    );
    const pending = fetchBackendIdentity(TOKEN);
    await vi.advanceTimersByTimeAsync(3000);
    expect(await pending).toEqual({ status: "unavailable" });
    expect(fetchMock.mock.calls[0][1]?.signal?.aborted).toBe(true);
  });
});

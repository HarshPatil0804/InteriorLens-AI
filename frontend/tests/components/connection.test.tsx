import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Connection } from "@/components/connection";

function headers(values: Record<string, string>) {
  const lower = Object.fromEntries(
    Object.entries(values).map(([key, value]) => [key.toLowerCase(), value]),
  );
  return { get: (name: string) => lower[name.toLowerCase()] ?? null };
}

function reply(
  body = '{"connected":true}',
  options: {
    status?: number;
    headers?: Record<string, string>;
  } = {},
): Response {
  return {
    status: options.status ?? 200,
    headers: headers(
      options.headers ?? {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "Contract-Version": "2.2.0",
      },
    ),
    text: async () => body,
  } as unknown as Response;
}

function mockFetch(impl: () => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Connection indicator", () => {
  test("announces the checking state before a result arrives", () => {
    mockFetch(() => new Promise<Response>(() => {}));
    render(<Connection />);
    const status = screen.getByRole("status");
    expect(status.textContent).toBe("Checking connection…");
    expect(status.getAttribute("aria-live")).toBe("polite");
    expect(status.getAttribute("aria-atomic")).toBe("true");
    expect(status.getAttribute("data-state")).toBe("checking");
  });

  test("reports backend connected after one validated snapshot", async () => {
    const fetchMock = mockFetch(async () => reply());
    render(<Connection />);
    expect(await screen.findByText("Backend connected")).toBeTruthy();
    expect(screen.getByRole("status").getAttribute("data-state")).toBe("connected");
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 25));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/connection");
    expect(init.method ?? "GET").toBe("GET");
    expect(init.headers).toEqual({ "Contract-Version": "2.2.0" });
    expect(init.cache).toBe("no-store");
    expect(init.credentials).toBe("omit");
    expect(init.redirect).toBe("error");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  const unavailable: Array<[string, () => Promise<Response>]> = [
    [
      "connected false snapshot",
      async () => reply('{"connected":false}'),
    ],
    ["unexpected status", async () => reply('{"connected":true}', { status: 503 })],
    ["invalid JSON", async () => reply("not json")],
    ["wrong field type", async () => reply('{"connected":"true"}')],
    ["extra field", async () => reply('{"connected":true,"tools":true}')],
    ["wrong shape", async () => reply('{"status":"ok"}')],
    ["array body", async () => reply("[]")],
    ["null body", async () => reply("null")],
    [
      "oversized body",
      async () => reply(`{"connected":true}${" ".repeat(1100)}`),
    ],
    [
      "wrong content type",
      async () =>
        reply('{"connected":true}', {
          headers: {
            "Content-Type": "text/html",
            "Cache-Control": "no-store",
            "Contract-Version": "2.2.0",
          },
        }),
    ],
    [
      "wrong contract version",
      async () =>
        reply('{"connected":true}', {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
            "Contract-Version": "2.1.0",
          },
        }),
    ],
    [
      "cacheable response",
      async () =>
        reply('{"connected":true}', {
          headers: {
            "Content-Type": "application/json",
            "Cache-Control": "max-age=60",
            "Contract-Version": "2.2.0",
          },
        }),
    ],
  ];

  test.each(unavailable)("reports unavailable for %s", async (_name, impl) => {
    const fetchMock = mockFetch(impl);
    render(<Connection />);
    expect(
      await screen.findByText("Backend unavailable. Reload to check again."),
    ).toBeTruthy();
    expect(screen.getByRole("status").getAttribute("data-state")).toBe("unavailable");
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 25));
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  test("reports unavailable safely when the request is refused", async () => {
    mockFetch(async () => {
      throw new Error("connect ECONNREFUSED 127.0.0.1:8000 C:\\private");
    });
    render(<Connection />);
    const status = await screen.findByText(
      "Backend unavailable. Reload to check again.",
    );
    expect(document.body.textContent).toBe(status.textContent);
    for (const marker of ["ECONNREFUSED", "127.0.0.1", "8000", "private"]) {
      expect(document.body.textContent).not.toContain(marker);
    }
  });

  test("bounds the check with a timeout and does not poll", async () => {
    vi.useFakeTimers();
    const fetchMock = mockFetch(
      () =>
        new Promise<Response>((_resolve, reject) => {
          setTimeout(() => reject(new Error("aborted")), 6000);
        }),
    );
    render(<Connection />);
    expect(screen.getByRole("status").textContent).toBe("Checking connection…");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(6000);
    });
    expect(screen.getByRole("status").textContent).toBe(
      "Backend unavailable. Reload to check again.",
    );
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

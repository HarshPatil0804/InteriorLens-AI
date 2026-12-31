// @vitest-environment node
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const serverMocks = vi.hoisted(() => ({ createServerSupabase: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: serverMocks.createServerSupabase }));

import {
  DELETE as unsupportedDelete,
  GET as unsupportedGet,
  POST as uploadRoom,
  PUT as unsupportedPut,
} from "@/app/api/projects/[projectId]/rooms/route";
import * as previewRoute from "@/app/api/projects/[projectId]/rooms/[roomId]/preview/route";
import { MAX_PREVIEW_BYTES, MAX_UPLOAD_FILE_BYTES, MAX_UPLOAD_REQUEST_BYTES } from "@/lib/rooms/contract";

const getRoomPreview = previewRoute.GET;

const PROVIDER_URL = "https://project-ref.supabase.co";
const KEY = "sb_publishable_test_key_1234567890";
const USER_ID = "3f0c2a9e-8b1d-4c7a-9e2f-1a2b3c4d5e6f";
const PROJECT_ID = "8a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const ROOM_ID = "11111111-2222-4333-8444-555555555555";
const TOKEN = "header.payload.signature";
const ORIGIN = "http://localhost:3000";
const BOUNDARY = "phase03d-test-boundary";
const SHA_ORIGINAL = "a".repeat(64);
const SHA_ORIENTED = "b".repeat(64);
const FILE_ID = "c".repeat(32);
const NOW = "2026-12-29T09:00:00.000Z";

const room = {
  id: ROOM_ID,
  projectId: PROJECT_ID,
  name: "Reading corner",
  originalImage: {
    fileId: FILE_ID,
    mimeType: "image/jpeg",
    sizeBytes: 1234,
    sha256: SHA_ORIGINAL,
    uploadedAt: NOW,
  },
  originalImageHash: SHA_ORIGINAL,
  sourceWidth: 600,
  sourceHeight: 400,
  orientedSha256: SHA_ORIENTED,
  width: 400,
  height: 600,
  createdAt: NOW,
  updatedAt: NOW,
  status: "ready",
};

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

function upstream(body: unknown, status = 201, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Contract-Version": "2.2.0",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

const JPEG_PREVIEW = new Uint8Array([
  0xFF, 0xD8, 0xFF, 0xE0, 0x00, 0x10, 0x4A, 0x46, 0x49, 0x46, 0x00, 0x01,
  0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, 0xFF, 0xD9,
]);

function imageUpstream(bytes: Uint8Array = JPEG_PREVIEW, headers: Record<string, string> = {}): Response {
  return new Response(bytes as unknown as BodyInit, {
    status: 200,
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Length": String(bytes.length),
      "Cache-Control": "private, no-store",
      "Vary": "Authorization",
      "X-Content-Type-Options": "nosniff",
      "Contract-Version": "2.2.0",
      ...headers,
    },
  });
}

function previewRequest(
  options: { projectId?: string; roomId?: string; path?: string; headers?: Record<string, string>; method?: string; body?: string } = {},
): Request {
  const projectId = options.projectId ?? PROJECT_ID;
  const roomId = options.roomId ?? ROOM_ID;
  const method = options.method ?? "GET";
  const init: RequestInit = {
    method,
    headers: { host: "localhost:3000", ...options.headers },
  };
  if (options.body !== undefined) init.body = options.body;
  return new Request(
    `${ORIGIN}${options.path ?? `/api/projects/${projectId}/rooms/${roomId}/preview`}`,
    init,
  );
}

function previewContext(projectId = PROJECT_ID, roomId = ROOM_ID) {
  return { params: Promise.resolve({ projectId, roomId }) };
}

function errorBody(code: string, message: string, recoverable = true) {
  return { error: { code, message, correlationId: "corr-1", recoverable } };
}

function multipartBytes(name = "Reading corner", file = new Uint8Array([0xff, 0xd8, 0xff, 0x01, 0x02])): Uint8Array {
  const encoder = new TextEncoder();
  const before = encoder.encode(
    `--${BOUNDARY}\r\nContent-Disposition: form-data; name="name"\r\n\r\n${name}\r\n` +
    `--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="room.jpg"\r\n` +
    "Content-Type: image/jpeg\r\n\r\n",
  );
  const after = encoder.encode(`\r\n--${BOUNDARY}--\r\n`);
  const output = new Uint8Array(before.length + file.length + after.length);
  output.set(before, 0);
  output.set(file, before.length);
  output.set(after, before.length + file.length);
  return output;
}

function uploadRequest(
  options: {
    body?: Uint8Array;
    headers?: Record<string, string>;
    path?: string;
    method?: string;
  } = {},
): Request {
  const body = options.body ?? multipartBytes();
  const method = options.method ?? "POST";
  const init: RequestInit = {
    method,
    headers: {
      origin: ORIGIN,
      host: "localhost:3000",
      "content-type": `multipart/form-data; boundary=${BOUNDARY}`,
      ...(method !== "GET" && method !== "HEAD" ? { "content-length": String(body.length) } : {}),
      ...options.headers,
    },
  };
  if (method !== "GET" && method !== "HEAD") init.body = body as unknown as BodyInit;
  return new Request(`${ORIGIN}${options.path ?? `/api/projects/${PROJECT_ID}/rooms`}`, init);
}

function context(projectId = PROJECT_ID) {
  return { params: Promise.resolve({ projectId }) };
}

async function readStream(stream: unknown): Promise<Uint8Array> {
  if (!(stream instanceof ReadableStream)) return new Uint8Array();
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    total += value.length;
  }
  const output = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

function mockFetch(impl: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  const fn = vi.fn(impl);
  vi.stubGlobal("fetch", fn);
  return fn;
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

describe("room upload BFF guards", () => {
  test("requires a verified session and same-origin browser request", async () => {
    serverMocks.createServerSupabase.mockResolvedValueOnce({
      auth: {
        getClaims: vi.fn().mockResolvedValue({ data: { claims: null }, error: { message: "invalid" } }),
        getSession: vi.fn(),
      },
    });
    const fetchMock = mockFetch(async () => upstream({ room }));
    const unauthenticated = await uploadRoom(uploadRequest(), context());
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("www-authenticate")).toBe("Bearer");
    expect((await unauthenticated.json()).error.code).toBe("UNAUTHENTICATED");

    const crossOrigin = await uploadRoom(uploadRequest({ headers: { origin: "https://evil.invalid" } }), context());
    expect(crossOrigin.status).toBe(403);
    expect((await crossOrigin.json()).error.code).toBe("FORBIDDEN");

    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "");
    const unavailable = await uploadRoom(uploadRequest(), context());
    expect(unavailable.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects invalid ids, queries, methods and media types before forwarding", async () => {
    const fetchMock = mockFetch(async () => upstream({ room }));

    const badId = await uploadRoom(uploadRequest(), context("not-a-uuid"));
    expect(badId.status).toBe(404);
    expect((await badId.json()).error.code).toBe("NOT_FOUND");

    const query = await uploadRoom(uploadRequest({ path: `/api/projects/${PROJECT_ID}/rooms?debug=1` }), context());
    expect(query.status).toBe(400);

    for (const response of [unsupportedGet(), unsupportedPut(), unsupportedDelete()]) {
      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("POST");
    }

    const contentTypes = [
      "application/json",
      "multipart/form-data",
      "multipart/form-data; boundary=",
      `multipart/form-data; boundary=${BOUNDARY}; boundary=other`,
      `multipart/form-data; boundary=${BOUNDARY}; charset=utf-8`,
      `text/plain; boundary=${BOUNDARY}`,
      `multipart/form-data; boundary=${BOUNDARY}, multipart/form-data; boundary=other`,
    ];
    for (const contentType of contentTypes) {
      const response = await uploadRoom(uploadRequest({ headers: { "content-type": contentType } }), context());
      expect(response.status, contentType).toBe(415);
      expect((await response.json()).error.code, contentType).toBe("UNSUPPORTED_MEDIA_TYPE");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("rejects an oversized declared request before forwarding", async () => {
    const fetchMock = mockFetch(async () => upstream({ room }));
    const response = await uploadRoom(
      uploadRequest({ headers: { "content-length": String(MAX_UPLOAD_REQUEST_BYTES + 1) } }),
      context(),
    );
    expect(response.status).toBe(413);
    expect((await response.json()).error.code).toBe("FILE_TOO_LARGE");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("POST /api/projects/{projectId}/rooms", () => {
  test("streams the multipart body with only the fixed backend contract headers", async () => {
    const body = multipartBytes("Reading corner");
    let forwarded: Uint8Array = new Uint8Array();
    const fetchMock = mockFetch(async (_input, init) => {
      forwarded = await readStream(init?.body);
      return upstream({ room }, 201);
    });
    const response = await uploadRoom(uploadRequest({ body }), context());
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(await response.json()).toEqual({ room });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`http://127.0.0.1:8000/projects/${PROJECT_ID}/rooms`);
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      "Contract-Version": "2.2.0",
      Accept: "application/json",
      "Content-Type": `multipart/form-data; boundary=${BOUNDARY}`,
      "Content-Length": String(body.length),
    });
    expect(init.credentials).toBe("omit");
    expect(init.redirect).toBe("error");
    expect(init.cache).toBe("no-store");
    expect((init as RequestInit & { duplex?: string }).duplex).toBe("half");
    expect(Array.from(forwarded)).toEqual(Array.from(body));
    expect(MAX_UPLOAD_FILE_BYTES).toBe(50_000_000);
  });

  test("passes through allowlisted room errors and hides unexpected upstream details", async () => {
    const fetchMock = mockFetch(async () => upstream(errorBody("INVALID_IMAGE", "The image is larger than the 24 million pixel limit."), 400));
    const invalid = await uploadRoom(uploadRequest(), context());
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: { code: "INVALID_IMAGE", message: "The image is larger than the 24 million pixel limit." },
    });

    fetchMock.mockResolvedValueOnce(
      upstream(errorBody("SERVICE_UNAVAILABLE", "A photograph is already being processed. Try again shortly."), 503, {
        "Retry-After": "1",
      }),
    );
    const busy = await uploadRoom(uploadRequest(), context());
    expect(busy.status).toBe(503);
    expect((await busy.json()).error.message).toBe("A photograph is already being processed. Try again shortly.");

    fetchMock.mockResolvedValueOnce(upstream({ error: { code: "INTERNAL_ERROR", message: "secret-backend-detail" } }, 500));
    const malformed = await uploadRoom(uploadRequest(), context());
    expect(malformed.status).toBe(500);
    const malformedText = JSON.stringify(await malformed.json());
    expect(malformedText).not.toContain("secret-backend-detail");
    expect(malformedText).not.toContain("127.0.0.1");

    fetchMock.mockResolvedValueOnce(upstream(errorBody("UNAUTHENTICATED", "Authentication is required."), 401));
    const expired = await uploadRoom(uploadRequest(), context());
    expect(expired.status).toBe(401);
    expect((await expired.json()).error.code).toBe("UNAUTHENTICATED");

    fetchMock.mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:8000"));
    const down = await uploadRoom(uploadRequest(), context());
    expect(down.status).toBe(503);
    expect(JSON.stringify(await down.json())).not.toContain("ECONNREFUSED");
  });

  test("rejects invalid upstream success, missing contract header and wrong media type", async () => {
    const fetchMock = mockFetch(async () => upstream({ room: { ...room, width: 10_000 } }, 201));
    const badRoom = await uploadRoom(uploadRequest(), context());
    expect(badRoom.status).toBe(503);
    expect((await badRoom.json()).error.code).toBe("SERVICE_UNAVAILABLE");

    fetchMock.mockResolvedValueOnce(upstream({ room }, 201, { "Contract-Version": "3.0.0" }));
    expect((await uploadRoom(uploadRequest(), context())).status).toBe(503);

    fetchMock.mockResolvedValueOnce(upstream({ room }, 201, { "Content-Type": "text/html" }));
    expect((await uploadRoom(uploadRequest(), context())).status).toBe(503);
  });
});

describe("GET /api/projects/{projectId}/rooms/{roomId}/preview", () => {
  test("disables caching and requires a verified session, canonical IDs, GET and no query or body", async () => {
    expect(previewRoute.dynamic).toBe("force-dynamic");
    expect(previewRoute.revalidate).toBe(0);
    expect(previewRoute.fetchCache).toBe("force-no-store");
    const fetchMock = mockFetch(async () => imageUpstream());

    serverMocks.createServerSupabase.mockResolvedValueOnce({
      auth: {
        getClaims: vi.fn().mockResolvedValue({ data: { claims: null }, error: { message: "invalid" } }),
        getSession: vi.fn(),
      },
    });
    const unauthenticated = await getRoomPreview(previewRequest(), previewContext());
    expect(unauthenticated.status).toBe(401);
    expect(unauthenticated.headers.get("www-authenticate")).toBe("Bearer");
    expect(unauthenticated.headers.get("cache-control")).toBe("private, no-store");
    expect((await unauthenticated.json()).error.code).toBe("UNAUTHENTICATED");

    const query = await getRoomPreview(previewRequest({ path: `/api/projects/${PROJECT_ID}/rooms/${ROOM_ID}/preview?x=1` }), previewContext());
    expect(query.status).toBe(400);
    expect((await query.json()).error.code).toBe("INVALID_REQUEST");

    const withBody = await getRoomPreview(previewRequest({ body: "unexpected", method: "POST" }), previewContext());
    expect(withBody.status).toBe(400);
    expect((await withBody.json()).error.code).toBe("INVALID_REQUEST");

    for (const bad of [["not-a-uuid", ROOM_ID], [PROJECT_ID, "not-a-uuid"]]) {
      const response = await getRoomPreview(previewRequest({ projectId: bad[0], roomId: bad[1] }), previewContext(bad[0], bad[1]));
      expect(response.status).toBe(404);
      expect((await response.json()).error.code).toBe("NOT_FOUND");
    }

    for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"]) {
      const handler = previewRoute[method as keyof typeof previewRoute] as (() => Response);
      const response = handler();
      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("GET");
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("forwards fixed GET preview headers and returns private no-store JPEG bytes", async () => {
    const fetchMock = mockFetch(async () => imageUpstream());
    const response = await getRoomPreview(previewRequest(), previewContext());
    expect(response.status).toBe(200);
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG_PREVIEW);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(response.headers.get("content-length")).toBe(String(JPEG_PREVIEW.length));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    expect(response.headers.get("expires")).toBe("0");
    expect(response.headers.get("vary")).toBe("Cookie");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("access-control-allow-origin")).toBeNull();
    expect(JSON.stringify([...response.headers.entries()])).not.toContain(TOKEN);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(`http://127.0.0.1:8000/projects/${PROJECT_ID}/rooms/${ROOM_ID}/preview`);
    expect(init.method).toBe("GET");
    expect(init.headers).toEqual({
      Authorization: `Bearer ${TOKEN}`,
      "Contract-Version": "2.2.0",
      Accept: "image/jpeg",
    });
    expect(init.credentials).toBe("omit");
    expect(init.redirect).toBe("error");
    expect(init.cache).toBe("no-store");
  });

  test("maps 401 and safe 404 errors without exposing upstream details", async () => {
    const fetchMock = mockFetch(async () => upstream(errorBody("NOT_FOUND", "Resource not found.", false), 404));
    const missing = await getRoomPreview(previewRequest(), previewContext());
    expect(missing.status).toBe(404);
    expect(missing.headers.get("cache-control")).toBe("private, no-store");
    expect(missing.headers.get("vary")).toBe("Cookie");
    expect(await missing.json()).toMatchObject({ error: { code: "NOT_FOUND", message: "Resource not found.", recoverable: false } });

    fetchMock.mockResolvedValueOnce(upstream(errorBody("UNAUTHENTICATED", "Authentication is required."), 401));
    const expired = await getRoomPreview(previewRequest(), previewContext());
    expect(expired.status).toBe(401);
    expect(expired.headers.get("www-authenticate")).toBe("Bearer");

    fetchMock.mockResolvedValueOnce(upstream({ error: { code: "INTERNAL_ERROR", message: "secret-preview-detail" } }, 500));
    const malformed = await getRoomPreview(previewRequest(), previewContext());
    const malformedText = JSON.stringify(await malformed.json());
    expect(malformed.status).toBe(500);
    expect(malformedText).not.toContain("secret-preview-detail");
    expect(malformedText).not.toContain("127.0.0.1");

    fetchMock.mockRejectedValueOnce(new Error("ECONNREFUSED 127.0.0.1:8000 token-secret"));
    const down = await getRoomPreview(previewRequest(), previewContext());
    expect(down.status).toBe(503);
    const downText = JSON.stringify(await down.json());
    expect(downText).not.toContain("ECONNREFUSED");
    expect(downText).not.toContain("token-secret");
  });

  test("rejects invalid upstream headers, lengths and non-JPEG bytes", async () => {
    const cases: Response[] = [
      imageUpstream(JPEG_PREVIEW, { "Content-Type": "image/png" }),
      imageUpstream(JPEG_PREVIEW, { "Contract-Version": "2.1.0" }),
      imageUpstream(JPEG_PREVIEW, { "Cache-Control": "public, max-age=3600" }),
      imageUpstream(JPEG_PREVIEW, { "Cache-Control": "no-store" }),
      imageUpstream(JPEG_PREVIEW, { "Vary": "Accept" }),
      imageUpstream(JPEG_PREVIEW, { "X-Content-Type-Options": "" }),
      imageUpstream(JPEG_PREVIEW, { "Content-Length": "999" }),
      imageUpstream(JPEG_PREVIEW, { "Content-Length": String(MAX_PREVIEW_BYTES + 1) }),
      imageUpstream(new Uint8Array([1, 2, 3, 4])),
      imageUpstream(new Uint8Array([0xFF, 0xD8, 0x00, 0x00, 0xFF, 0xD9])),
    ];
    for (const response of cases) {
      mockFetch(async () => response.clone());
      const result = await getRoomPreview(previewRequest(), previewContext());
      expect(result.status).toBe(503);
      expect(result.headers.get("cache-control")).toBe("private, no-store");
      expect((await result.json()).error.code).toBe("SERVICE_UNAVAILABLE");
    }
    expect(MAX_PREVIEW_BYTES).toBe(10_000_000);
  });
});

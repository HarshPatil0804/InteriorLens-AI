// Server-side helpers for the authenticated project BFF routes.
import { isSameOriginRequest } from "@/lib/auth/redirect";

export const PROJECT_HEADERS = {
  "Cache-Control": "private, no-store",
  Pragma: "no-cache",
  Expires: "0",
  Vary: "Cookie",
  "X-Content-Type-Options": "nosniff",
} as const;

export const MAX_BODY_BYTES = 65_536;

export function jsonResponse(payload: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return Response.json(payload, { status, headers: { ...PROJECT_HEADERS, ...extraHeaders } });
}

export function errorResponse(
  status: number,
  code: string,
  message: string,
  recoverable: boolean,
  extraHeaders: Record<string, string> = {},
): Response {
  return jsonResponse(
    { error: { code, message, correlationId: crypto.randomUUID(), recoverable } },
    status,
    extraHeaders,
  );
}

export function methodNotAllowed(allow: string): Response {
  return errorResponse(405, "METHOD_NOT_ALLOWED", `Use ${allow.replace(", ", " or ")}.`, true, { Allow: allow });
}

export function isSameOrigin(request: Request): boolean {
  return isSameOriginRequest(
    request.headers.get("origin"),
    request.headers.get("host"),
    new URL(request.url).host,
  );
}

export function hasQuery(request: Request): boolean {
  return Boolean(new URL(request.url).search);
}

// Next.js Request objects can expose an empty ReadableStream for bodyless
// GET/DELETE calls. Read one chunk to tell an empty stream from real content.
export async function hasRequestBody(request: Request): Promise<boolean> {
  const body = request.body;
  if (!body) return false;
  const reader = body.getReader();
  try {
    const { done, value } = await reader.read();
    return !done && (value?.length ?? 0) > 0;
  } catch {
    return true;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export type JsonBodyResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; status: number; code: string; message: string };

export async function readJsonObject(request: Request): Promise<JsonBodyResult> {
  const contentType = request.headers.get("content-type");
  if (
    !contentType ||
    contentType.includes(",") ||
    request.headers.get("content-length")?.includes(",")
  ) {
    return { ok: false, status: 415, code: "UNSUPPORTED_MEDIA_TYPE", message: "Use application/json." };
  }
  const parts = contentType.split(";");
  if (parts[0].trim().toLowerCase() !== "application/json") {
    return { ok: false, status: 415, code: "UNSUPPORTED_MEDIA_TYPE", message: "Use application/json." };
  }
  for (const parameter of parts.slice(1)) {
    const [name, value, ...rest] = parameter.split("=");
    if (
      rest.length > 0 ||
      name.trim().toLowerCase() !== "charset" ||
      !["utf-8", "utf8"].includes(value.trim().replace(/^"|"$/g, "").toLowerCase())
    ) {
      return { ok: false, status: 415, code: "UNSUPPORTED_MEDIA_TYPE", message: "Use application/json." };
    }
  }
  const reader = request.body?.getReader();
  if (!reader) {
    return { ok: false, status: 400, code: "INVALID_REQUEST", message: "Send a JSON object." };
  }
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > MAX_BODY_BYTES) {
        return { ok: false, status: 400, code: "INVALID_REQUEST", message: "Request is too large." };
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
  } catch {
    return { ok: false, status: 400, code: "INVALID_REQUEST", message: "Request body is not valid JSON." };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, status: 400, code: "INVALID_REQUEST", message: "Request body is not valid JSON." };
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return { ok: false, status: 400, code: "INVALID_REQUEST", message: "Send a JSON object." };
  }
  return { ok: true, value: parsed as Record<string, unknown> };
}

export function hasOnlyKeys(value: Record<string, unknown>, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key));
}

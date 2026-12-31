// Server-only forwarders for Room contract 2.2.0 multipart upload and preview.
// The browser body stream is never buffered here; the FastAPI route enforces
// the file and multipart request limits independently and cleans up staging.
import { isForwardableAccessToken } from "@/lib/auth/backend";
import { isCanonicalUuid } from "@/lib/projects/contract";
import {
  MAX_PREVIEW_BYTES,
  ROOM_CONTRACT_VERSION,
  parseRoomErrorEnvelope,
  type RoomErrorEnvelope,
} from "@/lib/rooms/contract";

const DEFAULT_ORIGIN = "http://127.0.0.1:8000";
const CONTRACT_VERSION = ROOM_CONTRACT_VERSION;
const MAX_RESPONSE_BYTES = 512 * 1024;
const UPLOAD_TIMEOUT_MS = 30_000;
const PREVIEW_TIMEOUT_MS = 15_000;

export type RoomBackendResult<T> =
  | { status: "ok"; data: T; statusCode: number }
  | { status: "unauthenticated" }
  | { status: "error"; error: RoomErrorEnvelope["error"]; statusCode: number }
  | { status: "unavailable" };

export type RoomPreviewBackendResult =
  | { status: "ok"; data: Uint8Array; statusCode: 200 }
  | { status: "unauthenticated" }
  | { status: "error"; error: RoomErrorEnvelope["error"]; statusCode: number }
  | { status: "unavailable" };

function backendOrigin(): string | null {
  const configured = process.env.INTERIORLENS_BACKEND_ORIGIN ?? DEFAULT_ORIGIN;
  return configured === DEFAULT_ORIGIN ? configured : null;
}

async function readBoundedText(response: Response, limit: number): Promise<string | null> {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > limit) return null;
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } catch {
    return null;
  }
}

function safeError(statusCode: number): RoomErrorEnvelope["error"] {
  if (statusCode === 401) {
    return {
      code: "UNAUTHENTICATED",
      message: "Sign in required.",
      correlationId: crypto.randomUUID(),
      recoverable: true,
    };
  }
  if (statusCode === 404) {
    return {
      code: "NOT_FOUND",
      message: "Resource not found.",
      correlationId: crypto.randomUUID(),
      recoverable: false,
    };
  }
  if (statusCode === 413) {
    return {
      code: "FILE_TOO_LARGE",
      message: "The photograph is larger than the 50 MB limit.",
      correlationId: crypto.randomUUID(),
      recoverable: true,
    };
  }
  if (statusCode === 415) {
    return {
      code: "UNSUPPORTED_MEDIA_TYPE",
      message: "Use multipart/form-data with a JPEG, PNG or WebP image.",
      correlationId: crypto.randomUUID(),
      recoverable: true,
    };
  }
  if (statusCode === 400) {
    return {
      code: "INVALID_REQUEST",
      message: "Request is not valid.",
      correlationId: crypto.randomUUID(),
      recoverable: true,
    };
  }
  if (statusCode === 503) {
    return {
      code: "SERVICE_UNAVAILABLE",
      message: "Project service is temporarily unavailable.",
      correlationId: crypto.randomUUID(),
      recoverable: true,
    };
  }
  return {
    code: "INTERNAL_ERROR",
    message: "Project service is temporarily unavailable.",
    correlationId: crypto.randomUUID(),
    recoverable: statusCode >= 500,
  };
}

export async function requestRoomUploadBackend<T>(
  accessToken: string,
  projectId: string,
  options: {
    contentType: string;
    body: ReadableStream<Uint8Array>;
    contentLength: number | null;
    validate: (value: unknown) => T | null;
  },
): Promise<RoomBackendResult<T>> {
  const origin = backendOrigin();
  if (origin === null || !isForwardableAccessToken(accessToken) || !isCanonicalUuid(projectId)) {
    return { status: "unavailable" };
  }
  const url = `${origin}/projects/${projectId}/rooms`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "Contract-Version": CONTRACT_VERSION,
    Accept: "application/json",
    "Content-Type": options.contentType,
  };
  if (options.contentLength !== null) headers["Content-Length"] = String(options.contentLength);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "POST",
      headers,
      body: options.body,
      duplex: "half",
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
    } as RequestInit);
    if (response.headers.get("contract-version") !== CONTRACT_VERSION) {
      return { status: "unavailable" };
    }
    const contentType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (contentType !== "application/json") return { status: "unavailable" };
    const text = await readBoundedText(response, MAX_RESPONSE_BYTES);
    if (text === null) return { status: "unavailable" };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { status: "unavailable" };
    }
    if (response.status === 401) return { status: "unauthenticated" };
    if (response.status === 201) {
      const data = options.validate(parsed);
      if (data === null) return { status: "unavailable" };
      return { status: "ok", data, statusCode: 201 };
    }
    const envelope = parseRoomErrorEnvelope(parsed);
    return {
      status: "error",
      statusCode: response.status,
      error: envelope?.error ?? safeError(response.status),
    };
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

async function readBoundedBytes(response: Response, limit: number): Promise<Uint8Array | null> {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > limit) return null;
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const output = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}

function isSafeJpegPreview(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF &&
    bytes[bytes.length - 2] === 0xFF && bytes[bytes.length - 1] === 0xD9;
}

export async function requestRoomPreviewBackend(
  accessToken: string,
  projectId: string,
  roomId: string,
): Promise<RoomPreviewBackendResult> {
  const origin = backendOrigin();
  if (
    origin === null ||
    !isForwardableAccessToken(accessToken) ||
    !isCanonicalUuid(projectId) ||
    !isCanonicalUuid(roomId)
  ) {
    return { status: "unavailable" };
  }
  const url = `${origin}/projects/${projectId}/rooms/${roomId}/preview`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    "Contract-Version": CONTRACT_VERSION,
    Accept: "image/jpeg",
  };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PREVIEW_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method: "GET",
      headers,
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
    });
    if (response.headers.get("contract-version") !== CONTRACT_VERSION) {
      return { status: "unavailable" };
    }
    if (response.status === 200) {
      const contentType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      const cacheControl = response.headers.get("cache-control") ?? "";
      const contentLength = response.headers.get("content-length");
      const jpegType = response.headers.get("content-type")?.trim().toLowerCase() === "image/jpeg";
      const validLength = contentLength !== null && /^[0-9]{1,8}$/.test(contentLength) && Number(contentLength) <= MAX_PREVIEW_BYTES;
      if (
        contentType !== "image/jpeg" || !jpegType ||
        cacheControl.trim().toLowerCase() !== "private, no-store" ||
        response.headers.get("vary")?.trim() !== "Authorization" ||
        response.headers.get("x-content-type-options") !== "nosniff" ||
        !validLength
      ) {
        return { status: "unavailable" };
      }
      const data = await readBoundedBytes(response, MAX_PREVIEW_BYTES);
      if (data === null || data.length !== Number(contentLength) || !isSafeJpegPreview(data)) {
        return { status: "unavailable" };
      }
      return { status: "ok", data, statusCode: 200 };
    }
    const contentType = (response.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (contentType !== "application/json") return { status: "unavailable" };
    const text = await readBoundedText(response, MAX_RESPONSE_BYTES);
    if (text === null) return { status: "unavailable" };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { status: "unavailable" };
    }
    if (response.status === 401) return { status: "unauthenticated" };
    const envelope = parseRoomErrorEnvelope(parsed);
    return {
      status: "error",
      statusCode: response.status,
      error: envelope?.error ?? safeError(response.status),
    };
  } catch {
    return { status: "unavailable" };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

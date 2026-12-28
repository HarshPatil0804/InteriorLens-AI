// Server-only forwarding to the fixed FastAPI project API (DATA_CONTRACTS §3.2,
// contract 3.0.0). Only the verified access token is sent. No client-supplied
// destination, header or raw upstream error is forwarded.
import { isForwardableAccessToken } from "@/lib/auth/backend";
import {
  parseProjectErrorEnvelope,
  type ProjectErrorEnvelope,
} from "@/lib/projects/contract";

const DEFAULT_ORIGIN = "http://127.0.0.1:8000";
const CONTRACT_VERSION = "3.0.0";
const MAX_RESPONSE_BYTES = 512 * 1024;
const TIMEOUT_MS = 8000;

export type ProjectMethod = "GET" | "POST" | "PATCH" | "DELETE";

export type BackendResult<T> =
  | { status: "ok"; data: T; statusCode: number }
  | { status: "deleted" }
  | { status: "unauthenticated" }
  | { status: "error"; error: ProjectErrorEnvelope["error"]; statusCode: number }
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

function safeError(statusCode: number): ProjectErrorEnvelope["error"] {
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
  if (statusCode === 400 || statusCode === 415) {
    return {
      code: statusCode === 415 ? "UNSUPPORTED_MEDIA_TYPE" : "INVALID_REQUEST",
      message: statusCode === 415 ? "Use application/json." : "Request is not valid.",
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

export async function requestProjectBackend<T>(
  accessToken: string,
  method: ProjectMethod,
  path: string,
  options: {
    query?: URLSearchParams;
    body?: Record<string, unknown>;
    validate: (value: unknown) => T | null;
  },
): Promise<BackendResult<T>> {
  const origin = backendOrigin();
  if (
    origin === null ||
    !isForwardableAccessToken(accessToken) ||
    !path.startsWith("/projects") ||
    path.includes("..") ||
    path.includes("?") ||
    path.includes("#")
  ) {
    return { status: "unavailable" };
  }
  const search = options.query?.toString() ?? "";
  const url = `${origin}${path}${search ? `?${search}` : ""}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${accessToken}`,
    "Contract-Version": CONTRACT_VERSION,
    Accept: "application/json",
  };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
      signal: controller.signal,
    });
    if (response.status === 204 &&
        response.headers.get("contract-version") === CONTRACT_VERSION) {
      return { status: "deleted" };
    }
    if (response.headers.get("contract-version") !== CONTRACT_VERSION) {
      return { status: "unavailable" };
    }
    const text = await readBoundedText(response, MAX_RESPONSE_BYTES);
    if (text === null) return { status: "unavailable" };
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { status: "unavailable" };
    }
    if (response.status === 401) return { status: "unauthenticated" };
    if (response.ok) {
      const data = options.validate(parsed);
      if (data === null) return { status: "unavailable" };
      return { status: "ok", data, statusCode: response.status };
    }
    const envelope = parseProjectErrorEnvelope(parsed);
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

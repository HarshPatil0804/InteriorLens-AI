// Authenticated project BFF (DATA_CONTRACTS §3.2, contract 3.0.0). The browser
// never receives the Supabase access token; this server route verifies the
// session, enforces same-origin state changes and forwards only allowlisted
// fields to the fixed FastAPI project API.
import { getVerifiedSession } from "@/lib/auth/session";
import { requestProjectBackend, type BackendResult } from "@/lib/projects/backend";
import {
  parseCreateProjectResponse,
  parseProjectListResponse,
  type CreateProjectResponse,
  type ProjectListResponse,
} from "@/lib/projects/contract";
import {
  PROJECT_HEADERS,
  errorResponse,
  hasOnlyKeys,
  hasQuery,
  hasRequestBody,
  isSameOrigin,
  methodNotAllowed,
  readJsonObject,
} from "@/lib/projects/http";

export const dynamic = "force-dynamic";

const ALLOWED_METHODS = "GET, POST";
const LIST_KEYS = ["page", "pageSize", "search", "status", "sortBy", "sortOrder"] as const;
const INTEGER = /^[1-9][0-9]*$/;

function hasControl(value: string, allowWhitespace = false): boolean {
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code === 127 || (code < 32 && !(allowWhitespace && (char === "\n" || char === "\r" || char === "\t")))) {
      return true;
    }
  }
  return false;
}

function invalid(message = "Request is not valid."): Response {
  return errorResponse(400, "INVALID_REQUEST", message, true);
}

type SessionResult = { ok: true; accessToken: string } | { ok: false; response: Response };

async function requireSession(request: Request): Promise<SessionResult> {
  const session = await getVerifiedSession({ secure: new URL(request.url).protocol === "https:" });
  if (session.status === "unavailable") {
    return { ok: false, response: errorResponse(503, "SERVICE_UNAVAILABLE", "Project service is temporarily unavailable.", true) };
  }
  if (session.status === "unauthenticated") {
    return {
      ok: false,
      response: errorResponse(401, "UNAUTHENTICATED", "Sign in required.", true, {
        "WWW-Authenticate": "Bearer",
      }),
    };
  }
  return { ok: true, accessToken: session.accessToken };
}

function mapResult<T>(result: BackendResult<T>, successStatus: number): Response {
  if (result.status === "ok") return Response.json(result.data, { status: result.statusCode || successStatus, headers: PROJECT_HEADERS });
  if (result.status === "deleted") return new Response(null, { status: 204, headers: PROJECT_HEADERS });
  if (result.status === "unauthenticated") {
    return errorResponse(401, "UNAUTHENTICATED", "Sign in required.", true, { "WWW-Authenticate": "Bearer" });
  }
  if (result.status === "error") {
    return errorResponse(result.statusCode, result.error.code, result.error.message, result.error.recoverable);
  }
  return errorResponse(503, "SERVICE_UNAVAILABLE", "Project service is temporarily unavailable.", true);
}

function parseListQuery(request: Request): { ok: true; query: URLSearchParams } | { ok: false; response: Response } {
  const raw = new URL(request.url).searchParams;
  const seen = new Set<string>();
  const clean = new URLSearchParams();
  for (const [key, value] of raw) {
    if (!(LIST_KEYS as readonly string[]).includes(key) || seen.has(key)) return { ok: false, response: invalid() };
    seen.add(key);
    if (key === "page" || key === "pageSize") {
      if (!INTEGER.test(value)) return { ok: false, response: invalid() };
      const number = Number(value);
      if (key === "page" && (number < 1 || number > 1_000_000)) return { ok: false, response: invalid() };
      if (key === "pageSize" && (number < 1 || number > 100)) return { ok: false, response: invalid() };
    } else if (key === "status") {
      if (!["active", "archived", "deleted"].includes(value)) return { ok: false, response: invalid() };
    } else if (key === "sortBy") {
      if (!["createdAt", "updatedAt", "name"].includes(value)) return { ok: false, response: invalid() };
    } else if (key === "sortOrder") {
      if (!["asc", "desc"].includes(value)) return { ok: false, response: invalid() };
    } else if (key === "search") {
      if (value.length > 200 || hasControl(value)) return { ok: false, response: invalid() };
    }
    clean.set(key, value);
  }
  return { ok: true, query: clean };
}

function validateCreateBody(body: Record<string, unknown>): string | null {
  if (!hasOnlyKeys(body, ["name", "description"])) return "Only name and description are accepted.";
  const { name, description } = body;
  if (typeof name !== "string" || name.length < 1 || name.length > 120 || !name.trim() || hasControl(name)) {
    return "Enter a project name between 1 and 120 characters.";
  }
  if (description !== undefined) {
    if (typeof description !== "string" || description.length > 2000 || hasControl(description, true)) {
      return "Description must be 2000 characters or fewer.";
    }
  }
  return null;
}

export async function GET(request: Request): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;
  if (await hasRequestBody(request)) return invalid();
  const parsed = parseListQuery(request);
  if (!parsed.ok) return parsed.response;
  const result = await requestProjectBackend<ProjectListResponse>(
    auth.accessToken,
    "GET",
    "/projects",
    { query: parsed.query, validate: parseProjectListResponse },
  );
  return mapResult(result, 200);
}

export async function POST(request: Request): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;
  if (!isSameOrigin(request)) return errorResponse(403, "FORBIDDEN", "Request origin is not allowed.", false);
  if (hasQuery(request)) return invalid();
  const body = await readJsonObject(request);
  if (!body.ok) return errorResponse(body.status, body.code, body.message, true);
  const problem = validateCreateBody(body.value);
  if (problem) return invalid(problem);
  const payload: Record<string, unknown> = { name: body.value.name };
  if (body.value.description !== undefined) payload.description = body.value.description;
  const result = await requestProjectBackend<CreateProjectResponse>(
    auth.accessToken,
    "POST",
    "/projects",
    { body: payload, validate: parseCreateProjectResponse },
  );
  return mapResult(result, 201);
}

export function PUT() {
  return methodNotAllowed(ALLOWED_METHODS);
}

export { PUT as PATCH, PUT as DELETE, PUT as OPTIONS, PUT as HEAD };

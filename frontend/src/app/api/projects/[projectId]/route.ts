// Authenticated single-project BFF (DATA_CONTRACTS §3.2, contract 3.0.0).
import { getVerifiedSession } from "@/lib/auth/session";
import { requestProjectBackend, type BackendResult } from "@/lib/projects/backend";
import {
  isCanonicalUuid,
  parseProjectDetailResponse,
  type ProjectDetailResponse,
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

const ALLOWED_METHODS = "GET, PATCH, DELETE";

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

function mapResult<T>(result: BackendResult<T>): Response {
  if (result.status === "ok") return Response.json(result.data, { status: result.statusCode || 200, headers: PROJECT_HEADERS });
  if (result.status === "deleted") return new Response(null, { status: 204, headers: PROJECT_HEADERS });
  if (result.status === "unauthenticated") {
    return errorResponse(401, "UNAUTHENTICATED", "Sign in required.", true, { "WWW-Authenticate": "Bearer" });
  }
  if (result.status === "error") {
    return errorResponse(result.statusCode, result.error.code, result.error.message, result.error.recoverable);
  }
  return errorResponse(503, "SERVICE_UNAVAILABLE", "Project service is temporarily unavailable.", true);
}

function validateUpdateBody(body: Record<string, unknown>): string | null {
  if (!hasOnlyKeys(body, ["name", "description", "status"])) {
    return "Only name, description and status are accepted.";
  }
  if (Object.keys(body).length === 0) return "Send at least one project field.";
  const { name, description, status } = body;
  if (name !== undefined) {
    if (typeof name !== "string" || name.length < 1 || name.length > 120 || !name.trim() || hasControl(name)) {
      return "Enter a project name between 1 and 120 characters.";
    }
  }
  if (description !== undefined && description !== null) {
    if (typeof description !== "string" || description.length > 2000 || hasControl(description, true)) {
      return "Description must be 2000 characters or fewer.";
    }
  }
  if (status !== undefined && status !== "active" && status !== "archived") {
    return "Status must be active or archived.";
  }
  return null;
}

type Context = { params: Promise<{ projectId: string }> };

async function projectIdFrom(context: Context): Promise<string | null> {
  const { projectId } = await context.params;
  return isCanonicalUuid(projectId) ? projectId : null;
}

export async function GET(request: Request, context: Context): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;
  if (hasQuery(request) || (await hasRequestBody(request))) return invalid();
  const projectId = await projectIdFrom(context);
  if (!projectId) return errorResponse(404, "NOT_FOUND", "Resource not found.", false);
  const result = await requestProjectBackend<ProjectDetailResponse>(
    auth.accessToken,
    "GET",
    `/projects/${projectId}`,
    { validate: parseProjectDetailResponse },
  );
  return mapResult(result);
}

export async function PATCH(request: Request, context: Context): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;
  if (!isSameOrigin(request)) return errorResponse(403, "FORBIDDEN", "Request origin is not allowed.", false);
  if (hasQuery(request)) return invalid();
  const projectId = await projectIdFrom(context);
  if (!projectId) return errorResponse(404, "NOT_FOUND", "Resource not found.", false);
  const body = await readJsonObject(request);
  if (!body.ok) return errorResponse(body.status, body.code, body.message, true);
  const problem = validateUpdateBody(body.value);
  if (problem) return invalid(problem);
  const result = await requestProjectBackend<ProjectDetailResponse>(
    auth.accessToken,
    "PATCH",
    `/projects/${projectId}`,
    { body: body.value, validate: parseProjectDetailResponse },
  );
  return mapResult(result);
}

export async function DELETE(request: Request, context: Context): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;
  if (!isSameOrigin(request)) return errorResponse(403, "FORBIDDEN", "Request origin is not allowed.", false);
  if (hasQuery(request) || (await hasRequestBody(request))) return invalid();
  const projectId = await projectIdFrom(context);
  if (!projectId) return errorResponse(404, "NOT_FOUND", "Resource not found.", false);
  const result = await requestProjectBackend<never>(
    auth.accessToken,
    "DELETE",
    `/projects/${projectId}`,
    { validate: () => null },
  );
  if (result.status === "deleted") return new Response(null, { status: 204, headers: PROJECT_HEADERS });
  return mapResult(result);
}

export function POST() {
  return methodNotAllowed(ALLOWED_METHODS);
}

export { POST as PUT, POST as OPTIONS, POST as HEAD };

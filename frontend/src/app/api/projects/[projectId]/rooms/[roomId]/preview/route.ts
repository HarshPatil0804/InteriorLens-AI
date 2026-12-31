// Authenticated room photograph preview BFF (DATA_CONTRACTS §4, Room 2.2.0).
// Private bytes are streamed from the fixed local FastAPI origin with no shared
// or Next.js cache. Browser code never receives the Supabase access token.
import { getVerifiedSession } from "@/lib/auth/session";
import { isCanonicalUuid } from "@/lib/projects/contract";
import {
  PROJECT_HEADERS,
  errorResponse,
  hasQuery,
  hasRequestBody,
  methodNotAllowed,
} from "@/lib/projects/http";
import {
  requestRoomPreviewBackend,
  type RoomPreviewBackendResult,
} from "@/lib/rooms/backend";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const fetchCache = "force-no-store";

const ALLOWED_METHODS = "GET";

type Context = { params: Promise<{ projectId: string; roomId: string }> };
type SessionResult = { ok: true; accessToken: string } | { ok: false; response: Response };

function invalid(message = "Request is not valid."): Response {
  return errorResponse(400, "INVALID_REQUEST", message, true);
}

async function requireSession(request: Request): Promise<SessionResult> {
  const session = await getVerifiedSession({ secure: new URL(request.url).protocol === "https:" });
  if (session.status === "unavailable") {
    return {
      ok: false,
      response: errorResponse(503, "SERVICE_UNAVAILABLE", "Project service is temporarily unavailable.", true),
    };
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

function mapResult(result: RoomPreviewBackendResult): Response {
  if (result.status === "ok") {
    return new Response(result.data as unknown as BodyInit, {
      status: 200,
      headers: {
        ...PROJECT_HEADERS,
        "Content-Type": "image/jpeg",
        "Content-Length": String(result.data.length),
      },
    });
  }
  if (result.status === "unauthenticated") {
    return errorResponse(401, "UNAUTHENTICATED", "Sign in required.", true, {
      "WWW-Authenticate": "Bearer",
    });
  }
  if (result.status === "error") {
    return errorResponse(result.statusCode, result.error.code, result.error.message, result.error.recoverable);
  }
  return errorResponse(503, "SERVICE_UNAVAILABLE", "Project service is temporarily unavailable.", true);
}

export async function GET(request: Request, context: Context): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;
  if (hasQuery(request)) return invalid();
  if (await hasRequestBody(request)) return invalid();
  const { projectId, roomId } = await context.params;
  if (!isCanonicalUuid(projectId) || !isCanonicalUuid(roomId)) {
    return errorResponse(404, "NOT_FOUND", "Resource not found.", false);
  }
  const result = await requestRoomPreviewBackend(auth.accessToken, projectId, roomId);
  return mapResult(result);
}

export function POST() {
  return methodNotAllowed(ALLOWED_METHODS);
}

export { POST as PUT, POST as PATCH, POST as DELETE, POST as OPTIONS, POST as HEAD };

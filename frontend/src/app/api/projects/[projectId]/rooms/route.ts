// Authenticated streaming room upload BFF (DATA_CONTRACTS §4, Room 2.2.0).
// The browser never receives the Supabase access token and the multipart body
// is forwarded as a stream; the fixed FastAPI origin enforces byte limits.
import { getVerifiedSession } from "@/lib/auth/session";
import { isCanonicalUuid } from "@/lib/projects/contract";
import {
  PROJECT_HEADERS,
  errorResponse,
  hasQuery,
  isSameOrigin,
  methodNotAllowed,
} from "@/lib/projects/http";
import {
  requestRoomUploadBackend,
  type RoomBackendResult,
} from "@/lib/rooms/backend";
import {
  MAX_UPLOAD_REQUEST_BYTES,
  parseUploadRoomResponse,
  type UploadRoomResponse,
} from "@/lib/rooms/contract";

export const dynamic = "force-dynamic";

const ALLOWED_METHODS = "POST";
const BOUNDARY = /^[A-Za-z0-9'()+_,\-./:=? ]{1,70}$/;
const CONTENT_LENGTH = /^[0-9]{1,18}$/;

type Context = { params: Promise<{ projectId: string }> };
type SessionResult = { ok: true; accessToken: string } | { ok: false; response: Response };

function invalid(message = "Request is not valid."): Response {
  return errorResponse(400, "INVALID_REQUEST", message, true);
}

function multipartContentType(request: Request): string | null {
  const raw = request.headers.get("content-type");
  if (!raw || raw.includes(",")) return null;
  const parts = raw.split(";");
  if (parts[0].trim().toLowerCase() !== "multipart/form-data") return null;
  let boundary: string | null = null;
  for (const rawParameter of parts.slice(1)) {
    const separator = rawParameter.indexOf("=");
    if (separator < 0) return null;
    const key = rawParameter.slice(0, separator).trim().toLowerCase();
    if (key !== "boundary" || boundary !== null) return null;
    let value = rawParameter.slice(separator + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
      value = value.slice(1, -1);
    }
    if (!BOUNDARY.test(value) || value.endsWith(" ")) return null;
    boundary = value;
  }
  return boundary === null ? null : raw;
}

type LengthResult = { ok: true; length: number | null } | { ok: false; response: Response };

function declaredContentLength(request: Request): LengthResult {
  const raw = request.headers.get("content-length");
  if (raw === null) return { ok: true, length: null };
  if (!CONTENT_LENGTH.test(raw)) return { ok: false, response: invalid() };
  const length = Number(raw);
  if (!Number.isSafeInteger(length)) return { ok: false, response: invalid() };
  if (length > MAX_UPLOAD_REQUEST_BYTES) {
    return {
      ok: false,
      response: errorResponse(413, "FILE_TOO_LARGE", "The upload request is larger than the allowed limit.", true),
    };
  }
  return { ok: true, length };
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

function mapResult(result: RoomBackendResult<UploadRoomResponse>): Response {
  if (result.status === "ok") {
    return Response.json(result.data, { status: 201, headers: PROJECT_HEADERS });
  }
  if (result.status === "unauthenticated") {
    return errorResponse(401, "UNAUTHENTICATED", "Sign in required.", true, { "WWW-Authenticate": "Bearer" });
  }
  if (result.status === "error") {
    return errorResponse(result.statusCode, result.error.code, result.error.message, result.error.recoverable);
  }
  return errorResponse(503, "SERVICE_UNAVAILABLE", "Project service is temporarily unavailable.", true);
}

export async function POST(request: Request, context: Context): Promise<Response> {
  const auth = await requireSession(request);
  if (!auth.ok) return auth.response;
  if (!isSameOrigin(request)) return errorResponse(403, "FORBIDDEN", "Request origin is not allowed.", false);
  if (hasQuery(request)) return invalid();
  const { projectId } = await context.params;
  if (!isCanonicalUuid(projectId)) return errorResponse(404, "NOT_FOUND", "Resource not found.", false);
  const contentType = multipartContentType(request);
  if (contentType === null) {
    return errorResponse(415, "UNSUPPORTED_MEDIA_TYPE", "Use multipart/form-data with a valid boundary.", true);
  }
  const declared = declaredContentLength(request);
  if (!declared.ok) return declared.response;
  const body = request.body;
  if (!body) return invalid("Send a room name and one image file.");
  const result = await requestRoomUploadBackend<UploadRoomResponse>(
    auth.accessToken,
    projectId,
    {
      contentType,
      body,
      contentLength: declared.length,
      validate: parseUploadRoomResponse,
    },
  );
  return mapResult(result);
}

export function GET() {
  return methodNotAllowed(ALLOWED_METHODS);
}

export { GET as PUT, GET as PATCH, GET as DELETE, GET as OPTIONS, GET as HEAD };

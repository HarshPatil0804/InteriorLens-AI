"""Room contract 2.2.0: upload and authorized preview retrieval.

Room 2.2.0 adds the independent preview operation. The existing upload
operation keeps its shape and still accepts Room 2.1.0 clients, so the MINOR
release does not break existing consumers. Old clients receive their requested
2.1.0 response version; updated clients use 2.2.0.
"""

from __future__ import annotations

import re
from functools import partial
from typing import Any
from uuid import uuid4

import anyio
from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

from .auth.supabase import VerifiedIdentity
from .authz.access import get_project, get_room
from .authz.context import OwnerContext
from .authz.errors import AuthorizationError, UnauthenticatedError
from .db.session import Database
from .images.errors import DecoderBusy, InsufficientMemory, UploadError, WorkerFailed
from .images.limits import LIMITS, MAX_PREVIEW_BYTES
from .images.multipart import (
    check_content_length,
    parse_multipart_content_type,
    parse_room_multipart,
)
from .images.service import DecoderService, RoomUploadOutcome, scan_metadata_free_jpeg
from .schemas import (
    RoomErrorResponse,
    RoomFileRef,
    RoomResponse,
    UploadRoomResponse,
)
from .storage.errors import StorageError
from .storage.service import PrivateStorage, StorageArea

VERSION = "2.2.0"
UPLOAD_VERSIONS = frozenset({"2.1.0", "2.2.0"})
UPLOAD_METHODS = "POST"
PREVIEW_METHODS = "GET"
_ROOM_COLLECTION_PATH = re.compile(r"/projects/[^/]+/rooms")
_ROOM_PREVIEW_PATH = re.compile(r"/projects/[^/]+/rooms/[^/]+/preview")
_ROOM_PATH = re.compile(r"/projects/[^/]+/rooms(?:/.*)?")


def _base_headers(version: str = VERSION, *, cache_control: str = "no-store") -> dict[str, str]:
    return {
        "Cache-Control": cache_control,
        "Contract-Version": version,
        "Pragma": "no-cache",
        "Vary": "Authorization",
    }


def _preview_headers(version: str = VERSION, *, size: int) -> dict[str, str]:
    return {
        "Cache-Control": "private, no-store",
        "Content-Length": str(size),
        "Content-Type": "image/jpeg",
        "Contract-Version": version,
        "Expires": "0",
        "Pragma": "no-cache",
        "Vary": "Authorization",
        "X-Content-Type-Options": "nosniff",
    }


def _error(
    status_code: int,
    code: str,
    message: str,
    *,
    recoverable: bool,
    version: str = VERSION,
    cache_control: str = "no-store",
    extra_headers: dict[str, str] | None = None,
) -> JSONResponse:
    payload = RoomErrorResponse.model_validate(
        {
            "error": {
                "code": code,
                "message": message,
                "correlationId": uuid4().hex,
                "recoverable": recoverable,
            }
        }
    )
    headers = _base_headers(version, cache_control=cache_control)
    if status_code == 401:
        headers["WWW-Authenticate"] = "Bearer"
    if extra_headers:
        headers.update(extra_headers)
    return JSONResponse(payload.model_dump(mode="json"), status_code=status_code, headers=headers)


def room_not_found(
    version: str = VERSION, *, cache_control: str = "no-store"
) -> JSONResponse:
    return _error(
        404,
        "NOT_FOUND",
        "Resource not found.",
        recoverable=False,
        version=version,
        cache_control=cache_control,
    )


def room_method_not_allowed(
    allow: str, version: str = VERSION, *, cache_control: str = "no-store"
) -> JSONResponse:
    return _error(
        405,
        "METHOD_NOT_ALLOWED",
        f"Use {allow.replace(', ', ' or ')}.",
        recoverable=True,
        version=version,
        cache_control=cache_control,
        extra_headers={"Allow": allow},
    )


def is_room_collection_path(path: str) -> bool:
    return _ROOM_COLLECTION_PATH.fullmatch(path) is not None


def is_room_preview_path(path: str) -> bool:
    return _ROOM_PREVIEW_PATH.fullmatch(path) is not None


def is_room_path(path: str) -> bool:
    return _ROOM_PATH.fullmatch(path) is not None


def room_response_version(request: Request) -> str:
    """Echo the accepted upload version; preview and invalid requests use 2.2.0."""
    if is_room_preview_path(request.url.path):
        return VERSION
    values = request.headers.getlist("contract-version")
    if len(values) == 1 and values[0] in UPLOAD_VERSIONS:
        return values[0]
    return VERSION


def _authorization_error(
    exc: AuthorizationError, *, version: str = VERSION, cache_control: str = "no-store"
) -> JSONResponse:
    code = exc.code if exc.code in {
        "UNAUTHENTICATED", "NOT_FOUND", "INVALID_REQUEST", "UNSUPPORTED_MEDIA_TYPE",
    } else "INTERNAL_ERROR"
    message = exc.message if code != "UNSUPPORTED_MEDIA_TYPE" else "Use multipart/form-data."
    return _error(
        exc.status_code,
        code,
        message,
        recoverable=exc.recoverable,
        version=version,
        cache_control=cache_control,
    )


def _owner(request: Request) -> OwnerContext:
    authenticator = getattr(request.app.state, "authenticator", None)
    if authenticator is None:
        raise UnauthenticatedError()
    identify = getattr(authenticator, "identify", None)
    if callable(identify):
        identity = identify(request)
        if isinstance(identity, VerifiedIdentity):
            return identity.owner
        if isinstance(identity, OwnerContext):
            return identity
        raise UnauthenticatedError()
    owner = authenticator.authenticate(request)
    if isinstance(owner, OwnerContext):
        return owner
    raise UnauthenticatedError()


def _check_upload_version(request: Request) -> str:
    values = request.headers.getlist("contract-version")
    if len(values) != 1 or values[0] not in UPLOAD_VERSIONS:
        raise UploadError(400, "INVALID_REQUEST", "Invalid request.", recoverable=True)
    return values[0]


def _check_preview_version(request: Request) -> None:
    if request.headers.getlist("contract-version") != [VERSION]:
        raise UploadError(400, "INVALID_REQUEST", "Invalid request.", recoverable=True)


def _reject_query(request: Request) -> None:
    if request.scope.get("query_string"):
        raise UploadError(400, "INVALID_REQUEST", "Invalid request.", recoverable=True)


async def _reject_nonempty_body(request: Request) -> None:
    async for chunk in request.stream():
        if chunk:
            raise UploadError(400, "INVALID_REQUEST", "Invalid request.", recoverable=True)


def _service(request: Request) -> DecoderService:
    service = getattr(request.app.state, "decoder_service", None)
    if not isinstance(service, DecoderService):
        raise RuntimeError("Decoder service is not configured.")
    return service


def _storage(request: Request) -> PrivateStorage:
    service = _service(request)
    return service.storage


def _response(outcome: RoomUploadOutcome) -> UploadRoomResponse:
    return UploadRoomResponse(
        room=RoomResponse(
            id=outcome.id,
            projectId=outcome.project_id,
            name=outcome.name,
            originalImage=RoomFileRef(
                fileId=outcome.original_file_id,
                mimeType=outcome.original_mime_type,
                sizeBytes=outcome.original_size_bytes,
                sha256=outcome.original_sha256,
                uploadedAt=outcome.created_at,
            ),
            originalImageHash=outcome.original_sha256,
            sourceWidth=outcome.source_width,
            sourceHeight=outcome.source_height,
            orientedSha256=outcome.oriented_sha256,
            width=outcome.width,
            height=outcome.height,
            createdAt=outcome.created_at,
            updatedAt=outcome.updated_at,
            status="ready" if outcome.status == "ready" else "processing",
        )
    )


async def upload_room_route(request: Request, projectId: str) -> Response:
    version = room_response_version(request)
    try:
        try:
            owner = _owner(request)
        except Exception:
            return _error(401, "UNAUTHENTICATED", "Authentication is required.", recoverable=True, version=version)

        version = _check_upload_version(request)
        _reject_query(request)

        database = getattr(request.app.state, "database", None)
        if not isinstance(database, Database):
            raise RuntimeError("Database is not configured.")
        service = _service(request)

        # Authorize the parent project before reading a single body byte.
        with database.transaction() as session:
            get_project(session, owner, projectId)

        boundary = parse_multipart_content_type(request.headers.getlist("content-type"))
        if boundary is None:
            return _error(
                415, "UNSUPPORTED_MEDIA_TYPE",
                "Use multipart/form-data with a valid boundary.",
                recoverable=True, version=version,
            )
        check_content_length(request.headers.getlist("content-length"), service.limits)

        try:
            service.try_acquire()
        except DecoderBusy:
            return _error(
                503, "SERVICE_UNAVAILABLE",
                "A photograph is already being processed. Try again shortly.",
                recoverable=True, version=version,
                extra_headers={"Retry-After": "1"},
            )

        token: str | None = None
        try:
            try:
                service.check_headroom()
            except InsufficientMemory:
                return _error(
                    503, "SERVICE_UNAVAILABLE",
                    "The server does not have enough free memory to process a photograph. Try again shortly.",
                    recoverable=True, version=version,
                    extra_headers={"Retry-After": "1"},
                )
            token, staging_dir = service.storage.create_staging_directory(projectId)
            target = staging_dir / "original.bin"
            try:
                upload = await parse_room_multipart(
                    request,
                    target=target,
                    boundary=boundary,
                    limits=service.limits,
                )
            except UploadError:
                raise
            except Exception:
                raise UploadError(
                    400, "INVALID_REQUEST", "The upload request is not valid.", recoverable=True
                ) from None

            try:
                outcome = await anyio.to_thread.run_sync(
                    service.process_staged, owner, projectId, upload, staging_dir
                )
            except InsufficientMemory:
                return _error(
                    503, "SERVICE_UNAVAILABLE",
                    "The server does not have enough free memory to process a photograph. Try again shortly.",
                    recoverable=True, version=version,
                    extra_headers={"Retry-After": "1"},
                )
            payload = _response(outcome)
            return JSONResponse(
                payload.model_dump(mode="json", exclude_none=True),
                status_code=201,
                headers=_base_headers(version),
            )
        finally:
            if token is not None:
                try:
                    service.storage.remove_staging(projectId, token)
                except Exception:
                    pass
            service.release()
    except UploadError as exc:
        return _error(
            exc.status_code, exc.code, exc.message, recoverable=exc.recoverable, version=version
        )
    except AuthorizationError as exc:
        return _authorization_error(exc, version=version)
    except WorkerFailed:
        return _error(500, "INTERNAL_ERROR", "Request failed. Retry later.", recoverable=False, version=version)
    except Exception:
        return _error(500, "INTERNAL_ERROR", "Request failed. Retry later.", recoverable=False, version=version)


PREVIEW_CACHE_CONTROL = "private, no-store"


async def preview_room_route(request: Request, projectId: str, roomId: str) -> Response:
    """Return only the sanitized working JPEG preview for the verified owner."""
    try:
        try:
            owner = _owner(request)
        except Exception:
            return _error(
                401,
                "UNAUTHENTICATED",
                "Authentication is required.",
                recoverable=True,
                cache_control=PREVIEW_CACHE_CONTROL,
            )

        _check_preview_version(request)
        _reject_query(request)
        await _reject_nonempty_body(request)

        database = getattr(request.app.state, "database", None)
        if not isinstance(database, Database):
            raise RuntimeError("Database is not configured.")
        storage = _storage(request)

        with database.transaction() as session:
            room = get_room(session, owner, projectId, roomId)
            if room.status != "ready" or not room.oriented_file_id or not room.oriented_sha256:
                return room_not_found(cache_control=PREVIEW_CACHE_CONTROL)
            authorized_project_id = room.project_id
            file_id = room.oriented_file_id
            expected_sha256 = room.oriented_sha256

        try:
            data = await anyio.to_thread.run_sync(
                partial(
                    storage.read_object,
                    authorized_project_id,
                    StorageArea.WORKING,
                    file_id,
                    expected_sha256=expected_sha256,
                    max_bytes=MAX_PREVIEW_BYTES,
                )
            )
        except StorageError:
            return room_not_found(cache_control=PREVIEW_CACHE_CONTROL)

        if not data or len(data) > MAX_PREVIEW_BYTES or not scan_metadata_free_jpeg(data):
            return room_not_found(cache_control=PREVIEW_CACHE_CONTROL)

        # Recheck access and exact lineage after disk I/O so deleted or changed
        # rooms do not return bytes even if deletion raced with the read.
        with database.transaction() as session:
            current = get_room(session, owner, projectId, roomId)
            if (
                current.status != "ready"
                or current.project_id != authorized_project_id
                or current.oriented_file_id != file_id
                or current.oriented_sha256 != expected_sha256
            ):
                return room_not_found(cache_control=PREVIEW_CACHE_CONTROL)

        return Response(
            content=data,
            status_code=200,
            media_type="image/jpeg",
            headers=_preview_headers(size=len(data)),
        )
    except UploadError as exc:
        return _error(
            exc.status_code,
            exc.code,
            exc.message,
            recoverable=exc.recoverable,
            cache_control=PREVIEW_CACHE_CONTROL,
        )
    except AuthorizationError as exc:
        return _authorization_error(exc, cache_control=PREVIEW_CACHE_CONTROL)
    except Exception:
        return _error(
            500,
            "INTERNAL_ERROR",
            "Request failed. Retry later.",
            recoverable=False,
            cache_control=PREVIEW_CACHE_CONTROL,
        )


def register_rooms(
    app: FastAPI,
    database: Database,
    storage: PrivateStorage,
    service: DecoderService | None = None,
) -> None:
    storage.cleanup_all_staging()
    app.state.decoder_service = service or DecoderService(storage, database, limits=LIMITS)
    app.add_api_route(
        "/projects/{projectId}/rooms",
        upload_room_route,
        methods=["POST"],
        response_model=UploadRoomResponse,
        status_code=201,
        responses={
            status: {"model": RoomErrorResponse}
            for status in (400, 401, 404, 405, 413, 415, 500, 503)
        },
        openapi_extra={
            "parameters": [{
                "name": "Contract-Version",
                "in": "header",
                "required": True,
                "schema": {"type": "string", "enum": sorted(UPLOAD_VERSIONS)},
            }]
        },
    )
    app.add_api_route(
        "/projects/{projectId}/rooms/{roomId}/preview",
        preview_room_route,
        methods=["GET"],
        response_class=Response,
        status_code=200,
        responses={
            200: {"content": {"image/jpeg": {}}},
            **{
                status: {"model": RoomErrorResponse}
                for status in (400, 401, 404, 405, 500)
            },
        },
        openapi_extra={
            "parameters": [{
                "name": "Contract-Version",
                "in": "header",
                "required": True,
                "schema": {"type": "string", "enum": [VERSION]},
            }]
        },
    )

"""Public liveness probe. No readiness checks."""

from fastapi import FastAPI, Request, Response
from fastapi.exception_handlers import http_exception_handler
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException
from starlette.responses import PlainTextResponse

from .auth_api import method_not_allowed as auth_method_not_allowed
from .projects_api import (
    is_project_path,
    method_not_allowed as project_method_not_allowed,
    project_allowed_methods,
    project_not_found,
)
from .rooms_api import (
    is_room_collection_path,
    is_room_path,
    is_room_preview_path,
    room_method_not_allowed,
    room_not_found,
    room_response_version,
)
from .schemas import ApiError, HealthResponse, ProbeError

VERSION = "2.1.0"
HEADERS = {"Cache-Control": "no-store", "Contract-Version": VERSION}
ERRORS = {
    400: ("INVALID_REQUEST", "Send GET without body or query and use version 2.1.0."),
    405: ("METHOD_NOT_ALLOWED", "Use GET."),
    500: ("INTERNAL_ERROR", "Probe failed. Retry later."),
}


def failure(status: int) -> JSONResponse:
    code, message = ERRORS[status]
    payload = ApiError(error=ProbeError(code=code, message=message, recoverable=True))
    headers = HEADERS | ({"Allow": "GET"} if status == 405 else {})
    return JSONResponse(payload.model_dump(), status_code=status, headers=headers)


async def method_error(request: Request, exc: HTTPException) -> Response:
    if request.url.path == "/health":
        return failure(405)
    if request.url.path == "/auth/me":
        return auth_method_not_allowed()
    if is_room_preview_path(request.url.path):
        return room_method_not_allowed(
            "GET", room_response_version(request), cache_control="private, no-store"
        )
    if is_room_collection_path(request.url.path):
        return room_method_not_allowed("POST", room_response_version(request))
    if is_room_path(request.url.path):
        return room_not_found(
            room_response_version(request),
            cache_control="private, no-store" if is_room_preview_path(request.url.path) else "no-store",
        )
    allowed = project_allowed_methods(request.url.path)
    if allowed is not None:
        return project_method_not_allowed(allowed)
    return PlainTextResponse("Method not allowed", 405, headers=exc.headers)


async def not_found_error(request: Request, exc: HTTPException) -> Response:
    if is_room_path(request.url.path):
        return room_not_found(
            room_response_version(request),
            cache_control="private, no-store" if is_room_preview_path(request.url.path) else "no-store",
        )
    if is_project_path(request.url.path):
        return project_not_found()
    return await http_exception_handler(request, exc)


async def project_path_middleware(request: Request, call_next):
    """Return the canonical 404 for unsupported paths under /projects before routing redirects."""
    if is_project_path(request.url.path) and project_allowed_methods(request.url.path) is None:
        if is_room_path(request.url.path):
            return room_not_found(
                room_response_version(request),
                cache_control="private, no-store" if is_room_preview_path(request.url.path) else "no-store",
            )
        return project_not_found()
    return await call_next(request)


def liveness() -> HealthResponse:
    return HealthResponse(status="ok")


async def health(request: Request, response: Response) -> HealthResponse | JSONResponse:
    try:
        versions = request.headers.getlist("contract-version")
        if request.scope["query_string"] or (versions and versions != [VERSION]):
            return failure(400)
        # Reject on the first nonempty chunk without buffering a request body.
        async for chunk in request.stream():
            if chunk:
                return failure(400)
        response.headers.update(HEADERS)
        return liveness()
    except Exception:
        # Do not propagate request data or exception diagnostics to server logs.
        return failure(500)


def register_health(app: FastAPI) -> None:
    # Build response validators during construction, not on the first probe.
    app.add_api_route(
        "/health", health, methods=["GET"],
        response_model=HealthResponse,
        responses={status: {"model": ApiError} for status in ERRORS},
        openapi_extra={
            "parameters": [{
                "name": "Contract-Version", "in": "header", "required": False,
                "schema": {"type": "string", "enum": [VERSION]},
            }]
        },
    )

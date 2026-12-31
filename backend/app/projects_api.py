"""Authenticated project lifecycle API: Phase 03B.2, contract version 3.0.0.

Implements the DATA_CONTRACTS.md section 3.2 project operations plus room
summaries inside GetProjectResponse. Room upload, masks, variants, catalogue
and rendering routes are not part of this phase and stay closed.
"""

from __future__ import annotations

import json
import re
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .auth.supabase import VerifiedIdentity
from .authz.access import (
    count_projects,
    create_project,
    delete_project,
    get_project,
    list_projects,
    list_rooms,
    update_project,
)
from .authz.context import OwnerContext
from .authz.errors import (
    AuthorizationError,
    InvalidInputError,
    UnauthenticatedError,
    UnsupportedMediaTypeError,
)
from .db.models import Project, Room
from .db.session import Database
from .schemas import (
    CreateProjectResponse,
    GetProjectResponse,
    ListProjectsResponse,
    ProjectMetadataResponse,
    ProjectResponse,
    ProjectRoomSummary,
    ResourceErrorResponse,
)

VERSION = "3.0.0"
MAX_BODY_BYTES = 65_536
MAX_PAGE = 1_000_000
DEFAULT_PAGE_SIZE = 20
_MAX_PAGE_SIZE = 100
_ALLOWED_METHODS = "GET, POST"
_ITEM_ALLOWED_METHODS = "GET, PATCH, DELETE"
_LIST_QUERY_KEYS = frozenset({"page", "pageSize", "search", "status", "sortBy", "sortOrder"})
_SORT_FIELDS = {"createdAt": "created_at", "updatedAt": "updated_at", "name": "name"}
_PROJECT_STATUSES = ("active", "archived", "deleted")
_INTEGER = re.compile(r"[1-9][0-9]*")


def _base_headers() -> dict[str, str]:
    return {
        "Cache-Control": "no-store",
        "Contract-Version": VERSION,
        "Pragma": "no-cache",
        "Vary": "Authorization",
    }


def _error_response(
    code: str,
    message: str,
    status_code: int,
    *,
    recoverable: bool,
    allow: str | None = None,
) -> JSONResponse:
    payload = {
        "error": {
            "code": code,
            "message": message,
            "correlationId": uuid4().hex,
            "recoverable": recoverable,
        }
    }
    headers = _base_headers()
    if status_code == 401:
        headers["WWW-Authenticate"] = "Bearer"
    if allow is not None:
        headers["Allow"] = allow
    return JSONResponse(payload, status_code=status_code, headers=headers)


def _authorization_error(exc: AuthorizationError, *, allow: str | None = None) -> JSONResponse:
    payload = exc.to_payload(uuid4().hex)
    headers = _base_headers()
    if exc.status_code == 401:
        headers["WWW-Authenticate"] = "Bearer"
    if allow is not None:
        headers["Allow"] = allow
    return JSONResponse(payload, status_code=exc.status_code, headers=headers)


def _internal_error() -> JSONResponse:
    return _error_response(
        "INTERNAL_ERROR", "Request failed. Retry later.", 500, recoverable=False
    )


def method_not_allowed(allow: str) -> JSONResponse:
    """Return the contract 405 envelope for a project route."""
    return _error_response(
        "METHOD_NOT_ALLOWED", f"Use {allow.replace(', ', ' or ')}.", 405,
        recoverable=True, allow=allow,
    )


def project_allowed_methods(path: str) -> str | None:
    """Return allowed methods for a registered project path, else None."""
    if path == "/projects":
        return _ALLOWED_METHODS
    if re.fullmatch(r"/projects/[^/]+", path) is not None:
        return _ITEM_ALLOWED_METHODS
    if re.fullmatch(r"/projects/[^/]+/rooms", path) is not None:
        return "POST"
    if re.fullmatch(r"/projects/[^/]+/rooms/[^/]+/preview", path) is not None:
        return "GET"
    return None


def is_project_path(path: str) -> bool:
    """Return True for any path inside the project API namespace."""
    return path == "/projects" or path.startswith("/projects/")


def project_not_found() -> JSONResponse:
    """Return the contract 404 envelope for unmatched project API paths."""
    return _error_response("NOT_FOUND", "Resource not found.", 404, recoverable=False)


def _ok(payload: Any, status_code: int = 200) -> JSONResponse:
    return JSONResponse(
        payload.model_dump(mode="json", exclude_none=True),
        status_code=status_code,
        headers=_base_headers(),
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


def _check_version(request: Request) -> None:
    if request.headers.getlist("contract-version") != [VERSION]:
        raise InvalidInputError()


def _reject_query(request: Request) -> None:
    if request.scope.get("query_string"):
        raise InvalidInputError()


async def _reject_body(request: Request) -> None:
    async for chunk in request.stream():
        if chunk:
            raise InvalidInputError()


def _require_json_content_type(request: Request) -> None:
    values = request.headers.getlist("content-type")
    if len(values) != 1:
        raise UnsupportedMediaTypeError()
    parts = values[0].split(";")
    if parts[0].strip().lower() != "application/json":
        raise UnsupportedMediaTypeError()
    for parameter in parts[1:]:
        name, separator, value = parameter.partition("=")
        if not separator or name.strip().lower() != "charset":
            raise UnsupportedMediaTypeError()
        if value.strip().strip('"').lower() not in ("utf-8", "utf8"):
            raise UnsupportedMediaTypeError()


async def _json_object(request: Request) -> dict[str, Any]:
    chunks: list[bytes] = []
    total = 0
    async for chunk in request.stream():
        total += len(chunk)
        if total > MAX_BODY_BYTES:
            raise InvalidInputError()
        if chunk:
            chunks.append(chunk)
    raw = b"".join(chunks)
    if not raw:
        raise InvalidInputError()
    _require_json_content_type(request)
    try:
        text = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise InvalidInputError() from None

    def _reject_constant(_value: str) -> Any:
        raise ValueError("non-finite number")

    def _unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        result: dict[str, Any] = {}
        for key, value in pairs:
            if key in result:
                raise ValueError("duplicate key")
            result[key] = value
        return result

    try:
        data = json.loads(text, parse_constant=_reject_constant, object_pairs_hook=_unique_object)
    except (ValueError, json.JSONDecodeError):
        raise InvalidInputError() from None
    if not isinstance(data, dict):
        raise InvalidInputError()
    return data


def _bounded_int(raw: str, low: int, high: int) -> int:
    if _INTEGER.fullmatch(raw) is None:
        raise InvalidInputError()
    value = int(raw)
    if not low <= value <= high:
        raise InvalidInputError()
    return value


def _parse_list_query(request: Request) -> dict[str, Any]:
    seen: dict[str, str] = {}
    for key, value in request.query_params.multi_items():
        if key in seen or key not in _LIST_QUERY_KEYS:
            raise InvalidInputError()
        seen[key] = value
    page = _bounded_int(seen.get("page", "1"), 1, MAX_PAGE)
    page_size = _bounded_int(seen.get("pageSize", str(DEFAULT_PAGE_SIZE)), 1, _MAX_PAGE_SIZE)
    status = seen.get("status")
    if status is not None and status not in _PROJECT_STATUSES:
        raise InvalidInputError()
    sort_by = seen.get("sortBy", "createdAt")
    if sort_by not in _SORT_FIELDS:
        raise InvalidInputError()
    sort_order = seen.get("sortOrder", "desc")
    if sort_order not in ("asc", "desc"):
        raise InvalidInputError()
    search = seen.get("search")
    if search is not None and (
        len(search) > 200 or any(ord(char) < 32 or ord(char) == 127 for char in search)
    ):
        raise InvalidInputError()
    return {
        "page": page,
        "page_size": page_size,
        "status": status,
        "search": search,
        "sort_by": _SORT_FIELDS[sort_by],
        "sort_order": sort_order,
    }


def _project_model(project: Project, room_count: int) -> ProjectResponse:
    return ProjectResponse(
        id=project.id,
        name=project.name,
        description=project.description,
        createdAt=project.created_at,
        updatedAt=project.updated_at,
        createdBy=project.created_by,
        status=project.status,
        metadata=ProjectMetadataResponse(roomCount=room_count, variantCount=0, tags=[]),
    )


def _room_summaries(rooms: list[Room]) -> list[ProjectRoomSummary]:
    return [ProjectRoomSummary(id=room.id, name=room.name, status=room.status) for room in rooms]


def _room_counts(session: Session, project_ids: list[str]) -> dict[str, int]:
    if not project_ids:
        return {}
    rows = session.execute(
        select(Room.project_id, func.count())
        .where(Room.project_id.in_(project_ids))
        .group_by(Room.project_id)
    ).all()
    return {project_id: count for project_id, count in rows}


def _database(request: Request) -> Database:
    database = getattr(request.app.state, "database", None)
    if not isinstance(database, Database):
        raise RuntimeError("Database is not configured.")
    return database


async def _protected(
    request: Request, action: Callable[[OwnerContext], Awaitable[Response]]
) -> Response:
    try:
        owner = _owner(request)
    except Exception:
        return _authorization_error(UnauthenticatedError())
    try:
        _check_version(request)
        return await action(owner)
    except AuthorizationError as exc:
        return _authorization_error(exc)
    except Exception:
        return _internal_error()


async def create_project_route(request: Request) -> Response:
    async def action(owner: OwnerContext) -> Response:
        _reject_query(request)
        payload = await _json_object(request)
        with _database(request).transaction() as session:
            project = create_project(session, owner, payload)
            model = _project_model(project, 0)
        return _ok(CreateProjectResponse(project=model), status_code=201)

    return await _protected(request, action)


async def list_projects_route(request: Request) -> Response:
    async def action(owner: OwnerContext) -> Response:
        await _reject_body(request)
        options = _parse_list_query(request)
        with _database(request).transaction() as session:
            total = count_projects(
                session,
                owner,
                status=options["status"],
                search=options["search"],
            )
            offset = (options["page"] - 1) * options["page_size"]
            page_items = list_projects(
                session,
                owner,
                status=options["status"],
                search=options["search"],
                sort_by=options["sort_by"],
                sort_order=options["sort_order"],
                limit=options["page_size"],
                offset=offset,
            )
            counts = _room_counts(session, [project.id for project in page_items])
            payload = ListProjectsResponse(
                projects=[_project_model(project, counts.get(project.id, 0)) for project in page_items],
                total=total,
                page=options["page"],
                pageSize=options["page_size"],
            )
        return _ok(payload)

    return await _protected(request, action)


async def get_project_route(request: Request, projectId: str) -> Response:
    async def action(owner: OwnerContext) -> Response:
        _reject_query(request)
        await _reject_body(request)
        with _database(request).transaction() as session:
            project = get_project(session, owner, projectId)
            rooms = list_rooms(session, owner, projectId)
            payload = GetProjectResponse(
                project=_project_model(project, len(rooms)),
                rooms=_room_summaries(rooms),
                variants=[],
            )
        return _ok(payload)

    return await _protected(request, action)


async def patch_project_route(request: Request, projectId: str) -> Response:
    async def action(owner: OwnerContext) -> Response:
        _reject_query(request)
        payload = await _json_object(request)
        with _database(request).transaction() as session:
            project = update_project(session, owner, projectId, payload)
            rooms = list_rooms(session, owner, projectId)
            response = GetProjectResponse(
                project=_project_model(project, len(rooms)),
                rooms=_room_summaries(rooms),
                variants=[],
            )
        return _ok(response)

    return await _protected(request, action)


async def delete_project_route(request: Request, projectId: str) -> Response:
    async def action(owner: OwnerContext) -> Response:
        _reject_query(request)
        await _reject_body(request)
        with _database(request).transaction() as session:
            delete_project(session, owner, projectId)
        return Response(status_code=204, headers=_base_headers())

    return await _protected(request, action)


def _openapi_extra() -> dict[str, Any]:
    return {
        "parameters": [{
            "name": "Contract-Version",
            "in": "header",
            "required": True,
            "schema": {"type": "string", "enum": [VERSION]},
        }]
    }


def register_projects(app: FastAPI, database: Database) -> None:
    app.state.database = database
    common = {status: {"model": ResourceErrorResponse} for status in (400, 401, 404, 405, 500)}
    body_common = {**common, 415: {"model": ResourceErrorResponse}}
    app.add_api_route(
        "/projects", create_project_route, methods=["POST"],
        response_model=CreateProjectResponse, status_code=201,
        responses=body_common, openapi_extra=_openapi_extra(),
    )
    app.add_api_route(
        "/projects", list_projects_route, methods=["GET"],
        response_model=ListProjectsResponse,
        responses=common, openapi_extra=_openapi_extra(),
    )
    app.add_api_route(
        "/projects/{projectId}", get_project_route, methods=["GET"],
        response_model=GetProjectResponse,
        responses=common, openapi_extra=_openapi_extra(),
    )
    app.add_api_route(
        "/projects/{projectId}", patch_project_route, methods=["PATCH"],
        response_model=GetProjectResponse,
        responses=body_common, openapi_extra=_openapi_extra(),
    )
    app.add_api_route(
        "/projects/{projectId}", delete_project_route, methods=["DELETE"],
        status_code=204, responses=common, openapi_extra=_openapi_extra(),
    )

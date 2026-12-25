"""Authenticated identity HTTP boundary: GET /auth/me.

Contract version 2.3.0 is independent of GET /health (2.1.0), the frontend
connection snapshot (2.2.0) and protected operations (2.0.0).
"""

from __future__ import annotations

from uuid import uuid4

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse

from .auth.supabase import VerifiedIdentity
from .authz.context import Authenticator, OwnerContext
from .schemas import AuthErrorDetail, AuthErrorResponse, AuthMeResponse, AuthenticatedUser

VERSION = "2.3.0"
_ERRORS = {
    400: ("INVALID_REQUEST", "Send GET with Contract-Version 2.3.0 and no query or body."),
    401: ("UNAUTHENTICATED", "Authentication is required."),
    405: ("METHOD_NOT_ALLOWED", "Use GET."),
    500: ("INTERNAL_ERROR", "Request failed. Retry later."),
}


def _error(status: int, *, extra_headers: dict[str, str] | None = None) -> JSONResponse:
    code, message = _ERRORS[status]
    payload = AuthErrorResponse(
        error=AuthErrorDetail(
            code=code,
            message=message,
            correlationId=uuid4().hex,
            recoverable=status != 500,
        )
    )
    headers = {"Cache-Control": "no-store", "Contract-Version": VERSION, "Pragma": "no-cache"}
    if status == 405:
        headers["Allow"] = "GET"
    if extra_headers:
        headers.update(extra_headers)
    return JSONResponse(payload.model_dump(), status_code=status, headers=headers)


def method_not_allowed() -> JSONResponse:
    """Return the contract 405 envelope for /auth/me."""
    return _error(405)


def _identity(authenticator: Authenticator, request: Request) -> VerifiedIdentity | None:
    identify = getattr(authenticator, "identify", None)
    if callable(identify):
        identity = identify(request)
        if isinstance(identity, VerifiedIdentity):
            return identity
        return None
    owner = authenticator.authenticate(request)
    if isinstance(owner, OwnerContext):
        return VerifiedIdentity(owner=owner, email=None)
    return None


async def auth_me(request: Request, response: Response) -> Response:
    authenticator = getattr(request.app.state, "authenticator", None)
    try:
        identity = None if authenticator is None else _identity(authenticator, request)
    except Exception:
        identity = None
    if identity is None:
        return _error(401, extra_headers={"WWW-Authenticate": "Bearer"})
    try:
        versions = request.headers.getlist("contract-version")
        if versions != [VERSION] or request.scope.get("query_string"):
            return _error(400)
        async for chunk in request.stream():
            if chunk:
                return _error(400)
        response.headers.update(
            {"Cache-Control": "no-store", "Contract-Version": VERSION, "Pragma": "no-cache", "Vary": "Authorization"}
        )
        return AuthMeResponse(
            user=AuthenticatedUser(id=identity.owner.user_id, email=identity.email)
        )
    except Exception:
        return _error(500)


def register_auth(app: FastAPI, authenticator: Authenticator) -> None:
    app.state.authenticator = authenticator
    app.add_api_route(
        "/auth/me",
        auth_me,
        methods=["GET"],
        response_model=AuthMeResponse,
        responses={status: {"model": AuthErrorResponse} for status in _ERRORS},
        openapi_extra={
            "parameters": [{
                "name": "Contract-Version",
                "in": "header",
                "required": True,
                "schema": {"type": "string", "enum": [VERSION]},
            }]
        },
    )

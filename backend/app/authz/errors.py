"""Canonical authorization errors per DATA_CONTRACTS.md section 9 and ADR-002."""

from __future__ import annotations

from typing import Any


class AuthorizationError(Exception):
    """Base error with an HTTP status, machine code and safe message."""

    status_code: int = 500
    code: str = "INTERNAL_ERROR"
    recoverable: bool = False

    def __init__(self, message: str | None = None) -> None:
        self.message = message if message is not None else self.default_message
        super().__init__(self.message)

    default_message: str = "Request failed."

    def to_payload(self, correlation_id: str) -> dict[str, Any]:
        return {
            "error": {
                "code": self.code,
                "message": self.message,
                "correlationId": correlation_id,
                "recoverable": self.recoverable,
            }
        }


class UnauthenticatedError(AuthorizationError):
    status_code = 401
    code = "UNAUTHENTICATED"
    recoverable = True
    default_message = "Authentication is required."


class NotFoundError(AuthorizationError):
    """Missing and inaccessible private resources share this exact error."""

    status_code = 404
    code = "NOT_FOUND"
    recoverable = False
    default_message = "Resource not found."


class ForbiddenError(AuthorizationError):
    """Use only for a prohibited action on a resource the caller may see."""

    status_code = 403
    code = "FORBIDDEN"
    recoverable = False
    default_message = "Action is not allowed."


class InvalidInputError(AuthorizationError):
    status_code = 400
    code = "INVALID_REQUEST"
    recoverable = True
    default_message = "Invalid request."


class UnsupportedMediaTypeError(AuthorizationError):
    status_code = 415
    code = "UNSUPPORTED_MEDIA_TYPE"
    recoverable = True
    default_message = "Use application/json."

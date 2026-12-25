"""Trusted owner context. Supabase Auth verifies identity; unconfigured denies."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal, Protocol

from .errors import UnauthenticatedError

USER_ID_PATTERN = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.:@-]{0,127}")
IDENTITY_SOURCES = ("trusted-session", "test-identity")


@dataclass(frozen=True)
class OwnerContext:
    """The authenticated principal. Created only from trusted server-side input."""

    user_id: str
    identity_source: Literal["trusted-session", "test-identity"]

    def __post_init__(self) -> None:
        if not isinstance(self.user_id, str) or USER_ID_PATTERN.fullmatch(self.user_id) is None:
            raise ValueError("Invalid owner identifier.")
        if self.identity_source not in IDENTITY_SOURCES:
            raise ValueError("Invalid identity source.")


class Authenticator(Protocol):
    """Interface implemented by the approved authentication provider."""

    def authenticate(self, request: object) -> OwnerContext | None:
        """Return the trusted owner for a request, or None to deny access."""
        ...


class UnconfiguredAuthenticator:
    """Fail-closed default used when no authentication provider is configured."""

    def authenticate(self, request: object) -> OwnerContext | None:
        return None


def require_owner(authenticator: Authenticator | None, request: object) -> OwnerContext:
    """Resolve the trusted owner for a request or raise 401."""
    if authenticator is None:
        raise UnauthenticatedError()
    owner = authenticator.authenticate(request)
    if not isinstance(owner, OwnerContext):
        raise UnauthenticatedError()
    return owner

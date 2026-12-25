"""Supabase access-token verification for the trusted owner context."""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass
from uuid import UUID

import jwt

from ..authz.context import OwnerContext
from .config import AuthConfigurationError, AuthSettings
from .jwks import ALLOWED_ALGORITHMS, JWKSCache

MAX_TOKEN_LENGTH = 8192
CLOCK_SKEW_SECONDS = 30
REQUIRED_CLAIMS = ("exp", "iat", "sub", "iss", "aud")
_UUID_PATTERN = re.compile(r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}")
_FORBIDDEN_HEADERS = ("jwk", "jku", "x5u", "crit")


@dataclass(frozen=True)
class VerifiedIdentity:
    """Verified provider identity. The owner id is the canonical subject only."""

    owner: OwnerContext
    email: str | None


def _authorization_values(request: object) -> list[str]:
    headers = getattr(request, "headers", None)
    if headers is None:
        return []
    getlist = getattr(headers, "getlist", None)
    if callable(getlist):
        return [str(value) for value in getlist("authorization")]
    if isinstance(headers, Mapping):
        return [str(value) for key, value in headers.items() if str(key).lower() == "authorization"]
    return []


def _canonical_uuid(value: object) -> str | None:
    if not isinstance(value, str) or _UUID_PATTERN.fullmatch(value) is None:
        return None
    try:
        canonical = str(UUID(value))
    except ValueError:
        return None
    return canonical if canonical == value.lower() else None


class SupabaseAuthenticator:
    """Verify Supabase access tokens with the project's asymmetric JWKS."""

    def __init__(self, settings: AuthSettings, *, cache: JWKSCache | None = None) -> None:
        if settings.provider != "supabase" or not settings.supabase_url or not settings.issuer:
            raise AuthConfigurationError("Supabase authentication is not configured.")
        self._issuer = settings.issuer
        self._audience = settings.audience
        self._cache = cache if cache is not None else JWKSCache(settings.jwks_url)

    def identify(self, request: object) -> VerifiedIdentity | None:
        """Return the verified identity from one Authorization header, or None."""
        try:
            values = _authorization_values(request)
            if len(values) != 1:
                return None
            value = values[0].strip()
            scheme, separator, token = value.partition(" ")
            if not separator or scheme.lower() != "bearer":
                return None
            if not token or token != token.strip() or any(char.isspace() for char in token):
                return None
            return self.verify_token(token)
        except Exception:
            return None

    def authenticate(self, request: object) -> OwnerContext | None:
        identity = self.identify(request)
        return identity.owner if identity is not None else None

    def verify_token(self, token: str) -> VerifiedIdentity | None:
        """Verify one compact access token. Any failure returns None."""
        try:
            if not isinstance(token, str) or not token or len(token) > MAX_TOKEN_LENGTH:
                return None
            if token.count(".") != 2:
                return None
            try:
                header = jwt.get_unverified_header(token)
            except Exception:
                return None
            if not isinstance(header, dict):
                return None
            if any(name in header for name in _FORBIDDEN_HEADERS):
                return None
            alg = header.get("alg")
            kid = header.get("kid")
            if not isinstance(alg, str) or alg not in ALLOWED_ALGORITHMS:
                return None
            if not isinstance(kid, str) or not kid or len(kid) > 128:
                return None
            signing_key = self._cache.get_key(kid)
            if signing_key is None or signing_key.alg != alg:
                return None
            claims = jwt.decode(
                token,
                key=signing_key.key,
                algorithms=[alg],
                audience=self._audience,
                issuer=self._issuer,
                leeway=CLOCK_SKEW_SECONDS,
                options={
                    "require": list(REQUIRED_CLAIMS),
                    "verify_signature": True,
                    "verify_exp": True,
                    "verify_nbf": True,
                    "verify_iss": True,
                    "verify_aud": True,
                    "verify_iat": True,
                },
            )
        except Exception:
            return None
        return self._identity_from_claims(claims)

    def _identity_from_claims(self, claims: object) -> VerifiedIdentity | None:
        if not isinstance(claims, dict):
            return None
        if claims.get("role") != "authenticated":
            return None
        if "is_anonymous" in claims and claims.get("is_anonymous") is not False:
            return None
        aal = claims.get("aal")
        if aal is not None and aal not in ("aal1", "aal2"):
            return None
        if "session_id" in claims and _canonical_uuid(claims.get("session_id")) is None:
            return None
        subject = _canonical_uuid(claims.get("sub"))
        if subject is None:
            return None
        email = claims.get("email")
        if email is not None:
            if not isinstance(email, str) or not email or len(email) > 320:
                return None
            if any(ord(char) < 32 or ord(char) == 127 for char in email):
                return None
        try:
            owner = OwnerContext(user_id=subject, identity_source="trusted-session")
        except ValueError:
            return None
        return VerifiedIdentity(owner=owner, email=email)

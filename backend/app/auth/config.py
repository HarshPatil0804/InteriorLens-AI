"""Typed authentication configuration. Invalid configuration fails closed."""

from __future__ import annotations

import ipaddress
import os
import re
from dataclasses import dataclass
from typing import Literal, Mapping
from urllib.parse import urlsplit

from ..authz.context import Authenticator, UnconfiguredAuthenticator

AUTH_PROVIDERS = ("unconfigured", "supabase")
DEFAULT_AUDIENCE = "authenticated"
_AUDIENCE_PATTERN = re.compile(r"[A-Za-z0-9_-]{1,64}")
_HOST_PATTERN = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+")


class AuthConfigurationError(ValueError):
    """Raised when authentication configuration is missing, invalid or unsafe."""


def _normalize_provider_url(value: str, name: str) -> str:
    if not value or len(value) > 2048:
        raise AuthConfigurationError(f"{name} is missing or invalid.")
    if any(ord(char) <= 32 or ord(char) == 127 for char in value):
        raise AuthConfigurationError(f"{name} is missing or invalid.")
    try:
        parsed = urlsplit(value)
        port = parsed.port
    except ValueError:
        raise AuthConfigurationError(f"{name} is missing or invalid.") from None
    if port is not None and not 1 <= port <= 65535:
        raise AuthConfigurationError(f"{name} has an invalid port.")
    if parsed.username is not None or parsed.password is not None:
        raise AuthConfigurationError(f"{name} must not contain credentials.")
    if parsed.query or parsed.fragment or parsed.path not in ("", "/"):
        raise AuthConfigurationError(f"{name} must be an origin without a path, query or fragment.")
    scheme = parsed.scheme.lower()
    host = parsed.hostname
    if host is None or not host or "%" in host:
        raise AuthConfigurationError(f"{name} is missing or invalid.")
    if scheme == "https":
        # Reject loopback, IP literals and malformed host names for external providers.
        try:
            ipaddress.ip_address(host)
        except ValueError:
            pass
        else:
            raise AuthConfigurationError(f"{name} must use a provider host name, not an IP address.")
        if host == "localhost" or _HOST_PATTERN.fullmatch(host) is None:
            raise AuthConfigurationError(f"{name} must use a valid public host name over HTTPS.")
    elif scheme == "http" and host == "127.0.0.1":
        # Loopback HTTP is accepted only for a local Supabase CLI stack.
        if port is None:
            raise AuthConfigurationError(f"{name} must include an explicit port for loopback HTTP.")
    else:
        raise AuthConfigurationError(f"{name} must use HTTPS.")
    netloc = host if port is None else f"{host}:{port}"
    return f"{scheme}://{netloc}"


@dataclass(frozen=True)
class AuthSettings:
    """Validated authentication settings. No network access happens here."""

    provider: Literal["unconfigured", "supabase"]
    supabase_url: str | None = None
    issuer: str | None = None
    audience: str = DEFAULT_AUDIENCE

    @property
    def jwks_url(self) -> str:
        if self.provider != "supabase" or self.supabase_url is None:
            raise AuthConfigurationError("Authentication provider is not configured.")
        return f"{self.supabase_url}/auth/v1/.well-known/jwks.json"


def load_auth_settings(environ: Mapping[str, str] | None = None) -> AuthSettings:
    """Load authentication settings from the environment. Missing provider is unconfigured."""
    env = os.environ if environ is None else environ
    raw_provider = env.get("INTERIORLENS_AUTH_PROVIDER", "").strip().lower()
    if raw_provider in ("", "unconfigured"):
        return AuthSettings(provider="unconfigured")
    if raw_provider != "supabase":
        raise AuthConfigurationError("Unsupported authentication provider.")
    supabase_url = _normalize_provider_url(env.get("SUPABASE_URL", "").strip(), "SUPABASE_URL")
    expected_issuer = f"{supabase_url}/auth/v1"
    configured_issuer = env.get("SUPABASE_JWT_ISSUER")
    if configured_issuer is None or not configured_issuer.strip():
        issuer = expected_issuer
    else:
        issuer = configured_issuer.strip().rstrip("/")
        if issuer != expected_issuer:
            raise AuthConfigurationError("SUPABASE_JWT_ISSUER must equal SUPABASE_URL followed by /auth/v1.")
    audience = env.get("SUPABASE_JWT_AUDIENCE", DEFAULT_AUDIENCE).strip()
    if _AUDIENCE_PATTERN.fullmatch(audience) is None:
        raise AuthConfigurationError("SUPABASE_JWT_AUDIENCE is invalid.")
    return AuthSettings(provider="supabase", supabase_url=supabase_url, issuer=issuer, audience=audience)


def build_authenticator(settings: AuthSettings) -> Authenticator:
    """Build the configured authenticator. Unconfigured denies every request."""
    if settings.provider == "unconfigured":
        return UnconfiguredAuthenticator()
    if settings.provider == "supabase":
        from .supabase import SupabaseAuthenticator

        return SupabaseAuthenticator(settings)
    raise AuthConfigurationError("Unsupported authentication provider.")

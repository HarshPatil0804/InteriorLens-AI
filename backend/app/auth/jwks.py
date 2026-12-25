"""Bounded JWKS retrieval and caching for asymmetric Supabase signing keys."""

from __future__ import annotations

import json
import ssl
import threading
import time
import urllib.error
import urllib.request
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any
from urllib.parse import urlsplit

import jwt
from cryptography.hazmat.primitives.asymmetric import ec, rsa

ALLOWED_ALGORITHMS = frozenset({"ES256", "RS256"})
MAX_JWKS_BYTES = 65_536
MAX_JWKS_KEYS = 32
JWKS_FETCH_TIMEOUT_SECONDS = 3.0
JWKS_CACHE_SECONDS = 600.0
JWKS_MIN_REFRESH_SECONDS = 30.0


class JWKSError(Exception):
    """Raised for any unsafe or malformed JWKS response. Messages stay generic."""


@dataclass(frozen=True)
class SigningKey:
    kid: str
    alg: str
    key: Any


def _is_allowed_jwks_url(url: str) -> bool:
    """Allow only an HTTPS origin or an explicit loopback HTTP port, with no credentials."""
    if not isinstance(url, str) or not url or len(url) > 2048:
        return False
    try:
        parsed = urlsplit(url)
        port = parsed.port
    except ValueError:
        return False
    if parsed.username is not None or parsed.password is not None:
        return False
    if parsed.query or parsed.fragment:
        return False
    if parsed.scheme == "https":
        return bool(parsed.hostname) and port != 0
    if parsed.scheme == "http":
        return parsed.hostname == "127.0.0.1" and port is not None and 1 <= port <= 65535
    return False


class _RejectRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):  # type: ignore[override]
        raise JWKSError("Redirects are not allowed.")


def default_fetch(url: str, timeout: float) -> bytes:
    """Fetch a bounded JWKS document from the configured origin only."""
    if not _is_allowed_jwks_url(url):
        raise JWKSError("Unsupported JWKS URL.")
    if timeout <= 0 or timeout > 30:
        raise JWKSError("Invalid timeout.")
    opener = urllib.request.build_opener(
        _RejectRedirect(),
        urllib.request.ProxyHandler({}),
        urllib.request.HTTPSHandler(context=ssl.create_default_context()),
        urllib.request.HTTPHandler(),
    )
    request = urllib.request.Request(
        url,
        method="GET",
        headers={"Accept": "application/json", "User-Agent": "InteriorLensAI/0.1"},
    )
    deadline = time.monotonic() + timeout
    try:
        with opener.open(request, timeout=timeout) as response:
            if getattr(response, "status", None) != 200:
                raise JWKSError("Unexpected JWKS status.")
            content_type = response.headers.get_content_type()
            if content_type not in ("application/json", "application/jwk-set+json"):
                raise JWKSError("Unexpected JWKS content type.")
            length = response.headers.get("content-length")
            if length is not None:
                try:
                    if int(length) > MAX_JWKS_BYTES:
                        raise JWKSError("JWKS response too large.")
                except ValueError:
                    raise JWKSError("Invalid JWKS content length.") from None
            chunks: list[bytes] = []
            total = 0
            while True:
                if time.monotonic() > deadline:
                    raise JWKSError("JWKS response exceeded its time budget.")
                chunk = response.read(4096)
                if not chunk:
                    break
                total += len(chunk)
                if total > MAX_JWKS_BYTES:
                    raise JWKSError("JWKS response too large.")
                chunks.append(chunk)
            return b"".join(chunks)
    except JWKSError:
        raise
    except Exception:
        raise JWKSError("JWKS retrieval failed.") from None


def parse_jwks(data: bytes) -> dict[str, SigningKey]:
    """Parse a JWKS document and keep only supported asymmetric signing keys."""
    if not isinstance(data, (bytes, bytearray)) or len(data) > MAX_JWKS_BYTES:
        raise JWKSError("Invalid JWKS payload.")
    try:
        payload = json.loads(bytes(data).decode("utf-8"))
    except Exception:
        raise JWKSError("Invalid JWKS payload.") from None
    if not isinstance(payload, dict):
        raise JWKSError("Invalid JWKS payload.")
    entries = payload.get("keys")
    if not isinstance(entries, list) or not 1 <= len(entries) <= MAX_JWKS_KEYS:
        raise JWKSError("Invalid JWKS key set.")
    keys: dict[str, SigningKey] = {}
    for entry in entries:
        if not isinstance(entry, dict):
            raise JWKSError("Invalid JWKS key entry.")
        if "d" in entry:
            raise JWKSError("Private key material is not accepted.")
        if entry.get("use") not in (None, "sig"):
            continue
        alg = entry.get("alg")
        if alg not in ALLOWED_ALGORITHMS:
            continue
        kid = entry.get("kid")
        if not isinstance(kid, str) or not kid or len(kid) > 128:
            raise JWKSError("Invalid key identifier.")
        if any(ord(char) < 33 or ord(char) > 126 for char in kid) or kid in keys:
            raise JWKSError("Invalid key identifier.")
        kty = entry.get("kty")
        if (alg == "ES256" and kty != "EC") or (alg == "RS256" and kty != "RSA"):
            raise JWKSError("Key type does not match algorithm.")
        try:
            jwk = jwt.PyJWK.from_dict(entry, algorithm=alg)
        except Exception:
            raise JWKSError("Invalid signing key.") from None
        key = jwk.key
        if alg == "ES256":
            if not isinstance(key, ec.EllipticCurvePublicKey) or not isinstance(key.curve, ec.SECP256R1):
                raise JWKSError("Unsupported elliptic curve.")
        elif not isinstance(key, rsa.RSAPublicKey) or key.key_size < 2048:
            raise JWKSError("Unsupported RSA key.")
        keys[kid] = SigningKey(kid=kid, alg=alg, key=key)
    if not keys:
        raise JWKSError("No usable signing keys.")
    return keys


class JWKSCache:
    """Thread-safe key cache with bounded lifetime and bounded unknown-kid refresh."""

    def __init__(
        self,
        jwks_url: str,
        *,
        fetch: Callable[[str, float], bytes] = default_fetch,
        clock: Callable[[], float] = time.monotonic,
        cache_seconds: float = JWKS_CACHE_SECONDS,
        min_refresh_seconds: float = JWKS_MIN_REFRESH_SECONDS,
        timeout: float = JWKS_FETCH_TIMEOUT_SECONDS,
    ) -> None:
        if not _is_allowed_jwks_url(jwks_url):
            raise JWKSError("Unsupported JWKS URL.")
        self._jwks_url = jwks_url
        self._fetch = fetch
        self._clock = clock
        self._cache_seconds = cache_seconds
        self._min_refresh_seconds = min_refresh_seconds
        self._timeout = timeout
        self._lock = threading.Lock()
        self._keys: dict[str, SigningKey] = {}
        self._fetched_at: float | None = None
        self._last_attempt: float | None = None

    def get_key(self, kid: str) -> SigningKey | None:
        """Return a signing key for kid, refreshing within bounded limits only."""
        if not isinstance(kid, str) or not kid:
            return None
        with self._lock:
            now = self._clock()
            fresh = self._fetched_at is not None and now - self._fetched_at < self._cache_seconds
            if fresh:
                cached = self._keys.get(kid)
                if cached is not None:
                    return cached
            # Unknown key ids and expired caches share one bounded refresh budget.
            if self._last_attempt is not None and now - self._last_attempt < self._min_refresh_seconds:
                return None
            self._last_attempt = now
            try:
                keys = parse_jwks(self._fetch(self._jwks_url, self._timeout))
            except Exception:
                return None
            self._keys = keys
            self._fetched_at = now
            return keys.get(kid)

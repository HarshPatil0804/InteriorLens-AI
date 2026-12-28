"""Supabase token verification, JWKS lifecycle and GET /auth/me security tests.

All signing keys are generated at test time. No test touches a live provider.
"""

from __future__ import annotations

import base64
import json
import time
from types import SimpleNamespace
from typing import Any
from uuid import uuid4

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec, rsa
from starlette.datastructures import Headers

from backend.app.auth.config import AuthSettings
from backend.app.auth.jwks import (
    MAX_JWKS_BYTES,
    MAX_JWKS_KEYS,
    JWKSCache,
    JWKSError,
    _RejectRedirect,
    parse_jwks,
)
from backend.app.auth.supabase import CLOCK_SKEW_SECONDS, MAX_TOKEN_LENGTH, SupabaseAuthenticator
from backend.app.authz.access import create_project, get_project
from backend.app.authz.context import OwnerContext, UnconfiguredAuthenticator
from backend.app.authz.errors import NotFoundError
from backend.app.db.session import Database
from backend.app.main import create_app

URL = "https://project-ref.supabase.co"
ISSUER = URL + "/auth/v1"
SUB = "3f0c2a9e-8b1d-4c7a-9e2f-1a2b3c4d5e6f"
SESSION = "8a1c2b3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"
EMAIL = "owner-a@example.test"
SECRET_CANARY = "token-secret-canary-value"


def b64u(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


class FakeProvider:
    """Synthetic Supabase project: controlled keys, clock and failures."""

    def __init__(self) -> None:
        self.now = 1000.0
        self.fetches = 0
        self.fail: Exception | None = None
        self.raw_override: bytes | None = None
        self.hidden: set[str] = set()
        self.keys: dict[str, tuple[Any, str, dict[str, Any]]] = {}

    def add_ec(self, kid: str = "key-1") -> None:
        private = ec.generate_private_key(ec.SECP256R1())
        numbers = private.public_key().public_numbers()
        jwk = {
            "kty": "EC", "crv": "P-256", "use": "sig", "alg": "ES256", "kid": kid,
            "x": b64u(numbers.x.to_bytes(32, "big")), "y": b64u(numbers.y.to_bytes(32, "big")),
        }
        self.keys[kid] = (private, "ES256", jwk)

    def add_rsa(self, kid: str = "rsa-1") -> None:
        private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        numbers = private.public_key().public_numbers()
        jwk = {
            "kty": "RSA", "use": "sig", "alg": "RS256", "kid": kid,
            "n": b64u(numbers.n.to_bytes((numbers.n.bit_length() + 7) // 8, "big")),
            "e": b64u(numbers.e.to_bytes((numbers.e.bit_length() + 7) // 8, "big")),
        }
        self.keys[kid] = (private, "RS256", jwk)

    def document(self) -> bytes:
        return json.dumps({"keys": [jwk for kid, (_, _, jwk) in self.keys.items() if kid not in self.hidden]}).encode("utf-8")

    def fetch(self, url: str, timeout: float) -> bytes:
        self.fetches += 1
        if self.fail is not None:
            raise self.fail
        if self.raw_override is not None:
            return self.raw_override
        return self.document()

    def clock(self) -> float:
        return self.now

    def claims(self, **overrides: Any) -> dict[str, Any]:
        now = int(time.time())
        base: dict[str, Any] = {
            "iss": ISSUER, "aud": "authenticated", "sub": SUB, "role": "authenticated",
            "aal": "aal1", "session_id": SESSION, "email": EMAIL, "iat": now, "exp": now + 3600,
        }
        for key, value in overrides.items():
            if value is _MISSING:
                base.pop(key, None)
            else:
                base[key] = value
        return base

    def sign(self, claims: dict[str, Any] | None = None, kid: str = "key-1", **overrides: Any) -> str:
        private, alg, _ = self.keys[kid]
        return jwt.encode(claims if claims is not None else self.claims(**overrides), private, algorithm=alg, headers={"kid": kid})


_MISSING = object()


def make_settings() -> AuthSettings:
    return AuthSettings(provider="supabase", supabase_url=URL, issuer=ISSUER, audience="authenticated")


@pytest.fixture
def provider() -> FakeProvider:
    instance = FakeProvider()
    instance.add_ec("key-1")
    return instance


@pytest.fixture
def authenticator(provider: FakeProvider) -> SupabaseAuthenticator:
    settings = make_settings()
    cache = JWKSCache(settings.jwks_url, fetch=provider.fetch, clock=provider.clock)
    return SupabaseAuthenticator(settings, cache=cache)


@pytest.fixture
def app(authenticator: SupabaseAuthenticator):
    return create_app(authenticator)


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
async def client(app):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://local", trust_env=False,
    ) as session:
        yield session


def request_with(token: str | None) -> SimpleNamespace:
    headers = Headers({"Authorization": f"Bearer {token}"}) if token else Headers({})
    return SimpleNamespace(headers=headers)


def check_auth_error(response: httpx.Response, status: int, code: str) -> None:
    assert response.status_code == status
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["contract-version"] == "2.3.0"
    assert response.headers["content-type"].startswith("application/json")
    assert set(response.json()) == {"error"}
    error = response.json()["error"]
    assert set(error) == {"code", "message", "correlationId", "recoverable"}
    assert error["code"] == code and error["message"]
    assert len(error["correlationId"]) == 32
    assert isinstance(error["recoverable"], bool)
    for marker in (SECRET_CANARY, "Traceback", "RuntimeError", "Users", "PROJECTS"):
        assert marker not in response.text


# --- Token verification matrix -------------------------------------------------


def test_valid_es256_and_rs256_tokens_produce_trusted_owner(provider: FakeProvider, authenticator: SupabaseAuthenticator) -> None:
    provider.add_rsa("rsa-1")
    for kid in ("key-1", "rsa-1"):
        identity = authenticator.identify(request_with(provider.sign(kid=kid)))
        assert identity is not None
        assert identity.owner == OwnerContext(SUB, "trusted-session")
        assert identity.email == EMAIL
        assert authenticator.authenticate(request_with(provider.sign(kid=kid))) == identity.owner


def test_uppercase_subject_is_canonicalized(provider: FakeProvider, authenticator: SupabaseAuthenticator) -> None:
    identity = authenticator.identify(request_with(provider.sign(sub=SUB.upper())))
    assert identity is not None and identity.owner.user_id == SUB


def test_missing_and_malformed_authorization_is_rejected(provider: FakeProvider, authenticator: SupabaseAuthenticator) -> None:
    assert authenticator.identify(SimpleNamespace(headers=Headers({}))) is None
    assert authenticator.identify(object()) is None
    assert authenticator.identify(SimpleNamespace(headers={"Authorization": f"Basic {SECRET_CANARY}"})) is None
    assert authenticator.identify(SimpleNamespace(headers={"Authorization": "Bearer"})) is None
    assert authenticator.identify(SimpleNamespace(headers={"Authorization": "Bearer " + SECRET_CANARY + " extra"})) is None
    duplicates = Headers(raw=[(b"authorization", b"Bearer a"), (b"authorization", b"Bearer b")])
    assert authenticator.identify(SimpleNamespace(headers=duplicates)) is None
    token = provider.sign()
    for malformed in ("", "abc", "a.b", "a.b.c.d", "..", "not-base64.%%%.%%%", token + "x"):
        assert authenticator.verify_token(malformed) is None
        assert authenticator.identify(SimpleNamespace(headers={"Authorization": f"Bearer {malformed}"})) is None
    # Whitespace inside a raw token is rejected; surrounding header OWS is legal HTTP.
    assert authenticator.verify_token(" " + token) is None
    assert authenticator.verify_token(token + " ") is None
    assert authenticator.identify(SimpleNamespace(headers={"Authorization": f"Bearer  {token}"})) is None


@pytest.mark.parametrize("token_kind", ["tampered", "other-key", "none", "hs256", "es384", "header-jku", "header-jwk"])
def test_forged_tokens_are_rejected(provider: FakeProvider, authenticator: SupabaseAuthenticator, token_kind: str) -> None:
    claims = provider.claims()
    if token_kind == "tampered":
        token = provider.sign()
        head, payload, signature = token.split(".")
        tampered = json.loads(base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)))
        tampered["sub"] = str(uuid4())
        token = ".".join([head, b64u(json.dumps(tampered).encode()), signature])
    elif token_kind == "other-key":
        private = ec.generate_private_key(ec.SECP256R1())
        token = jwt.encode(claims, private, algorithm="ES256", headers={"kid": "key-1"})
    elif token_kind == "none":
        header = b64u(json.dumps({"alg": "none", "typ": "JWT", "kid": "key-1"}).encode())
        token = f"{header}.{b64u(json.dumps(claims).encode())}."
    elif token_kind == "hs256":
        token = jwt.encode(claims, "shared-secret-canary-for-tests-only-32bytes", algorithm="HS256", headers={"kid": "key-1"})
    elif token_kind == "es384":
        header = b64u(json.dumps({"alg": "ES384", "typ": "JWT", "kid": "key-1"}).encode())
        token = f"{header}.{b64u(json.dumps(claims).encode())}.{b64u(b'x' * 64)}"
    elif token_kind == "header-jku":
        private, _, _ = provider.keys["key-1"]
        token = jwt.encode(claims, private, algorithm="ES256", headers={"kid": "key-1", "jku": "https://evil.invalid/jwks.json"})
    else:
        private, _, jwk = provider.keys["key-1"]
        token = jwt.encode(claims, private, algorithm="ES256", headers={"kid": "key-1", "jwk": jwk})
    if token_kind == "hs256":
        assert jwt.get_unverified_header(token)["alg"] == "HS256"
    assert authenticator.verify_token(token) is None


def test_wrong_issuer_and_audience_are_rejected(provider: FakeProvider, authenticator: SupabaseAuthenticator) -> None:
    for overrides in (
        {"iss": "https://other.supabase.co/auth/v1"},
        {"iss": ISSUER + "/"},
        {"aud": "anon"},
        {"aud": ["anon", "other"]},
        {"aud": _MISSING},
        {"aud": "authenticated", "iss": "https://evil.invalid/auth/v1"},
    ):
        assert authenticator.verify_token(provider.sign(**overrides)) is None


def test_expiration_and_not_before_follow_bounded_clock_skew(provider: FakeProvider, authenticator: SupabaseAuthenticator) -> None:
    now = int(time.time())
    assert authenticator.verify_token(provider.sign(exp=now - 60)) is None
    assert authenticator.verify_token(provider.sign(exp=now - CLOCK_SKEW_SECONDS - 5)) is None
    assert authenticator.verify_token(provider.sign(exp=now - 10)) is not None
    assert authenticator.verify_token(provider.sign(nbf=now + 120)) is None
    assert authenticator.verify_token(provider.sign(nbf=now + 10)) is not None
    for missing in ("exp", "iat"):
        assert authenticator.verify_token(provider.sign(**{missing: _MISSING})) is None
    assert authenticator.verify_token(provider.sign(exp="never")) is None


@pytest.mark.parametrize("overrides", [
    {"sub": _MISSING},
    {"sub": ""},
    {"sub": "synthetic-owner-a"},
    {"sub": "not-a-uuid"},
    {"sub": 123},
    {"role": "anon"},
    {"role": "service_role"},
    {"role": _MISSING},
    {"role": ["authenticated"]},
    {"is_anonymous": True},
    {"is_anonymous": "false"},
    {"aal": "aal9"},
    {"session_id": "not-a-uuid"},
    {"email": "bad\nemail@example.test"},
    {"email": 123},
    {"email": ""},
])
def test_inappropriate_claims_are_rejected(provider: FakeProvider, authenticator: SupabaseAuthenticator, overrides: dict[str, Any]) -> None:
    assert authenticator.verify_token(provider.sign(**overrides)) is None


def test_anonymous_identity_without_flag_is_supported_only_for_real_users(provider: FakeProvider, authenticator: SupabaseAuthenticator) -> None:
    identity = authenticator.verify_token(provider.sign(is_anonymous=False))
    assert identity is not None and identity.owner.user_id == SUB
    assert authenticator.verify_token(provider.sign(email=_MISSING)) is not None


def test_oversized_token_is_rejected_before_network(provider: FakeProvider, authenticator: SupabaseAuthenticator) -> None:
    token = provider.sign(extra="x" * (MAX_TOKEN_LENGTH + 10))
    assert len(token) > MAX_TOKEN_LENGTH
    assert authenticator.verify_token(token) is None
    assert provider.fetches == 0


def test_unknown_key_and_bounded_refresh(provider: FakeProvider, authenticator: SupabaseAuthenticator) -> None:
    provider.add_ec("key-2")
    provider.hidden.add("key-2")
    first = provider.sign(kid="key-2")
    assert authenticator.verify_token(first) is None
    assert provider.fetches == 1  # one refresh for the unknown key id
    # Repeated unknown-key attempts inside the cooldown must not refetch.
    for _ in range(5):
        assert authenticator.verify_token(first) is None
        assert provider.fetches == 1
    provider.now += 31
    assert authenticator.verify_token(first) is None
    assert provider.fetches == 2
    # Once the rotated key is published, the next bounded refresh accepts it.
    provider.hidden.discard("key-2")
    provider.now += 31
    assert authenticator.verify_token(first) is not None
    assert provider.fetches == 3
    assert authenticator.verify_token(first) is not None
    assert provider.fetches == 3  # cached key, no further fetch


def test_key_rotation_and_cache_expiry(provider: FakeProvider, authenticator: SupabaseAuthenticator) -> None:
    old_token = provider.sign(kid="key-1")
    assert authenticator.verify_token(old_token) is not None
    provider.keys.pop("key-1")
    provider.add_ec("key-3")
    new_token = provider.sign(kid="key-3")
    # Inside the refresh cooldown the rotated-out key still validates from cache,
    # and the unknown key fails closed without an unbounded refresh loop.
    assert provider.fetches == 1
    assert authenticator.verify_token(new_token) is None
    assert provider.fetches == 1
    provider.now += 31
    assert authenticator.verify_token(new_token) is not None
    assert authenticator.verify_token(old_token) is None  # removed key no longer trusted
    assert provider.fetches == 2
    # Cache lifetime expiry triggers one refresh even for a known key.
    provider.now += 601
    assert authenticator.verify_token(new_token) is not None
    assert provider.fetches == 3


def test_jwks_timeout_and_fetch_failure_fail_closed(provider: FakeProvider, authenticator: SupabaseAuthenticator) -> None:
    for failure in (JWKSError("JWKS retrieval failed."), TimeoutError("private-canary"), OSError("C:/private")):
        provider.fail = failure
        assert authenticator.verify_token(provider.sign()) is None
        provider.now += 31
    provider.fail = None
    assert authenticator.verify_token(provider.sign()) is not None


@pytest.mark.parametrize("raw", [
    b"",
    b"not json",
    b"[]",
    b"null",
    b"{}",
    b'{"keys": []}',
    b'{"keys": {}}',
    b'{"keys": [1]}',
    json.dumps({"keys": [{"kty": "EC", "crv": "P-256", "alg": "ES256"}]}).encode(),
    json.dumps({"keys": [{"kty": "oct", "alg": "HS256", "kid": "x", "k": "AAAA"}]}).encode(),
    b"{" + b" " * (MAX_JWKS_BYTES + 1) + b"}",
])
def test_malformed_jwks_fails_closed(provider: FakeProvider, authenticator: SupabaseAuthenticator, raw: bytes) -> None:
    provider.raw_override = raw
    assert authenticator.verify_token(provider.sign()) is None


@pytest.mark.parametrize("mutate", [
    lambda doc: doc["keys"].append(dict(doc["keys"][0])),
    lambda doc: doc["keys"].append({**doc["keys"][0], "kid": "private", "d": "AAAA"}),
    lambda doc: doc["keys"].append({"kty": "RSA", "alg": "ES256", "kid": "wrong", "n": "AQAB", "e": "AQAB"}),
    lambda doc: doc["keys"].append({**doc["keys"][0], "kid": "bad kid"}),
    lambda doc: doc["keys"].extend([dict(doc["keys"][0], kid=f"k{i}") for i in range(MAX_JWKS_KEYS + 1)]),
    lambda doc: doc["keys"].append({**doc["keys"][0], "kid": "ec-as-rsa", "alg": "RS256", "kty": "RSA"}),
])
def test_unsafe_jwks_documents_are_rejected(provider: FakeProvider, mutate) -> None:
    document = json.loads(provider.document())
    mutate(document)
    with pytest.raises(JWKSError):
        parse_jwks(json.dumps(document).encode())


def test_jwks_parser_skips_encryption_keys_and_requires_supported_alg(provider: FakeProvider) -> None:
    document = json.loads(provider.document())
    document["keys"].append({**document["keys"][0], "kid": "enc", "use": "enc"})
    document["keys"].append({**document["keys"][0], "kid": "old", "alg": "HS256"})
    keys = parse_jwks(json.dumps(document).encode())
    assert set(keys) == {"key-1"}
    assert keys["key-1"].alg == "ES256"


def test_jwks_cache_rejects_unsafe_urls_and_redirects() -> None:
    for url in (
        "http://example.invalid/jwks.json",
        "https://evil.invalid/jwks.json".replace("https", "file"),
        "",
        # Prefix and userinfo lookalikes must not pass the loopback allowlist.
        "http://127.0.0.1:80@evil.invalid/jwks.json",
        "http://127.0.0.1/jwks.json",
        "http://127.0.0.1:0/jwks.json",
        "https://user:pass@project-ref.supabase.co/auth/v1/.well-known/jwks.json",
        "https://project-ref.supabase.co/auth/v1/.well-known/jwks.json?x=1",
        "https://project-ref.supabase.co:0/auth/v1/.well-known/jwks.json",
    ):
        with pytest.raises(JWKSError):
            JWKSCache(url, fetch=lambda _url, _timeout: b"{}")
    for url in (
        "https://project-ref.supabase.co/auth/v1/.well-known/jwks.json",
        "http://127.0.0.1:54321/auth/v1/.well-known/jwks.json",
    ):
        JWKSCache(url, fetch=lambda _url, _timeout: b"{}")
    with pytest.raises(JWKSError):
        _RejectRedirect().redirect_request(None, None, 302, "Found", {}, "https://evil.invalid")


def test_rotated_key_in_jwks_is_parsed(provider: FakeProvider) -> None:
    provider.add_rsa("rsa-2")
    keys = parse_jwks(provider.document())
    assert set(keys) == {"key-1", "rsa-2"}
    assert keys["rsa-2"].alg == "RS256"


# --- OwnerContext integration and database isolation ---------------------------


def test_verified_owner_context_drives_project_ownership(
    provider: FakeProvider, authenticator: SupabaseAuthenticator, database: Database,
) -> None:
    owner_a = authenticator.authenticate(request_with(provider.sign()))
    assert owner_a is not None
    other = str(uuid4())
    owner_b = OwnerContext(other, "trusted-session")
    with database.transaction() as session:
        project = create_project(session, owner_a, {"name": "Verified owner project"})
        assert project.created_by == SUB
        project_id = project.id
    with database.transaction() as session:
        assert get_project(session, owner_a, project_id).created_by == SUB
        with pytest.raises(NotFoundError):
            get_project(session, owner_b, project_id)
    # Email changes never change the owner identifier.
    changed_email = authenticator.authenticate(request_with(provider.sign(email="renamed@example.test")))
    assert changed_email == owner_a
    # Editable user metadata and client-claimed owner fields are ignored.
    spoofed = authenticator.authenticate(request_with(provider.sign(user_metadata={"user_id": other}, app_metadata={"owner": other})))
    assert spoofed == owner_a


def test_unconfigured_authenticator_always_denies() -> None:
    authenticator = UnconfiguredAuthenticator()
    assert authenticator.authenticate(request_with("anything")) is None
    assert create_app(authenticator).state.authenticator is authenticator


# --- HTTP boundary --------------------------------------------------------------


@pytest.mark.anyio
async def test_auth_me_returns_minimum_identity_without_tokens(client, provider: FakeProvider) -> None:
    token = provider.sign()
    response = await client.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {token}", "Contract-Version": "2.3.0"},
    )
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["pragma"] == "no-cache"
    assert response.headers["contract-version"] == "2.3.0"
    assert response.headers["vary"] == "Authorization"
    assert response.headers["content-type"] == "application/json"
    assert "access-control-allow-origin" not in response.headers
    assert response.json() == {"user": {"id": SUB, "email": EMAIL}}
    assert token not in response.text
    assert "aud" not in response.text and "session_id" not in response.text
    assert "iat" not in response.text and "refresh" not in response.text.lower()


@pytest.mark.anyio
async def test_auth_me_requires_authentication_before_version_checks(client, provider: FakeProvider) -> None:
    response = await client.get("/auth/me")
    check_auth_error(response, 401, "UNAUTHENTICATED")
    assert response.headers["www-authenticate"] == "Bearer"
    assert "authorization" not in response.text.lower()
    # Missing/invalid version still returns 401 without a valid identity.
    for headers in ({}, {"Contract-Version": "2.0.0"}, {"Authorization": f"Bearer {SECRET_CANARY}"}):
        check_auth_error(await client.get("/auth/me", headers=headers), 401, "UNAUTHENTICATED")


@pytest.mark.anyio
async def test_auth_me_rejects_missing_or_wrong_contract_version(client, provider: FakeProvider) -> None:
    token = provider.sign()
    for headers in (
        {"Authorization": f"Bearer {token}"},
        {"Authorization": f"Bearer {token}", "Contract-Version": "2.1.0"},
        {"Authorization": f"Bearer {token}", "Contract-Version": "2.2.0"},
        {"Authorization": f"Bearer {token}", "Contract-Version": "2.0.0"},
        {"Authorization": f"Bearer {token}", "Contract-Version": "2.3.1"},
        {"Authorization": f"Bearer {token}", "Contract-Version": SECRET_CANARY},
    ):
        response = await client.get("/auth/me", headers=headers)
        check_auth_error(response, 400, "INVALID_REQUEST")
        assert token not in response.text


@pytest.mark.anyio
async def test_auth_me_rejects_duplicate_headers_queries_and_bodies(client, provider: FakeProvider) -> None:
    token = provider.sign()
    headers = {"Authorization": f"Bearer {token}", "Contract-Version": "2.3.0"}
    duplicate_auth = [(b"authorization", f"Bearer {token}".encode()), (b"authorization", f"Bearer {token}".encode()),
                      (b"contract-version", b"2.3.0")]
    check_auth_error(await client.get("/auth/me", headers=duplicate_auth), 401, "UNAUTHENTICATED")
    duplicate_version = [*headers.items(), ("Contract-Version", "2.3.0")]
    check_auth_error(await client.get("/auth/me", headers=duplicate_version), 400, "INVALID_REQUEST")
    check_auth_error(await client.get(f"/auth/me?userId={SUB}", headers=headers), 400, "INVALID_REQUEST")
    check_auth_error(await client.request("GET", "/auth/me", headers=headers, content=b" "), 400, "INVALID_REQUEST")
    # Client-supplied owner headers are ignored; the trusted subject is returned.
    response = await client.get("/auth/me", headers={**headers, "X-Owner-Id": str(uuid4()), "X-User-Id": str(uuid4())})
    assert response.status_code == 200 and response.json()["user"]["id"] == SUB


@pytest.mark.anyio
@pytest.mark.parametrize("method", ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "TRACE"])
async def test_auth_me_method_not_allowed(client, method: str) -> None:
    response = await client.request(method, "/auth/me")
    check_auth_error(response, 405, "METHOD_NOT_ALLOWED")
    assert response.headers["allow"] == "GET"


@pytest.mark.anyio
async def test_auth_me_head_is_rejected_without_body(client) -> None:
    response = await client.head("/auth/me")
    assert response.status_code == 405 and not response.content
    assert response.headers["allow"] == "GET"


@pytest.mark.anyio
async def test_auth_me_rejects_invalid_tokens_and_never_leaks_them(client, provider: FakeProvider, caplog) -> None:
    invalid = [SECRET_CANARY, provider.sign(role="service_role"), provider.sign(aud="anon"), "a.b.c"]
    for token in invalid:
        response = await client.get(
            "/auth/me", headers={"Authorization": f"Bearer {token}", "Contract-Version": "2.3.0"},
        )
        check_auth_error(response, 401, "UNAUTHENTICATED")
        body = response.text
        assert token not in body and token not in caplog.text
        assert "Bearer" not in body


@pytest.mark.anyio
async def test_auth_me_unconfigured_and_failing_authenticator(client) -> None:
    response = await client.get("/auth/me", headers={"Authorization": "Bearer anything", "Contract-Version": "2.3.0"})
    check_auth_error(response, 401, "UNAUTHENTICATED")

    class Broken:
        def authenticate(self, request: object) -> OwnerContext | None:
            raise RuntimeError(f"private {SECRET_CANARY}")

    broken_app = create_app(Broken())
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=broken_app), base_url="http://local", trust_env=False) as broken:
        failed = await broken.get("/auth/me", headers={"Authorization": f"Bearer {SECRET_CANARY}", "Contract-Version": "2.3.0"})
        check_auth_error(failed, 401, "UNAUTHENTICATED")


@pytest.mark.anyio
async def test_auth_me_handled_internal_failure_is_generic(client, provider: FakeProvider, monkeypatch) -> None:
    from backend.app import auth_api

    def fail(*args: object, **kwargs: object) -> None:
        raise RuntimeError(f"private {SECRET_CANARY}")

    token = provider.sign()
    monkeypatch.setattr(auth_api, "AuthMeResponse", fail)
    response = await client.get("/auth/me", headers={"Authorization": f"Bearer {token}", "Contract-Version": "2.3.0"})
    check_auth_error(response, 500, "INTERNAL_ERROR")
    assert token not in response.text


@pytest.mark.anyio
async def test_health_and_route_surface_remain_restricted(client) -> None:
    health = await client.get("/health")
    assert health.status_code == 200 and health.json() == {"status": "ok"}
    assert health.headers["contract-version"] == "2.1.0"
    for route in ("/docs", "/redoc", "/openapi.json", "/rooms", "/auth/me/"):
        assert (await client.get(route)).status_code == 404
    # Phase 03B.2 adds authenticated project routes; anonymous access fails closed.
    for route in ("/projects", "/projects/missing"):
        assert (await client.get(route)).status_code == 401
    for route in ("/auth/signup", "/auth/sign-in", "/auth/callback", "/auth/logout"):
        assert (await client.get(route)).status_code == 404
    assert "access-control-allow-origin" not in (await client.get("/auth/me")).headers


@pytest.mark.anyio
async def test_identity_isolation_between_two_synthetic_users(client, provider: FakeProvider) -> None:
    other_sub = str(uuid4())
    token_a = provider.sign(sub=SUB, email="a@example.test")
    token_b = provider.sign(sub=other_sub, email="b@example.test")
    first = await client.get("/auth/me", headers={"Authorization": f"Bearer {token_a}", "Contract-Version": "2.3.0"})
    second = await client.get("/auth/me", headers={"Authorization": f"Bearer {token_b}", "Contract-Version": "2.3.0"})
    assert first.json()["user"] == {"id": SUB, "email": "a@example.test"}
    assert second.json()["user"] == {"id": other_sub, "email": "b@example.test"}
    assert first.json()["user"]["id"] != second.json()["user"]["id"]
    assert "a@example.test" not in second.text and "b@example.test" not in first.text

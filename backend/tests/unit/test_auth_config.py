"""Authentication configuration tests. No network access or real credentials."""

from __future__ import annotations

import pytest

from backend.app.auth.config import (
    AuthConfigurationError,
    AuthSettings,
    build_authenticator,
    load_auth_settings,
)
from backend.app.auth.supabase import SupabaseAuthenticator
from backend.app.authz.context import UnconfiguredAuthenticator

URL = "https://project-ref.supabase.co"
ISSUER = URL + "/auth/v1"


def configured(**overrides: str) -> dict[str, str]:
    env = {
        "INTERIORLENS_AUTH_PROVIDER": "supabase",
        "SUPABASE_URL": URL,
        "SUPABASE_JWT_ISSUER": ISSUER,
        "SUPABASE_JWT_AUDIENCE": "authenticated",
    }
    env.update(overrides)
    return env


def test_missing_or_unconfigured_provider_fails_closed() -> None:
    settings = load_auth_settings({})
    assert settings.provider == "unconfigured"
    assert isinstance(build_authenticator(settings), UnconfiguredAuthenticator)
    assert load_auth_settings({"INTERIORLENS_AUTH_PROVIDER": ""}).provider == "unconfigured"
    assert load_auth_settings({"INTERIORLENS_AUTH_PROVIDER": " Unconfigured "}).provider == "unconfigured"
    # Extra provider settings are ignored while the provider is unconfigured.
    assert load_auth_settings({"SUPABASE_URL": "not-a-url"}).provider == "unconfigured"


def test_unknown_provider_is_rejected() -> None:
    for value in ("firebase", "supabase-legacy", "none"):
        with pytest.raises(AuthConfigurationError):
            load_auth_settings({"INTERIORLENS_AUTH_PROVIDER": value})


def test_valid_supabase_settings_are_normalized() -> None:
    settings = load_auth_settings(configured(SUPABASE_URL=URL + "/"))
    assert settings == AuthSettings(provider="supabase", supabase_url=URL, issuer=ISSUER, audience="authenticated")
    assert settings.jwks_url == URL + "/auth/v1/.well-known/jwks.json"
    assert isinstance(build_authenticator(settings), SupabaseAuthenticator)
    defaults = load_auth_settings({
        "INTERIORLENS_AUTH_PROVIDER": "supabase",
        "SUPABASE_URL": URL,
    })
    assert defaults.issuer == ISSUER and defaults.audience == "authenticated"


def test_loopback_http_is_accepted_only_for_local_cli() -> None:
    settings = load_auth_settings(configured(
        SUPABASE_URL="http://127.0.0.1:54321",
        SUPABASE_JWT_ISSUER="http://127.0.0.1:54321/auth/v1",
    ))
    assert settings.supabase_url == "http://127.0.0.1:54321"
    assert settings.jwks_url == "http://127.0.0.1:54321/auth/v1/.well-known/jwks.json"


@pytest.mark.parametrize("value", [
    "",
    "http://project-ref.supabase.co",
    "https://localhost",
    "https://127.0.0.1",
    "https://[::1]",
    "https://user:pass@project-ref.supabase.co",
    "https://project-ref.supabase.co/extra",
    "https://project-ref.supabase.co?x=1",
    "https://project-ref.supabase.co#frag",
    "https://project_ref.supabase.co",
    "https://project-ref.supabase.co:99999",
    "https://project-ref.supabase.co:0",
    "http://127.0.0.1",
    "http://127.0.0.1:0",
    "javascript:alert(1)",
    "ftp://project-ref.supabase.co",
    "http://127.0.0.1.evil.invalid",
    "http://localhost:54321",
    "https://project-ref.supabase.co/\nnext",
])
def test_unsafe_or_malformed_provider_urls_are_rejected(value: str) -> None:
    with pytest.raises(AuthConfigurationError):
        load_auth_settings(configured(SUPABASE_URL=value, SUPABASE_JWT_ISSUER=ISSUER))


def test_surrounding_whitespace_in_environment_values_is_trimmed() -> None:
    settings = load_auth_settings(configured(SUPABASE_URL="  " + URL + "\n"))
    assert settings.supabase_url == URL


def test_issuer_must_match_the_configured_provider_origin() -> None:
    for issuer in (
        "https://other-project.supabase.co/auth/v1",
        "https://project-ref.supabase.co/auth/v2",
        URL,
        "https://project-ref.supabase.co/auth/v1?x=1",
        "not-a-url",
    ):
        with pytest.raises(AuthConfigurationError):
            load_auth_settings(configured(SUPABASE_JWT_ISSUER=issuer))
    settings = load_auth_settings(configured(SUPABASE_JWT_ISSUER=ISSUER + "/"))
    assert settings.issuer == ISSUER


@pytest.mark.parametrize("audience", ["", " ", "authenticated users", "aud/ience", "x" * 65])
def test_invalid_audience_is_rejected(audience: str) -> None:
    with pytest.raises(AuthConfigurationError):
        load_auth_settings(configured(SUPABASE_JWT_AUDIENCE=audience))


def test_build_authenticator_does_not_use_network(monkeypatch: pytest.MonkeyPatch) -> None:
    import socket

    def forbidden(*args: object, **kwargs: object) -> None:
        raise AssertionError("unexpected network access during configuration")

    monkeypatch.setattr(socket.socket, "connect", forbidden)
    authenticator = build_authenticator(load_auth_settings(configured()))
    assert isinstance(authenticator, SupabaseAuthenticator)
    assert authenticator.authenticate(object()) is None

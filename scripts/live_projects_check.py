#!/usr/bin/env python3
"""Isolated manual live check for the Phase 03B.2 project API (contract 3.0.0).

This script is for the owner to run locally with two separate, disposable,
owner-controlled Supabase test accounts. It never prints tokens, passwords,
emails, complete account identifiers or project IDs.

Run it from the repository root with the local FastAPI server running:

  .venv/Scripts/python.exe -B scripts/live_projects_check.py      (Windows)
  .venv/bin/python -B scripts/live_projects_check.py              (Linux)

The script prompts with hidden input for the Supabase project URL, the public
publishable key and both test-account emails and passwords. Optional process
environment overrides are LIVE_SUPABASE_URL, LIVE_SUPABASE_PUBLISHABLE_KEY,
LIVE_USER_A_EMAIL, LIVE_USER_A_PASSWORD, LIVE_USER_B_EMAIL and
LIVE_USER_B_PASSWORD. Do not put passwords directly on the command line or in
shell history. LIVE_API_BASE optionally overrides http://127.0.0.1:8000.

The script creates uniquely named disposable projects, verifies positive owner
authorization, contract headers, contract shape and cross-account denial, then
soft-deletes every project it created. Response checks validate required,
optional and reserved Project fields; failure messages name fields only and
never print field values. Cleanup runs after partial failures too
for every project whose ID was returned. DELETE is a soft delete: rows stay in
the local database until durable purge is implemented (PB-13), so use only
disposable test accounts and a disposable local database. Do not treat a
synthetic-token run as live verification.
"""

from __future__ import annotations

import base64
import getpass
import json
import os
import sys
import urllib.error
import urllib.request
from typing import Any
from uuid import uuid4

CONTRACT_VERSION = "3.0.0"
TIMEOUT_SECONDS = 15
PROJECT_REQUIRED_FIELDS = frozenset({
    "id", "name", "createdAt", "updatedAt", "createdBy", "status", "metadata",
})
PROJECT_OPTIONAL_FIELDS = frozenset({"description"})
PROJECT_RESERVED_FIELDS = frozenset({"clientName", "thumbnailRef"})
PROJECT_ALLOWED_FIELDS = PROJECT_REQUIRED_FIELDS | PROJECT_OPTIONAL_FIELDS
METADATA_REQUIRED_FIELDS = frozenset({"roomCount", "variantCount", "tags"})
METADATA_OPTIONAL_FIELDS = frozenset({"lastRenderAt"})
METADATA_ALLOWED_FIELDS = METADATA_REQUIRED_FIELDS | METADATA_OPTIONAL_FIELDS


class CheckFailure(Exception):
    pass


def _request(
    method: str,
    url: str,
    *,
    headers: dict[str, str],
    body: bytes | None = None,
) -> tuple[int, dict[str, str], bytes]:
    request = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
            return response.status, dict(response.headers), response.read()
    except urllib.error.HTTPError as exc:
        return exc.code, dict(exc.headers), exc.read()
    except Exception as exc:
        raise CheckFailure(f"network or transport error: {type(exc).__name__}") from None


def _credential(env_name: str, label: str) -> str:
    value = os.environ.get(env_name, "")
    if value:
        return value
    try:
        return getpass.getpass(f"{label} (hidden input): ")
    except (EOFError, KeyboardInterrupt):
        print("Input cancelled.", file=sys.stderr)
        raise SystemExit(2) from None


def _sign_in(base_url: str, publishable_key: str, email: str, password: str) -> str:
    status, _, raw = _request(
        "POST",
        f"{base_url.rstrip('/')}/auth/v1/token?grant_type=password",
        headers={"apikey": publishable_key, "Content-Type": "application/json"},
        body=json.dumps({"email": email, "password": password}).encode("utf-8"),
    )
    if status != 200:
        raise CheckFailure(f"test-account sign-in failed with HTTP {status}")
    try:
        token = json.loads(raw)["access_token"]
    except Exception:
        raise CheckFailure("sign-in response did not contain an access token") from None
    if not isinstance(token, str) or not token:
        raise CheckFailure("sign-in response contained an invalid access token")
    return token


def _subject_without_verification(token: str) -> str:
    """Read the subject for a comparison check only. Never print or verify it here."""
    try:
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        return str(json.loads(base64.urlsafe_b64decode(payload))["sub"])
    except Exception:
        raise CheckFailure("could not read the verified-identity subject for comparison") from None


def _api(
    api_base: str,
    method: str,
    path: str,
    token: str | None = None,
) -> tuple[int, dict[str, str], bytes]:
    headers = {"Contract-Version": CONTRACT_VERSION}
    if token is not None:
        headers["Authorization"] = f"Bearer {token}"
    if method in {"POST", "PATCH"}:
        headers["Content-Type"] = "application/json"
    body = None
    if method == "POST":
        body = json.dumps({"name": f"Live check {uuid4().hex[:12]}"}).encode("utf-8")
    if method == "PATCH":
        body = json.dumps({"name": f"Renamed {uuid4().hex[:12]}", "description": "Live check"}).encode("utf-8")
    return _request(method, f"{api_base.rstrip('/')}{path}", headers=headers, body=body)


def _json(raw: bytes) -> dict[str, Any]:
    try:
        value = json.loads(raw)
    except Exception:
        raise CheckFailure("response was not valid JSON") from None
    return value if isinstance(value, dict) else {}


def _field_names(fields: set[str]) -> str:
    return ", ".join(sorted(fields)) if fields else "none"


def _check_envelope(body: dict[str, Any], expected: frozenset[str], label: str) -> None:
    fields = set(body)
    if fields != expected:
        raise CheckFailure(
            f"{label} response field set mismatch "
            f"(missing: {_field_names(expected - fields)}; "
            f"unexpected: {_field_names(fields - expected)})"
        )


def _check_project_shape(project: dict[str, Any], *, description_absent: bool = False) -> None:
    """Validate Project 3.0.0 response fields using field names only in errors."""
    fields = set(project)
    missing = set(PROJECT_REQUIRED_FIELDS) - fields
    reserved = fields & set(PROJECT_RESERVED_FIELDS)
    unknown = fields - set(PROJECT_ALLOWED_FIELDS) - set(PROJECT_RESERVED_FIELDS)
    if missing or reserved or unknown:
        raise CheckFailure(
            "project response field set mismatch "
            f"(missing: {_field_names(missing)}; "
            f"reserved present: {_field_names(reserved)}; "
            f"unknown: {_field_names(unknown)})"
        )
    if "description" in fields and not isinstance(project["description"], str):
        raise CheckFailure("project response field type mismatch: description")
    if description_absent and "description" in fields:
        raise CheckFailure("project response field mismatch: description is present when unset")
    metadata = project.get("metadata")
    if not isinstance(metadata, dict):
        raise CheckFailure("project response field type mismatch: metadata")
    metadata_fields = set(metadata)
    metadata_missing = set(METADATA_REQUIRED_FIELDS) - metadata_fields
    metadata_unknown = metadata_fields - set(METADATA_ALLOWED_FIELDS)
    if metadata_missing or metadata_unknown:
        raise CheckFailure(
            "project metadata field set mismatch "
            f"(missing: {_field_names(metadata_missing)}; "
            f"unknown: {_field_names(metadata_unknown)})"
        )
    room_count = metadata.get("roomCount")
    if isinstance(room_count, bool) or not isinstance(room_count, int) or room_count < 0:
        raise CheckFailure("project metadata field value mismatch: roomCount")
    variant_count = metadata.get("variantCount")
    if isinstance(variant_count, bool) or not isinstance(variant_count, int) or variant_count != 0:
        raise CheckFailure("project metadata field value mismatch: variantCount")
    if metadata.get("tags") != []:
        raise CheckFailure("project metadata field value mismatch: tags")
    if "lastRenderAt" in metadata_fields and not isinstance(metadata["lastRenderAt"], str):
        raise CheckFailure("project metadata field type mismatch: lastRenderAt")


def _check_error(status: int, headers: dict[str, str], raw: bytes, expected_status: int, code: str) -> None:
    if status != expected_status:
        raise CheckFailure(f"expected HTTP {expected_status}, got {status}")
    lowered = {key.lower(): value for key, value in headers.items()}
    if lowered.get("cache-control") != "no-store" or lowered.get("contract-version") != CONTRACT_VERSION:
        raise CheckFailure("response headers do not match the contract")
    if lowered.get("pragma") != "no-cache" or lowered.get("vary") != "Authorization":
        raise CheckFailure("cache or vary headers do not match the contract")
    if "access-control-allow-origin" in lowered:
        raise CheckFailure("unexpected CORS header")
    error = _json(raw).get("error")
    if not isinstance(error, dict) or error.get("code") != code:
        raise CheckFailure("error code does not match the contract")
    if set(error) != {"code", "message", "correlationId", "recoverable"}:
        raise CheckFailure("error envelope shape does not match the contract")
    if not isinstance(error.get("correlationId"), str) or len(error["correlationId"]) != 32:
        raise CheckFailure("error correlation ID is not 32 characters")


def _check_success(status: int, headers: dict[str, str], raw: bytes, expected_status: int) -> dict[str, Any]:
    if status != expected_status:
        raise CheckFailure(f"expected HTTP {expected_status}, got {status}")
    lowered = {key.lower(): value for key, value in headers.items()}
    if lowered.get("cache-control") != "no-store" or lowered.get("contract-version") != CONTRACT_VERSION:
        raise CheckFailure("response headers do not match the contract")
    if "access-control-allow-origin" in lowered:
        raise CheckFailure("unexpected CORS header")
    return _json(raw)


def run() -> int:
    api_base = os.environ.get("LIVE_API_BASE", "http://127.0.0.1:8000")
    supabase_url = _credential("LIVE_SUPABASE_URL", "Supabase project URL")
    publishable_key = _credential("LIVE_SUPABASE_PUBLISHABLE_KEY", "Supabase publishable key")
    email_a = _credential("LIVE_USER_A_EMAIL", "Test account A email")
    password_a = _credential("LIVE_USER_A_PASSWORD", "Test account A password")
    email_b = _credential("LIVE_USER_B_EMAIL", "Test account B email")
    password_b = _credential("LIVE_USER_B_PASSWORD", "Test account B password")
    if not all((supabase_url, publishable_key, email_a, password_a, email_b, password_b)):
        print("Missing required live-check input. See the script docstring.", file=sys.stderr)
        return 2

    created: list[tuple[str, str]] = []  # (token, project_id); IDs are never printed.
    failures = 0
    checks = 0

    def check(name: str, action) -> bool:
        nonlocal failures, checks
        checks += 1
        try:
            action()
            print(f"PASS  {name}")
            return True
        except CheckFailure as exc:
            failures += 1
            print(f"FAIL  {name}: {exc}")
            return False

    token_a = token_b = ""
    project_a = project_b = ""

    try:
        token_a = _sign_in(supabase_url, publishable_key, email_a, password_a)
        token_b = _sign_in(supabase_url, publishable_key, email_b, password_b)
        sub_a = _subject_without_verification(token_a)
        sub_b = _subject_without_verification(token_b)
        if sub_a == sub_b:
            raise CheckFailure("test accounts must be different owners")

        def anonymous_rejected() -> None:
            status, headers, raw = _api(api_base, "GET", "/projects")
            _check_error(status, headers, raw, 401, "UNAUTHENTICATED")
            if {k.lower(): v for k, v in headers.items()}.get("www-authenticate") != "Bearer":
                raise CheckFailure("missing WWW-Authenticate header")

        def create_a() -> None:
            nonlocal project_a
            status, headers, raw = _api(api_base, "POST", "/projects", token_a)
            body = _check_success(status, headers, raw, 201)
            project = body.get("project")
            if not isinstance(project, dict) or not isinstance(project.get("id"), str):
                raise CheckFailure("create response does not contain a project")
            project_a = project["id"]
            created.append((token_a, project_a))
            _check_envelope(body, frozenset({"project"}), "create")
            _check_project_shape(project, description_absent=True)
            if project.get("createdBy") != sub_a or project.get("status") != "active":
                raise CheckFailure("project owner or status is incorrect")

        def read_a() -> None:
            status, headers, raw = _api(api_base, "GET", f"/projects/{project_a}", token_a)
            body = _check_success(status, headers, raw, 200)
            _check_envelope(body, frozenset({"project", "rooms", "variants"}), "get project")
            project = body.get("project")
            if not isinstance(project, dict) or project.get("id") != project_a:
                raise CheckFailure("read response returned the wrong project")
            _check_project_shape(project)
            if body.get("rooms") != [] or body.get("variants") != []:
                raise CheckFailure("new project must have no rooms or variants")

        def update_a() -> None:
            status, headers, raw = _api(api_base, "PATCH", f"/projects/{project_a}", token_a)
            body = _check_success(status, headers, raw, 200)
            _check_envelope(body, frozenset({"project", "rooms", "variants"}), "update")
            project = body.get("project")
            if not isinstance(project, dict) or not project.get("name", "").startswith("Renamed "):
                raise CheckFailure("update did not apply the allowed fields")
            _check_project_shape(project)
            if project.get("description") != "Live check":
                raise CheckFailure("update did not persist the description")

        def create_b() -> None:
            nonlocal project_b
            status, headers, raw = _api(api_base, "POST", "/projects", token_b)
            body = _check_success(status, headers, raw, 201)
            project = body.get("project")
            if not isinstance(project, dict) or not isinstance(project.get("id"), str):
                raise CheckFailure("create response does not contain a project")
            project_b = project["id"]
            created.append((token_b, project_b))
            _check_envelope(body, frozenset({"project"}), "create")
            _check_project_shape(project, description_absent=True)
            if project.get("createdBy") != sub_b:
                raise CheckFailure("second owner project was not created correctly")

        def list_isolation() -> None:
            status, headers, raw = _api(api_base, "GET", "/projects", token_a)
            body_a = _check_success(status, headers, raw, 200)
            _check_envelope(body_a, frozenset({"projects", "total", "page", "pageSize"}), "list")
            for item in body_a.get("projects", []):
                if not isinstance(item, dict):
                    raise CheckFailure("project list item is not an object")
                _check_project_shape(item)
            ids_a = {item.get("id") for item in body_a.get("projects", []) if isinstance(item, dict)}
            status, headers, raw = _api(api_base, "GET", "/projects", token_b)
            body_b = _check_success(status, headers, raw, 200)
            _check_envelope(body_b, frozenset({"projects", "total", "page", "pageSize"}), "list")
            for item in body_b.get("projects", []):
                if not isinstance(item, dict):
                    raise CheckFailure("project list item is not an object")
                _check_project_shape(item)
            ids_b = {item.get("id") for item in body_b.get("projects", []) if isinstance(item, dict)}
            if project_a not in ids_a or project_b in ids_a:
                raise CheckFailure("owner A list contains the wrong projects")
            if project_b not in ids_b or project_a in ids_b:
                raise CheckFailure("owner B list contains the wrong projects")

        def foreign_denied() -> None:
            missing = str(uuid4())
            errors = []
            for method, path in (
                ("GET", f"/projects/{project_a}"),
                ("PATCH", f"/projects/{project_a}"),
                ("DELETE", f"/projects/{project_a}"),
                ("GET", f"/projects/{missing}"),
                ("PATCH", f"/projects/{missing}"),
                ("DELETE", f"/projects/{missing}"),
            ):
                status, headers, raw = _api(api_base, method, path, token_b)
                _check_error(status, headers, raw, 404, "NOT_FOUND")
                error = _json(raw).get("error", {})
                response_text = raw.decode("utf-8", "ignore")
                if project_a in response_text or project_b in response_text:
                    raise CheckFailure("not-found response disclosed a project identifier")
                errors.append((error.get("code"), error.get("message"), error.get("recoverable")))
            if len(set(errors)) != 1:
                raise CheckFailure("foreign and missing responses are distinguishable")
            status, headers, raw = _api(api_base, "GET", f"/projects/{project_a}", token_a)
            _check_success(status, headers, raw, 200)

        def delete_a() -> None:
            status, headers, raw = _api(api_base, "DELETE", f"/projects/{project_a}", token_a)
            if status != 204 or raw != b"":
                raise CheckFailure(f"expected HTTP 204 with empty body, got {status}")
            lowered = {key.lower(): value for key, value in headers.items()}
            if lowered.get("contract-version") != CONTRACT_VERSION or lowered.get("cache-control") != "no-store":
                raise CheckFailure("delete response headers do not match the contract")
            status, headers, raw = _api(api_base, "GET", f"/projects/{project_a}", token_a)
            _check_error(status, headers, raw, 404, "NOT_FOUND")

        def anonymous_write_rejected() -> None:
            status, headers, raw = _api(api_base, "POST", "/projects")
            _check_error(status, headers, raw, 401, "UNAUTHENTICATED")

        check("anonymous project requests are rejected", anonymous_rejected)
        check("user A creates a project with verified owner identity", create_a)
        if project_a:
            check("user A reads the project and receives contract schema", read_a)
            check("user A updates allowed project fields", update_a)
            check("user B creates a separate project", create_b)
            if project_b:
                check("project lists are owner-scoped", list_isolation)
                check("user B cannot read, update or delete user A's project", foreign_denied)
                check("user A deletes the project and access is revoked", delete_a)
        check("anonymous project writes are rejected", anonymous_write_rejected)
    except CheckFailure as exc:
        failures += 1
        checks += 1
        print(f"FAIL  setup or live call: {exc}")
    finally:
        for token, project_id in created:
            try:
                status, _, _ = _api(api_base, "DELETE", f"/projects/{project_id}", token)
                if status not in (204, 404):
                    print(f"WARN  cleanup delete returned HTTP {status}")
            except CheckFailure:
                print("WARN  cleanup delete could not complete")
    print("Note: cleanup soft-deletes projects; rows remain until durable purge is implemented (PB-13).")
    print(f"Summary: {checks - failures} passed, {failures} failed, {checks} checks")
    return 1 if failures else 0


if __name__ == "__main__":
    raise SystemExit(run())

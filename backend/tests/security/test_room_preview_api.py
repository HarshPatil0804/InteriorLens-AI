"""Room contract 2.2.0 preview retrieval: authorization, integrity and headers.

All identities, images, databases and storage roots are synthetic and disposable.
"""

from __future__ import annotations

import hashlib
import io
import os
from pathlib import Path
from typing import Any

import httpx
import pytest
from PIL import Image
from sqlalchemy import text

from backend.app.auth.supabase import VerifiedIdentity
from backend.app.authz.context import OwnerContext
from backend.app.db.session import Database
from backend.app.images.limits import MAX_PREVIEW_BYTES
from backend.app.images.service import scan_metadata_free_jpeg
from backend.app.main import create_app
from backend.app.storage.service import PrivateStorage, StorageArea
from backend.tests.security.test_room_upload_api import (
    EMAIL_A,
    EMAIL_B,
    SUB_A,
    SUB_B,
    TOKEN_A,
    TOKEN_B,
    FakeAuthenticator,
    create_project,
    image_bytes,
    project_headers,
    room_rows,
    upload,
)

VERSION = "2.2.0"


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def authenticator() -> FakeAuthenticator:
    return FakeAuthenticator({
        TOKEN_A: VerifiedIdentity(OwnerContext(SUB_A, "trusted-session"), EMAIL_A),
        TOKEN_B: VerifiedIdentity(OwnerContext(SUB_B, "trusted-session"), EMAIL_B),
    })


@pytest.fixture
def app(authenticator: FakeAuthenticator, database: Database, storage: PrivateStorage):
    return create_app(authenticator, database, storage)


@pytest.fixture
async def client(app):
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://local", trust_env=False,
    ) as session:
        yield session


def preview_headers(token: str | None = TOKEN_A, version: str | None = VERSION) -> dict[str, str]:
    result: dict[str, str] = {}
    if token is not None:
        result["Authorization"] = f"Bearer {token}"
    if version is not None:
        result["Contract-Version"] = version
    return result


async def upload_ready(
    client: httpx.AsyncClient,
    project_id: str,
    *,
    token: str = TOKEN_A,
    name: str = "Sunlit living room",
    data: bytes | None = None,
) -> dict[str, Any]:
    payload = data if data is not None else image_bytes("JPEG", (320, 240), quality=90)
    response = await upload(
        client, project_id, payload, token=token, name=name, version=VERSION,
    )
    assert response.status_code == 201, response.text
    assert response.headers["contract-version"] == VERSION
    return response.json()["room"]


def check_preview_error(
    response: httpx.Response,
    status: int,
    code: str,
    *,
    allowed_versions: tuple[str, ...] = (VERSION,),
    allowed_cache_controls: tuple[str, ...] = ("private, no-store",),
) -> dict[str, Any]:
    assert response.status_code == status, response.text
    assert response.headers["cache-control"] in allowed_cache_controls
    assert response.headers["contract-version"] in allowed_versions
    assert response.headers["pragma"] == "no-cache"
    assert response.headers["vary"] == "Authorization"
    assert "access-control-allow-origin" not in response.headers
    assert response.headers["content-type"].startswith("application/json")
    body = response.json()
    assert set(body) == {"error"}
    error = body["error"]
    assert set(error) == {"code", "message", "correlationId", "recoverable"}
    assert error["code"] == code and error["message"]
    assert len(error["correlationId"]) == 32
    assert isinstance(error["recoverable"], bool)
    if status == 401:
        assert response.headers["www-authenticate"] == "Bearer"
    return body


async def fetch_preview(
    client: httpx.AsyncClient,
    project_id: str,
    room_id: str,
    *,
    token: str | None = TOKEN_A,
    version: str | None = VERSION,
):
    return await client.get(
        f"/projects/{project_id}/rooms/{room_id}/preview",
        headers=preview_headers(token, version),
    )


@pytest.mark.anyio
async def test_preview_requires_auth_exact_2_2_version_get_no_query_and_no_body(client) -> None:
    project_id = await create_project(client)
    room = await upload_ready(client, project_id)
    room_id = room["id"]

    unauthenticated = await fetch_preview(client, project_id, room_id, token=None)
    check_preview_error(unauthenticated, 401, "UNAUTHENTICATED")
    bad_token = await fetch_preview(client, project_id, room_id, token="bad-token")
    check_preview_error(bad_token, 401, "UNAUTHENTICATED")

    for version in (None, "2.0.0", "2.1.0", "2.1.1", "3.0.0"):
        response = await fetch_preview(client, project_id, room_id, version=version)
        check_preview_error(response, 400, "INVALID_REQUEST")

    for method in ("POST", "PUT", "PATCH", "DELETE", "OPTIONS", "HEAD"):
        response = await client.request(
            method,
            f"/projects/{project_id}/rooms/{room_id}/preview",
            headers=preview_headers(),
        )
        if method == "HEAD":
            assert response.status_code == 405
            assert response.headers["allow"] == "GET"
            assert response.headers["contract-version"] == VERSION
        else:
            check_preview_error(response, 405, "METHOD_NOT_ALLOWED")
            assert response.headers["allow"] == "GET"

    query = await client.get(
        f"/projects/{project_id}/rooms/{room_id}/preview?download=1",
        headers=preview_headers(),
    )
    check_preview_error(query, 400, "INVALID_REQUEST")
    with_body = await client.request(
        "GET",
        f"/projects/{project_id}/rooms/{room_id}/preview",
        headers=preview_headers(),
        content=b"unexpected",
    )
    check_preview_error(with_body, 400, "INVALID_REQUEST")

    missing_project = await client.get(
        "/projects/00000000-0000-4000-8000-000000000000/rooms/"
        "00000000-0000-4000-8000-000000000000/preview",
        headers=preview_headers(),
    )
    missing_room = await fetch_preview(client, project_id, "00000000-0000-4000-8000-000000000000")
    traversal = await client.get(
        f"/projects/{project_id}/rooms/..%2F..%2Foriginals/preview",
        headers=preview_headers(),
    )
    for response in (missing_project, missing_room):
        check_preview_error(response, 404, "NOT_FOUND")
    check_preview_error(
        traversal,
        404,
        "NOT_FOUND",
        allowed_cache_controls=("private, no-store", "no-store"),
    )


@pytest.mark.anyio
async def test_preview_returns_only_sanitized_working_jpeg_with_required_headers(
    client, database: Database, storage: PrivateStorage,
) -> None:
    project_id = await create_project(client)
    exif = Image.Exif()
    exif[315] = "Private Preview Artist"
    buffer = io.BytesIO()
    source = Image.new("RGB", (320, 240), (120, 90, 60))
    source.save(buffer, "JPEG", quality=90, exif=exif.tobytes())
    source.close()
    original = buffer.getvalue()
    room = await upload_ready(client, project_id, data=original)
    room_id = room["id"]
    row = next(item for item in await room_rows(database) if item.id == room_id)
    assert row.oriented_file_id and row.oriented_sha256

    response = await fetch_preview(client, project_id, room_id)
    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "image/jpeg"
    assert response.headers["content-length"] == str(len(response.content))
    assert response.headers["cache-control"] == "private, no-store"
    assert response.headers["pragma"] == "no-cache"
    assert response.headers["vary"] == "Authorization"
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["contract-version"] == VERSION
    assert "access-control-allow-origin" not in response.headers
    for marker in (TOKEN_A, EMAIL_A, "storage", "originals", str(row.oriented_file_id)):
        assert marker not in response.text
        assert marker not in " ".join(response.headers.values())

    working = storage.read_object(
        project_id, StorageArea.WORKING, row.oriented_file_id,
        expected_sha256=row.oriented_sha256, max_bytes=MAX_PREVIEW_BYTES,
    )
    assert response.content == working
    assert hashlib.sha256(response.content).hexdigest() == row.oriented_sha256
    assert response.content != original
    assert b"Private Preview Artist" not in response.content
    assert scan_metadata_free_jpeg(response.content) is True
    assert len(response.content) <= MAX_PREVIEW_BYTES


@pytest.mark.anyio
async def test_preview_denies_foreign_missing_deleted_nonready_and_wrong_project_with_same_404(
    client, database: Database,
) -> None:
    project_a = await create_project(client, TOKEN_A, "Owner A")
    project_a_other = await create_project(client, TOKEN_A, "Owner A second")
    project_b = await create_project(client, TOKEN_B, "Owner B")
    room_a = await upload_ready(client, project_a, name="Owner A room")
    room_b = await upload_ready(client, project_b, token=TOKEN_B, name="Owner B room")

    foreign = await fetch_preview(client, project_b, room_b["id"], token=TOKEN_A)
    missing = await fetch_preview(client, project_a, "00000000-0000-4000-8000-000000000000")
    wrong_project = await fetch_preview(client, project_a_other, room_a["id"])
    for response in (foreign, missing, wrong_project):
        check_preview_error(response, 404, "NOT_FOUND")
    assert foreign.json()["error"]["message"] == missing.json()["error"]["message"] == "Resource not found."
    assert foreign.json()["error"]["recoverable"] is False
    assert project_b not in foreign.text and TOKEN_A not in foreign.text

    with database.transaction() as session:
        session.execute(text("UPDATE rooms SET status = 'processing' WHERE id = :id"), {"id": room_a["id"]})
    nonready = await fetch_preview(client, project_a, room_a["id"])
    check_preview_error(nonready, 404, "NOT_FOUND")
    with database.transaction() as session:
        session.execute(text("UPDATE rooms SET status = 'ready' WHERE id = :id"), {"id": room_a["id"]})
    assert (await fetch_preview(client, project_a, room_a["id"])).status_code == 200

    deleted = await client.delete(f"/projects/{project_a}", headers=project_headers(TOKEN_A))
    assert deleted.status_code == 204
    after_delete = await fetch_preview(client, project_a, room_a["id"])
    check_preview_error(after_delete, 404, "NOT_FOUND")
    body = after_delete.json()
    assert body["error"]["message"] == "Resource not found."
    assert body["error"]["code"] == "NOT_FOUND"


@pytest.mark.anyio
async def test_preview_missing_tampered_symlinked_and_oversized_files_fail_safe_404(
    client, database: Database, storage: PrivateStorage, monkeypatch: pytest.MonkeyPatch,
) -> None:
    project_id = await create_project(client)
    room = await upload_ready(client, project_id)
    room_id = room["id"]
    row = next(item for item in await room_rows(database) if item.id == room_id)
    assert row.oriented_file_id
    working_path = storage.root / "projects" / project_id / "working" / row.oriented_file_id
    valid_preview = working_path.read_bytes()

    working_path.unlink()
    missing = await fetch_preview(client, project_id, room_id)
    check_preview_error(missing, 404, "NOT_FOUND")

    working_path.write_bytes(b"tampered preview bytes")
    tampered = await fetch_preview(client, project_id, room_id)
    check_preview_error(tampered, 404, "NOT_FOUND")
    assert b"tampered preview bytes" not in tampered.content

    # A same-length replacement must still fail the stored SHA-256 check.
    working_path.write_bytes(valid_preview[:-1] + bytes([valid_preview[-1] ^ 0xFF]))
    same_size = await fetch_preview(client, project_id, room_id)
    check_preview_error(same_size, 404, "NOT_FOUND")

    working_path.write_bytes(valid_preview)
    assert (await fetch_preview(client, project_id, room_id)).status_code == 200

    # The configured 10 MB preview cap is enforced on retrieval even for a
    # stored object whose digest matches the room record.
    monkeypatch.setattr("backend.app.rooms_api.MAX_PREVIEW_BYTES", 100)
    limited = await fetch_preview(client, project_id, room_id)
    check_preview_error(limited, 404, "NOT_FOUND")
    monkeypatch.undo()
    assert (await fetch_preview(client, project_id, room_id)).status_code == 200

    # A symlink at the working file must be rejected without following it.
    original_path = storage.root / "projects" / project_id / "originals" / row.original_file_id
    working_path.unlink()
    try:
        os.symlink(original_path, working_path)
    except (OSError, NotImplementedError):
        working_path.write_bytes(valid_preview)
        pytest.skip("symlink creation requires Developer Mode or administrator rights on Windows")
    try:
        linked = await fetch_preview(client, project_id, room_id)
        check_preview_error(linked, 404, "NOT_FOUND")
        assert b"Private" not in linked.content
    finally:
        if working_path.is_symlink():
            working_path.unlink()
        working_path.write_bytes(valid_preview)

    # Path traversal values are rejected before any storage lookup.
    for bad_room in ("../originals", "..%2Foriginals", "%2e%2e%2foriginals"):
        response = await client.get(
            f"/projects/{project_id}/rooms/{bad_room}/preview",
            headers=preview_headers(),
        )
        # URL normalization can collapse the traversal segment out of the room
        # namespace before routing on some platforms. Either way it must be a
        # canonical safe 404 with no room data and no storage access.
        check_preview_error(
            response,
            404,
            "NOT_FOUND",
            allowed_versions=("2.2.0", "3.0.0"),
            allowed_cache_controls=("private, no-store", "no-store"),
        )


def test_storage_read_detects_file_replacement_between_stat_and_open(
    storage: PrivateStorage, monkeypatch: pytest.MonkeyPatch,
) -> None:
    from backend.app.storage import service as storage_service

    project_id = "12345678-1234-4234-8234-123456789abc"
    stored = storage.put_object(project_id, StorageArea.WORKING, b"original working bytes")
    path = storage.root / "projects" / project_id / "working" / stored.file_id
    real_open = os.open

    def replacing_open(target: os.PathLike[str] | str, flags: int, *args: Any, **kwargs: Any) -> int:
        if os.fspath(target) == os.fspath(path):
            replacement = path.with_name(path.name + ".replacement")
            replacement.write_bytes(b"replacement bytes")
            os.replace(replacement, path)
        return real_open(target, flags, *args, **kwargs)

    monkeypatch.setattr(storage_service.os, "open", replacing_open)
    with pytest.raises(storage_service.InvalidStorageReferenceError):
        storage.read_object(
            project_id, StorageArea.WORKING, stored.file_id, expected_sha256=stored.sha256,
        )

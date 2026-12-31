"""Room contract 2.1.0 upload: streaming limits, isolation, cleanup and metadata.

All images, identities and storage are synthetic and disposable.
"""

from __future__ import annotations

import asyncio
import hashlib
import io
import struct
import threading
import time
import zlib
from pathlib import Path
from typing import Any

import httpx
import pytest
from PIL import Image, ImageCms, PngImagePlugin
from sqlalchemy import text

from backend.app.auth.supabase import VerifiedIdentity
from backend.app.authz.context import OwnerContext, UnconfiguredAuthenticator
from backend.app.db.session import Database
from backend.app.images.errors import WorkerFailed, WorkerTimeout
from backend.app.images.limits import LIMITS
from backend.app.images.service import DecoderService
from backend.app.images.supervisor import run_decode_worker
from backend.app.main import create_app
from backend.app.storage.service import PrivateStorage, StorageArea

SUB_A = "11111111-1111-4111-8111-111111111111"
SUB_B = "22222222-2222-4222-8222-222222222222"
TOKEN_A = "token-a-canary"
TOKEN_B = "token-b-canary"
EMAIL_A = "a@example.test"
EMAIL_B = "b@example.test"
BOUNDARY = "phase03d-test-boundary-7d3"
MIME_BY_FORMAT = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
EXT_BY_FORMAT = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}


class FakeAuthenticator:
    def __init__(self, identities: dict[str, VerifiedIdentity]) -> None:
        self.identities = identities

    def identify(self, request: object) -> VerifiedIdentity | None:
        values = request.headers.getlist("authorization")  # type: ignore[attr-defined]
        if len(values) != 1:
            return None
        scheme, separator, token = values[0].partition(" ")
        if not separator or scheme.lower() != "bearer" or not token:
            return None
        return self.identities.get(token)

    def authenticate(self, request: object) -> OwnerContext | None:
        identity = self.identify(request)
        return identity.owner if identity is not None else None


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


def room_headers(token: str = TOKEN_A, version: str | None = "2.1.0") -> dict[str, str]:
    result = {"Authorization": f"Bearer {token}"}
    if version is not None:
        result["Contract-Version"] = version
    return result


def project_headers(token: str = TOKEN_A) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}", "Contract-Version": "3.0.0"}


def multipart(
    *,
    name: str | None = "Sunlit living room",
    file_bytes: bytes | None = b"",
    file_mime: str | None = "image/jpeg",
    filename: str | None = "room.jpg",
    boundary: str = BOUNDARY,
    file_first: bool = False,
    extra_field: tuple[str, bytes] | None = None,
    duplicate_name: bool = False,
) -> bytes:
    parts: list[bytes] = []

    def field_part(field: str, value: bytes) -> bytes:
        return (
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="{field}"\r\n\r\n'
        ).encode("ascii") + value + b"\r\n"

    def file_part() -> bytes:
        disposition = f'Content-Disposition: form-data; name="file"'
        if filename is not None:
            disposition += f'; filename="{filename}"'
        headers = [disposition]
        if file_mime is not None:
            headers.append(f"Content-Type: {file_mime}")
        return (
            f"--{boundary}\r\n" + "\r\n".join(headers) + "\r\n\r\n"
        ).encode("ascii") + (file_bytes or b"") + b"\r\n"

    name_part = field_part("name", name.encode("utf-8")) if name is not None else b""
    file_payload = file_part() if file_bytes is not None else b""
    if file_first:
        parts.extend([file_payload, name_part])
    else:
        parts.extend([name_part, file_payload])
    if duplicate_name and name is not None:
        parts.append(field_part("name", b"Second name"))
    if extra_field is not None:
        parts.append(field_part(extra_field[0], extra_field[1]))
    return b"".join(parts) + f"--{boundary}--\r\n".encode("ascii")


def multipart_headers(token: str = TOKEN_A, boundary: str = BOUNDARY, version: str | None = "2.1.0") -> dict[str, str]:
    return {
        **room_headers(token, version),
        "Content-Type": f"multipart/form-data; boundary={boundary}",
    }


async def create_project(client: httpx.AsyncClient, token: str = TOKEN_A, name: str = "Project") -> str:
    response = await client.post("/projects", headers=project_headers(token), json={"name": name})
    assert response.status_code == 201, response.text
    return response.json()["project"]["id"]


async def upload(
    client: httpx.AsyncClient,
    project_id: str,
    file_bytes: bytes,
    *,
    token: str = TOKEN_A,
    name: str = "Sunlit living room",
    mime: str = "image/jpeg",
    filename: str | None = "room.jpg",
    version: str | None = "2.1.0",
    boundary: str = BOUNDARY,
    **kwargs: Any,
) -> httpx.Response:
    body = multipart(
        name=name, file_bytes=file_bytes, file_mime=mime, filename=filename,
        boundary=boundary, **kwargs,
    )
    return await client.post(
        f"/projects/{project_id}/rooms",
        headers=multipart_headers(token, boundary, version),
        content=body,
    )


def image_bytes(fmt: str, size: tuple[int, int] = (160, 120), *, color=(120, 90, 60), **save_kwargs: Any) -> bytes:
    buffer = io.BytesIO()
    image = Image.new("RGB", size, color)
    image.save(buffer, fmt, **save_kwargs)
    image.close()
    return buffer.getvalue()


def exif_bytes(orientation: int = 1, artist: str = "Private Artist") -> bytes:
    exif = Image.Exif()
    exif[274] = orientation
    exif[271] = "SyntheticCam"
    exif[272] = "Model X"
    exif[315] = artist
    exif[270] = "Private description"
    return exif.tobytes()


def icc_bytes() -> bytes:
    return ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()


def png_header(width: int, height: int) -> bytes:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IEND", b"")


def check_room_error(response: httpx.Response, status: int, code: str, version: str = "2.1.0") -> None:
    assert response.status_code == status, response.text
    assert response.headers["cache-control"] == "no-store"
    assert response.headers["contract-version"] == version
    assert response.headers["pragma"] == "no-cache"
    assert response.headers["vary"] == "Authorization"
    assert "access-control-allow-origin" not in response.headers
    body = response.json()
    assert set(body) == {"error"}
    error = body["error"]
    assert set(error) == {"code", "message", "correlationId", "recoverable"}
    assert error["code"] == code and error["message"]
    assert len(error["correlationId"]) == 32
    assert isinstance(error["recoverable"], bool)


def project_dir(storage_root: Path, project_id: str) -> Path:
    return storage_root / "projects" / project_id


def staging_entries(storage_root: Path, project_id: str) -> list[Path]:
    tmp = project_dir(storage_root, project_id) / "tmp"
    return list(tmp.iterdir()) if tmp.exists() else []


def published_files(storage_root: Path, project_id: str) -> list[Path]:
    root = project_dir(storage_root, project_id)
    if not root.exists():
        return []
    return [
        entry for area in ("originals", "working")
        if (root / area).exists()
        for entry in (root / area).iterdir()
    ]


async def room_rows(database: Database) -> list[Any]:
    with database.session() as session:
        return list(session.execute(text(
            "SELECT id, project_id, name, status, original_file_id, original_sha256, "
            "oriented_sha256, original_mime_type, original_size_bytes, oriented_file_id, "
            "source_width, source_height, width, height FROM rooms ORDER BY created_at, id"
        )).all())


# ---------------------------------------------------------------------------
# Authentication, contract, routing and isolation
# ---------------------------------------------------------------------------


@pytest.mark.anyio
async def test_upload_requires_auth_exact_version_and_post(client, authenticator, database, storage_root) -> None:
    project_id = await create_project(client)
    png = image_bytes("PNG")
    for token in ("bad-token", None):
        headers = multipart_headers(TOKEN_A)
        if token is None:
            headers.pop("Authorization")
        else:
            headers["Authorization"] = f"Bearer {token}"
        response = await client.post(
            f"/projects/{project_id}/rooms", headers=headers,
            content=multipart(file_bytes=png, file_mime="image/png", filename="room.png"),
        )
        check_room_error(response, 401, "UNAUTHENTICATED")
        assert response.headers["www-authenticate"] == "Bearer"

    for version in (None, "2.0.0", "2.1.1", "3.0.0"):
        response = await upload(client, project_id, png, mime="image/png", filename="room.png", version=version)
        check_room_error(response, 400, "INVALID_REQUEST", version="2.2.0")

    unconfigured = create_app(UnconfiguredAuthenticator(), database, PrivateStorage(storage_root))
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=unconfigured), base_url="http://local", trust_env=False,
    ) as denied:
        response = await upload(denied, project_id, png, mime="image/png", filename="room.png")
        check_room_error(response, 401, "UNAUTHENTICATED")

    wrong_method = await client.get(f"/projects/{project_id}/rooms", headers=room_headers())
    check_room_error(wrong_method, 405, "METHOD_NOT_ALLOWED")
    assert wrong_method.headers["allow"] == "POST"
    query = await client.post(
        f"/projects/{project_id}/rooms?x=1", headers=multipart_headers(), content=multipart(file_bytes=png),
    )
    check_room_error(query, 400, "INVALID_REQUEST")
    assert await room_rows(database) == []
    assert staging_entries(storage_root, project_id) == []


@pytest.mark.anyio
async def test_room_2_2_upload_and_legacy_2_1_upload_are_both_supported(client, database) -> None:
    """Room 2.2.0 adds preview without rejecting existing 2.1.0 upload clients."""
    project_id = await create_project(client)
    png = image_bytes("PNG")
    legacy = await upload(client, project_id, png, mime="image/png", filename="legacy.png", version="2.1.0")
    assert legacy.status_code == 201, legacy.text
    assert legacy.headers["contract-version"] == "2.1.0"
    current = await upload(
        client, project_id, png, mime="image/png", filename="current.png", version="2.2.0", name="Current upload",
    )
    assert current.status_code == 201, current.text
    assert current.headers["contract-version"] == "2.2.0"
    assert len(await room_rows(database)) == 2
    # Unrelated Project API contract stays at 3.0.0.
    detail = await client.get(f"/projects/{project_id}", headers=project_headers())
    assert detail.status_code == 200
    assert detail.headers["contract-version"] == "3.0.0"


@pytest.mark.anyio
async def test_upload_rejects_foreign_missing_and_deleted_projects_without_side_effects(
    client, database, storage_root,
) -> None:
    project_a = await create_project(client, TOKEN_A, "Owner A")
    project_b = await create_project(client, TOKEN_B, "Owner B")
    image = image_bytes("PNG")
    foreign = await upload(client, project_b, image, token=TOKEN_A, mime="image/png", filename="room.png")
    missing = await upload(client, "00000000-0000-4000-8000-000000000000", image, token=TOKEN_A, mime="image/png", filename="room.png")
    check_room_error(foreign, 404, "NOT_FOUND")
    check_room_error(missing, 404, "NOT_FOUND")
    assert foreign.json()["error"]["message"] == missing.json()["error"]["message"] == "Resource not found."
    assert project_b not in foreign.text and TOKEN_A not in foreign.text
    assert storage_entries(storage_root, project_b) == 0
    assert staging_entries(storage_root, project_b) == []
    assert staging_entries(storage_root, project_a) == []

    deleted = await client.delete(f"/projects/{project_a}", headers=project_headers(TOKEN_A))
    assert deleted.status_code == 204
    after_delete = await upload(client, project_a, image, token=TOKEN_A, mime="image/png", filename="room.png")
    check_room_error(after_delete, 404, "NOT_FOUND")
    assert await room_rows(database) == []
    assert staging_entries(storage_root, project_a) == []


def storage_entries(storage_root: Path, project_id: str) -> int:
    root = project_dir(storage_root, project_id)
    if not root.exists():
        return 0
    return len([entry for entry in root.rglob("*") if entry.is_file()])


# ---------------------------------------------------------------------------
# Multipart validation, format checks and decompression-bomb protection
# ---------------------------------------------------------------------------


@pytest.mark.anyio
async def test_invalid_multipart_requests_leave_no_state(client, database, storage_root) -> None:
    project_id = await create_project(client)
    png = image_bytes("PNG")
    bad_requests: list[tuple[dict[str, str], bytes]] = [
        ({**room_headers(), "Content-Type": "application/json"}, b"{}"),
        (room_headers(), multipart(file_bytes=png, file_mime="image/png")),
        ({**multipart_headers(), "Content-Type": "multipart/form-data"}, multipart(file_bytes=png)),
        ({**multipart_headers(), "Content-Type": f"multipart/form-data; boundary={BOUNDARY}; extra=1"}, multipart(file_bytes=png)),
        (multipart_headers(), multipart(name=None, file_bytes=png, file_mime="image/png")),
        (multipart_headers(), multipart(name="", file_bytes=png, file_mime="image/png")),
        (multipart_headers(), multipart(name="   ", file_bytes=png, file_mime="image/png")),
        (multipart_headers(), multipart(name="Bad\nname", file_bytes=png, file_mime="image/png")),
        (multipart_headers(), multipart(name="x" * 121, file_bytes=png, file_mime="image/png")),
        (multipart_headers(), multipart(name="ok", file_bytes=None, file_mime="image/png")),
        (multipart_headers(), multipart(name="ok", file_bytes=png, file_mime="image/png", duplicate_name=True)),
        (multipart_headers(), multipart(name="ok", file_bytes=png, file_mime="image/png", extra_field=("other", b"x"))),
        (multipart_headers(), b"not-multipart"),
        (multipart_headers(), multipart(name="ok", file_bytes=png, file_mime="image/png")[:-4]),
        (multipart_headers(), multipart(name="ok", file_bytes=png, file_mime=None)),
    ]
    for headers, content in bad_requests:
        response = await client.post(f"/projects/{project_id}/rooms", headers=headers, content=content)
        assert response.status_code in (400, 415), (response.status_code, response.text)
        assert response.headers["contract-version"] == "2.1.0"
        assert response.headers["cache-control"] == "no-store"
        assert response.json()["error"]["code"] in ("INVALID_REQUEST", "UNSUPPORTED_MEDIA_TYPE")
    assert await room_rows(database) == []
    assert sorted(p.name for p in staging_entries(storage_root, project_id)) == []


@pytest.mark.anyio
async def test_unsupported_formats_spoofing_and_declared_type_rules(client, database, storage_root) -> None:
    project_id = await create_project(client)
    heic = b"\x00\x00\x00\x18ftypheic\x00\x00\x00\x00mif1heic"
    declared_heic = await upload(client, project_id, heic, mime="image/heic", filename="room.heic")
    check_room_error(declared_heic, 415, "UNSUPPORTED_MEDIA_TYPE")
    disguised_heic = await upload(client, project_id, heic, mime="image/jpeg", filename="room.jpg")
    check_room_error(disguised_heic, 415, "UNSUPPORTED_IMAGE")

    for fmt in ("GIF", "BMP", "TIFF"):
        data = image_bytes(fmt)
        response = await upload(client, project_id, data, mime="image/png", filename="room.png")
        check_room_error(response, 415, "UNSUPPORTED_IMAGE")

    png = image_bytes("PNG")
    jpeg = image_bytes("JPEG")
    mismatch = await upload(client, project_id, png, mime="image/jpeg", filename="room.jpg")
    check_room_error(mismatch, 415, "UNSUPPORTED_IMAGE")

    # The signature and decoder format win over the filename when the declared type matches.
    png_named_jpg = await upload(client, project_id, png, mime="image/png", filename="room.jpg", name="PNG as jpg")
    assert png_named_jpg.status_code == 201, png_named_jpg.text
    jpeg_named_png = await upload(client, project_id, jpeg, mime="image/jpeg", filename="room.png", name="JPEG as png")
    assert jpeg_named_png.status_code == 201, jpeg_named_png.text
    assert png_named_jpg.json()["room"]["originalImage"]["mimeType"] == "image/png"
    assert jpeg_named_png.json()["room"]["originalImage"]["mimeType"] == "image/jpeg"

    truncated = jpeg[: len(jpeg) // 2]
    malformed = await upload(client, project_id, truncated, mime="image/jpeg")
    check_room_error(malformed, 400, "INVALID_IMAGE")
    empty = await upload(client, project_id, b"", mime="image/jpeg")
    check_room_error(empty, 400, "INVALID_IMAGE")
    assert len(await room_rows(database)) == 2
    assert staging_entries(storage_root, project_id) == []


@pytest.mark.anyio
async def test_decompression_bombs_animated_images_and_dimension_limits_are_rejected(
    client, database, storage_root,
) -> None:
    project_id = await create_project(client)
    for width, height, expected in (
        (8_001, 100, "The image is wider or taller than the 8,000 pixel limit."),
        (8_001, 3_000, "The image is larger than the 24 million pixel limit."),
        (6_000, 4_001, "The image is larger than the 24 million pixel limit."),
        (7_000, 7_000, "The image is larger than the 24 million pixel limit."),
        (100_000, 100_000, "The image is larger than the 24 million pixel limit."),
        (1, 100, "The image dimensions are not valid."),
    ):
        response = await upload(
            client, project_id, png_header(width, height), mime="image/png", filename="bomb.png",
        )
        check_room_error(response, 400, "INVALID_IMAGE")
        assert response.json()["error"]["message"] == expected

    # Animated WebP and APNG must be refused as multi-frame images.
    frames = [Image.new("RGB", (32, 32), color) for color in ((200, 0, 0), (0, 0, 200))]
    for fmt, mime, ext in (("WEBP", "image/webp", "webp"), ("PNG", "image/png", "png")):
        buffer = io.BytesIO()
        frames[0].save(buffer, fmt, save_all=True, append_images=frames[1:], duration=50, loop=0)
        response = await upload(client, project_id, buffer.getvalue(), mime=mime, filename=f"animated.{ext}")
        check_room_error(response, 415, "UNSUPPORTED_IMAGE")
        assert "multi-frame" in response.json()["error"]["message"].lower()

    exif_invalid = Image.Exif()
    exif_invalid[274] = 9
    bad_orientation = image_bytes("JPEG", exif=exif_invalid.tobytes())
    response = await upload(client, project_id, bad_orientation, mime="image/jpeg")
    check_room_error(response, 400, "INVALID_IMAGE")
    assert await room_rows(database) == []
    assert staging_entries(storage_root, project_id) == []
    assert storage_entries(storage_root, project_id) == 0


# ---------------------------------------------------------------------------
# Compressed-size boundary, multipart overhead and streaming
# ---------------------------------------------------------------------------


@pytest.mark.anyio
async def test_file_size_limit_is_independent_from_multipart_overhead(client, database, storage_root) -> None:
    project_id = await create_project(client)
    base = image_bytes("JPEG", (64, 48))
    at_limit = base + b"\x00" * (LIMITS.max_file_bytes - len(base))
    assert len(at_limit) == 50_000_000
    body_at_limit = multipart(file_bytes=at_limit, file_mime="image/jpeg")
    assert len(body_at_limit) < LIMITS.max_request_bytes
    accepted = await client.post(
        f"/projects/{project_id}/rooms", headers=multipart_headers(), content=body_at_limit,
    )
    assert accepted.status_code == 201, accepted.text
    assert accepted.json()["room"]["originalImage"]["sizeBytes"] == 50_000_000
    rows = await room_rows(database)
    assert len(rows) == 1
    assert rows[0].original_size_bytes == 50_000_000
    assert staging_entries(storage_root, project_id) == []

    over = at_limit + b"\x00"
    body_over = multipart(file_bytes=over, file_mime="image/jpeg")
    assert len(body_over) < LIMITS.max_request_bytes
    rejected = await client.post(
        f"/projects/{project_id}/rooms", headers=multipart_headers(), content=body_over,
    )
    check_room_error(rejected, 413, "FILE_TOO_LARGE")
    assert len(await room_rows(database)) == 1
    assert staging_entries(storage_root, project_id) == []

    # Declared or actual body size over the multipart request cap is rejected before staging.
    from backend.app.images.errors import UploadError
    from backend.app.images.multipart import check_content_length

    with pytest.raises(UploadError) as excinfo:
        check_content_length([str(LIMITS.max_request_bytes + 1)])
    assert excinfo.value.status_code == 413 and excinfo.value.code == "FILE_TOO_LARGE"
    for bad in (["abc"], ["-1"], ["1", "2"]):
        with pytest.raises(UploadError) as excinfo:
            check_content_length(bad)
        assert excinfo.value.status_code == 400
    assert check_content_length([str(LIMITS.max_request_bytes)]) == LIMITS.max_request_bytes
    assert len(await room_rows(database)) == 1
    assert staging_entries(storage_root, project_id) == []


# ---------------------------------------------------------------------------
# Orientation, colour, ICC handling and metadata removal
# ---------------------------------------------------------------------------


def _classify(rgb: tuple[int, int, int]) -> str:
    palette = {"red": (220, 20, 20), "green": (20, 200, 20), "blue": (20, 20, 220), "yellow": (220, 220, 20)}
    return min(palette, key=lambda name: sum((rgb[i] - palette[name][i]) ** 2 for i in range(3)))


@pytest.mark.anyio
async def test_all_exif_orientations_apply_once_with_correct_corners(client, database, storage, storage_root) -> None:
    project_id = await create_project(client)
    expected = {
        1: ((40, 30), ("red", "green", "blue", "yellow")),
        2: ((40, 30), ("green", "red", "yellow", "blue")),
        3: ((40, 30), ("yellow", "blue", "green", "red")),
        4: ((40, 30), ("blue", "yellow", "red", "green")),
        5: ((30, 40), ("red", "blue", "green", "yellow")),
        6: ((30, 40), ("blue", "red", "yellow", "green")),
        7: ((30, 40), ("yellow", "green", "blue", "red")),
        8: ((30, 40), ("green", "yellow", "red", "blue")),
    }
    for orientation in range(1, 9):
        source = Image.new("RGB", (40, 30))
        source.paste((220, 20, 20), (0, 0, 20, 15))
        source.paste((20, 200, 20), (20, 0, 40, 15))
        source.paste((20, 20, 220), (0, 15, 20, 30))
        source.paste((220, 220, 20), (20, 15, 40, 30))
        buffer = io.BytesIO()
        source.save(buffer, "JPEG", quality=95, exif=exif_bytes(orientation))
        source.close()
        original = buffer.getvalue()
        response = await upload(
            client, project_id, original, mime="image/jpeg", name=f"Orientation {orientation}",
        )
        assert response.status_code == 201, (orientation, response.text)
        room = response.json()["room"]
        expected_size, expected_corners = expected[orientation]
        assert (room["sourceWidth"], room["sourceHeight"]) == (40, 30)
        assert (room["width"], room["height"]) == expected_size
        rows = await room_rows(database)
        row = next(item for item in rows if item.id == room["id"])
        preview_bytes = storage.read_object(
            project_id, StorageArea.WORKING, row.oriented_file_id,
            expected_sha256=row.oriented_sha256,
        )
        with Image.open(io.BytesIO(preview_bytes)) as preview:
            assert preview.size == expected_size
            assert preview.info.keys() <= {"jfif", "jfif_version", "jfif_unit", "jfif_density", "dpi"}
            width, height = preview.size
            points = [
                (width // 4, height // 4),
                (3 * width // 4, height // 4),
                (width // 4, 3 * height // 4),
                (3 * width // 4, 3 * height // 4),
            ]
            corners = tuple(_classify(preview.convert("RGB").getpixel(point)) for point in points)
        assert corners == expected_corners, orientation
        stored_original = storage.read_object(
            project_id, StorageArea.ORIGINALS, row.original_file_id,
            expected_sha256=row.original_sha256,
        )
        assert stored_original == original
        assert b"Private Artist" in stored_original
        assert b"Private Artist" not in preview_bytes
        assert (await room_rows(database)).__len__() == orientation
    assert staging_entries(storage_root, project_id) == []
    assert len(published_files(storage_root, project_id)) == 16


@pytest.mark.anyio
async def test_metadata_is_stripped_for_jpeg_png_and_webp_and_icc_is_normalized(
    client, database, storage, storage_root,
) -> None:
    project_id = await create_project(client)
    icc = icc_bytes()
    png_info = PngImagePlugin.PngInfo()
    png_info.add_text("Author", "Private Author")
    png_info.add_text("Comment", "synthetic-private-marker")

    fixtures: list[tuple[str, bytes, str, bytes]] = []
    fixtures.append((
        "JPEG",
        image_bytes("JPEG", exif=exif_bytes(1), icc_profile=icc),
        "image/jpeg",
        b"Private Artist",
    ))
    png_buffer = io.BytesIO()
    image = Image.new("RGB", (120, 90), (90, 140, 110))
    image.save(png_buffer, "PNG", pnginfo=png_info, icc_profile=icc)
    image.close()
    fixtures.append(("PNG", png_buffer.getvalue(), "image/png", b"Private Author"))
    fixtures.append((
        "WEBP",
        image_bytes("WEBP", exif=exif_bytes(1), icc_profile=icc),
        "image/webp",
        b"Private Artist",
    ))

    for fmt, data, mime, marker in fixtures:
        response = await upload(
            client, project_id, data, mime=mime, filename=f"meta.{EXT_BY_FORMAT[fmt]}", name=f"{fmt} metadata",
        )
        assert response.status_code == 201, (fmt, response.text)
        room = response.json()["room"]
        rows = await room_rows(database)
        row = next(item for item in rows if item.id == room["id"])
        preview_bytes = storage.read_object(
            project_id, StorageArea.WORKING, row.oriented_file_id,
            expected_sha256=row.oriented_sha256,
        )
        assert marker in storage.read_object(project_id, StorageArea.ORIGINALS, row.original_file_id)
        assert marker not in preview_bytes
        for residual in (b"Exif", b"Exif\x00\x00", b"http://ns.adobe.com/xap", b"ICC_PROFILE", b"iCCP", marker):
            assert residual not in preview_bytes
        with Image.open(io.BytesIO(preview_bytes)) as preview:
            assert preview.info.keys() <= {"jfif", "jfif_version", "jfif_unit", "jfif_density", "dpi"}
            assert preview.info.get("icc_profile") is None
            rgb = preview.convert("RGB")
            pixel = rgb.getpixel((10, 10))
            # A valid sRGB profile preserves the source colour within JPEG tolerance.
            expected_pixel = (90, 140, 110) if fmt == "PNG" else (120, 90, 60)
            assert all(abs(pixel[i] - expected_pixel[i]) <= 8 for i in range(3)), (fmt, pixel)
    assert staging_entries(storage_root, project_id) == []


@pytest.mark.anyio
async def test_alpha_is_flattened_on_warm_ivory_and_cmyk_converts_to_rgb(
    client, database, storage, storage_root,
) -> None:
    project_id = await create_project(client)
    rgba = Image.new("RGBA", (80, 60), (0, 0, 0, 0))
    rgba.paste((20, 200, 20, 255), (0, 0, 40, 60))
    buf = io.BytesIO()
    rgba.save(buf, "PNG")
    rgba.close()
    response = await upload(client, project_id, buf.getvalue(), mime="image/png", filename="alpha.png")
    assert response.status_code == 201, response.text
    rows = await room_rows(database)
    row = next(item for item in rows if item.id == response.json()["room"]["id"])
    preview = storage.read_object(project_id, StorageArea.WORKING, row.oriented_file_id)
    with Image.open(io.BytesIO(preview)) as image:
        right = image.convert("RGB").getpixel((70, 30))
        assert all(abs(right[i] - (248, 243, 234)[i]) <= 8 for i in range(3)), right

    cmyk = Image.new("CMYK", (60, 40), (0, 120, 200, 0))
    buf = io.BytesIO()
    cmyk.save(buf, "JPEG", quality=95)
    cmyk.close()
    response = await upload(client, project_id, buf.getvalue(), mime="image/jpeg", filename="cmyk.jpg")
    assert response.status_code == 201, response.text
    rows = await room_rows(database)
    row = next(item for item in rows if item.id == response.json()["room"]["id"])
    preview = storage.read_object(project_id, StorageArea.WORKING, row.oriented_file_id)
    with Image.open(io.BytesIO(preview)) as image:
        assert image.mode == "RGB"
        pixel = image.getpixel((30, 20))
        assert pixel[0] > pixel[1] or pixel[2] > 100
    assert staging_entries(storage_root, project_id) == []


# ---------------------------------------------------------------------------
# Revised ADR-014 limits: 24 MP formats, 8,000 px side, RGBA 96 MB estimate
# ---------------------------------------------------------------------------


def _smooth_rgb(width: int, height: int, mode: str = "RGB") -> Image.Image:
    gradient = Image.linear_gradient("L").resize((width, height))
    if mode == "RGBA":
        image = Image.merge("RGBA", (gradient, gradient, gradient, Image.new("L", (width, height), 255)))
    else:
        image = Image.merge("RGB", (gradient, gradient.point(lambda value: 255 - value), gradient))
    gradient.close()
    return image


@pytest.mark.anyio
@pytest.mark.parametrize(("fmt", "mime"), [("JPEG", "image/jpeg"), ("PNG", "image/png"), ("WEBP", "image/webp")])
async def test_24_megapixel_images_pass_under_enforced_memory_limit(
    client, database, storage_root, fmt: str, mime: str,
) -> None:
    project_id = await create_project(client)
    image = _smooth_rgb(6_000, 4_000)
    buffer = io.BytesIO()
    save_kwargs = {"quality": 82} if fmt in ("JPEG", "WEBP") else {"compress_level": 6}
    image.save(buffer, fmt, **save_kwargs)
    image.close()
    data = buffer.getvalue()
    assert len(data) < LIMITS.max_file_bytes
    response = await upload(
        client, project_id, data, mime=mime, filename=f"24mp.{EXT_BY_FORMAT[fmt]}", name=f"24 MP {fmt}",
    )
    assert response.status_code == 201, (fmt, response.text)
    room = response.json()["room"]
    assert (room["sourceWidth"], room["sourceHeight"]) == (6_000, 4_000)
    assert (room["width"], room["height"]) == (6_000, 4_000)
    assert "masks" not in room
    assert len(await room_rows(database)) == 1
    assert staging_entries(storage_root, project_id) == []


@pytest.mark.anyio
async def test_8000_pixel_boundary_high_detail_image_and_24mp_rgba_pass(client, database, storage_root) -> None:
    project_id = await create_project(client)
    width, height = 8_000, 3_000
    noise = Image.effect_noise((width, height), 35).convert("L")
    image = Image.merge("RGB", (noise, noise.rotate(90), noise))
    from PIL import ImageDraw

    draw = ImageDraw.Draw(image)
    for x in range(0, width, 400):
        draw.rectangle([x, 0, x + 180, height], outline=(255, 220, 160), width=4)
    buffer = io.BytesIO()
    image.save(buffer, "JPEG", quality=80, optimize=True)
    image.close()
    noise.close()
    data = buffer.getvalue()
    assert len(data) < LIMITS.max_file_bytes
    response = await upload(
        client, project_id, data, mime="image/jpeg", filename="boundary.jpg", name="8000 px boundary",
    )
    assert response.status_code == 201, response.text
    room = response.json()["room"]
    assert (room["sourceWidth"], room["sourceHeight"]) == (8_000, 3_000)

    rgba = _smooth_rgb(6_000, 4_000, "RGBA")
    buffer = io.BytesIO()
    rgba.save(buffer, "PNG", compress_level=6)
    rgba.close()
    response = await upload(
        client, project_id, buffer.getvalue(), mime="image/png", filename="rgba.png", name="24 MP RGBA",
    )
    assert response.status_code == 201, response.text
    assert response.json()["room"]["width"] == 6_000
    assert len(await room_rows(database)) == 2
    assert staging_entries(storage_root, project_id) == []


# ---------------------------------------------------------------------------
# Persistence, reload consistency, original integrity and cleanup
# ---------------------------------------------------------------------------


@pytest.mark.anyio
async def test_success_response_shape_persistence_and_reload(client, database, storage, storage_root) -> None:
    project_id = await create_project(client, TOKEN_A, "Reload project")
    original = image_bytes("JPEG", (320, 240), quality=90, exif=exif_bytes(6))
    response = await upload(client, project_id, original, name="Reading corner")
    assert response.status_code == 201, response.text
    assert response.headers["contract-version"] == "2.1.0"
    assert response.headers["cache-control"] == "no-store"
    body = response.json()
    assert set(body) == {"room"}
    room = body["room"]
    assert set(room) == {
        "id", "projectId", "name", "originalImage", "originalImageHash",
        "sourceWidth", "sourceHeight", "orientedSha256", "width", "height",
        "createdAt", "updatedAt", "status",
    }
    assert room["projectId"] == project_id and room["name"] == "Reading corner"
    assert room["status"] == "ready"
    assert (room["sourceWidth"], room["sourceHeight"]) == (320, 240)
    assert (room["width"], room["height"]) == (240, 320)
    original_ref = room["originalImage"]
    assert set(original_ref) == {"fileId", "mimeType", "sizeBytes", "sha256", "uploadedAt"}
    assert original_ref["mimeType"] == "image/jpeg"
    assert original_ref["sizeBytes"] == len(original)
    assert original_ref["sha256"] == hashlib.sha256(original).hexdigest() == room["originalImageHash"]
    assert original_ref["uploadedAt"] == room["createdAt"]
    for marker in (TOKEN_A, EMAIL_A, "storage", "C:/", "Private Artist"):
        assert marker not in response.text

    rows = await room_rows(database)
    assert len(rows) == 1
    row = rows[0]
    assert row.original_file_id == original_ref["fileId"]
    assert row.original_sha256 == row.original_sha256.lower() == room["originalImageHash"]
    assert row.oriented_sha256 == room["orientedSha256"]
    assert row.original_mime_type == "image/jpeg"
    assert row.original_size_bytes == len(original)
    assert row.oriented_file_id and len(row.oriented_file_id) == 32
    assert storage.read_object(
        project_id, StorageArea.ORIGINALS, row.original_file_id, expected_sha256=row.original_sha256,
    ) == original
    preview = storage.read_object(
        project_id, StorageArea.WORKING, row.oriented_file_id, expected_sha256=row.oriented_sha256,
    )
    assert b"Private Artist" not in preview
    assert staging_entries(storage_root, project_id) == []
    assert len(published_files(storage_root, project_id)) == 2

    detail = await client.get(f"/projects/{project_id}", headers=project_headers())
    assert detail.status_code == 200
    detail_body = detail.json()
    assert detail_body["project"]["metadata"]["roomCount"] == 1
    assert detail_body["rooms"] == [{"id": room["id"], "name": "Reading corner", "status": "ready"}]
    listing = await client.get("/projects", headers=project_headers())
    assert listing.json()["projects"][0]["metadata"]["roomCount"] == 1

    stored_original = storage.read_object(
        project_id, StorageArea.ORIGINALS, row.original_file_id, expected_sha256=row.original_sha256,
    )
    assert hashlib.sha256(stored_original).hexdigest() == room["originalImageHash"]
    assert len(await room_rows(database)) == 1


@pytest.mark.anyio
async def test_timeout_hard_crash_low_memory_and_busy_cleanup(client, app, database, storage, storage_root) -> None:
    project_id = await create_project(client)
    valid = image_bytes("JPEG")

    def timed_out_runner(_input, output, mime, *, timeout_seconds):
        return run_decode_worker(
            _input, output, mime, timeout_seconds=0.4,
            command=[__import__("sys").executable, "-c", "import time; time.sleep(30)"],
        )

    original_service = app.state.decoder_service
    app.state.decoder_service = DecoderService(
        storage, database, runner=timed_out_runner, memory_probe=lambda: 4 * 1024**3,
    )
    started = time.perf_counter()
    timed_out = await upload(client, project_id, valid)
    elapsed = time.perf_counter() - started
    check_room_error(timed_out, 400, "INVALID_IMAGE")
    assert "15 second" in timed_out.json()["error"]["message"]
    assert elapsed < 10
    assert await room_rows(database) == []
    assert staging_entries(storage_root, project_id) == []
    assert storage_entries(storage_root, project_id) == 0

    def crashed_runner(input_path, output, mime, *, timeout_seconds):
        return run_decode_worker(
            input_path, output, mime, timeout_seconds=5,
            command=[__import__("sys").executable, "-c", "import os; os._exit(77)"],
        )

    app.state.decoder_service = DecoderService(
        storage, database, runner=crashed_runner, memory_probe=lambda: 4 * 1024**3,
    )
    crashed = await upload(client, project_id, valid)
    check_room_error(crashed, 500, "INTERNAL_ERROR")
    assert await room_rows(database) == []
    assert staging_entries(storage_root, project_id) == []
    assert storage_entries(storage_root, project_id) == 0

    calls = {"count": 0}

    def should_not_run(*_args, **_kwargs):
        calls["count"] += 1
        raise AssertionError("Decoder must not start without headroom")

    app.state.decoder_service = DecoderService(
        storage, database, runner=should_not_run, memory_probe=lambda: 512 * 1024 * 1024,
    )
    low_memory = await upload(client, project_id, valid)
    check_room_error(low_memory, 503, "SERVICE_UNAVAILABLE")
    assert calls["count"] == 0
    assert staging_entries(storage_root, project_id) == []

    # One active decoder: a second upload receives an immediate recoverable busy response.
    worker_started = threading.Event()
    release_worker = threading.Event()

    def blocking_runner(input_path, output, mime, *, timeout_seconds):
        worker_started.set()
        assert release_worker.wait(10)
        return run_decode_worker(input_path, output, mime, timeout_seconds=timeout_seconds)

    app.state.decoder_service = DecoderService(
        storage, database, runner=blocking_runner, memory_probe=lambda: 4 * 1024**3,
    )
    first_task = asyncio.create_task(upload(client, project_id, valid, name="First room"))
    reached = await asyncio.to_thread(worker_started.wait, 8)
    assert reached
    busy_started = time.perf_counter()
    busy = await upload(client, project_id, valid, name="Second room")
    busy_elapsed = time.perf_counter() - busy_started
    check_room_error(busy, 503, "SERVICE_UNAVAILABLE")
    assert busy.headers["retry-after"] == "1"
    assert busy.json()["error"]["recoverable"] is True
    assert busy_elapsed < 3
    release_worker.set()
    first = await first_task
    assert first.status_code == 201, first.text
    assert len(await room_rows(database)) == 1
    assert staging_entries(storage_root, project_id) == []
    app.state.decoder_service = original_service


@pytest.mark.anyio
async def test_database_failure_compensates_published_files(
    client, app, database, storage, storage_root, monkeypatch,
) -> None:
    from backend.app.images import service as service_module

    project_id = await create_project(client)
    original = image_bytes("PNG")

    def fail_create_room(*_args, **_kwargs):
        raise RuntimeError("simulated transaction failure")

    monkeypatch.setattr(service_module, "create_room", fail_create_room)
    response = await upload(client, project_id, original, mime="image/png", filename="room.png")
    check_room_error(response, 500, "INTERNAL_ERROR")
    assert await room_rows(database) == []
    assert staging_entries(storage_root, project_id) == []
    assert storage_entries(storage_root, project_id) == 0


@pytest.mark.anyio
async def test_backend_restart_sweeps_abandoned_staging(
    authenticator, database, storage, storage_root,
) -> None:
    project_id = "12345678-1234-4234-8234-123456789abc"
    token, staging = storage.create_staging_directory(project_id)
    (staging / "original.bin").write_bytes(b"partial")
    (staging / "preview.jpg").write_bytes(b"partial")
    assert storage.cleanup_all_staging() == 1
    assert not staging.exists()

    # Simulate a crash that left staging behind, then create a fresh app (restart path).
    token, staging = storage.create_staging_directory(project_id)
    (staging / "original.bin").write_bytes(b"orphan")
    create_app(authenticator, database, storage)
    assert not staging.exists()
    assert storage_entries(storage_root, project_id) == 0

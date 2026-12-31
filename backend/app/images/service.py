"""Room photograph upload pipeline: validation, bounded decode, storage and DB.

One decoder slot is available per application process. Callers acquire the
non-blocking slot before staging bytes and release it after cleanup. The worker
writes only inside the parent-owned staging directory. Published originals and
derivatives are compensated if the database transaction fails.
"""

from __future__ import annotations

import hashlib
import os
import stat
import threading
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from ..authz.access import create_room
from ..authz.context import OwnerContext
from ..db.session import Database
from ..storage.errors import StorageError
from ..storage.service import PrivateStorage, StorageArea
from .errors import (
    DecoderBusy,
    InsufficientMemory,
    UploadError,
    WorkerFailed,
    WorkerRejected,
    WorkerTimeout,
)
from .limits import LIMITS, MAX_PREVIEW_BYTES, DecoderLimits
from .multipart import MultipartUpload
from .resources import available_memory_bytes
from .supervisor import run_decode_worker

_REJECTIONS: dict[str, tuple[int, str, str]] = {
    "EMPTY_FILE": (400, "INVALID_IMAGE", "The image file is empty."),
    "UNSUPPORTED_FORMAT": (415, "UNSUPPORTED_IMAGE", "Only JPEG, PNG and WebP images are supported."),
    "FORMAT_MISMATCH": (415, "UNSUPPORTED_IMAGE", "The file content does not match the declared image type."),
    "INVALID_DIMENSIONS": (400, "INVALID_IMAGE", "The image dimensions are not valid."),
    "DIMENSION_LIMIT": (400, "INVALID_IMAGE", "The image is wider or taller than the 8,000 pixel limit."),
    "PIXEL_LIMIT": (400, "INVALID_IMAGE", "The image is larger than the 24 million pixel limit."),
    "DECODED_BYTES_LIMIT": (400, "INVALID_IMAGE", "The image is larger than the safe decoded size limit."),
    "MULTI_FRAME_IMAGE": (415, "UNSUPPORTED_IMAGE", "Animated and multi-frame images are not supported."),
    "INVALID_ORIENTATION": (400, "INVALID_IMAGE", "The image has an invalid orientation tag."),
    "MALFORMED_IMAGE": (400, "INVALID_IMAGE", "The image is damaged or incomplete."),
    "RESOURCE_LIMIT": (400, "INVALID_IMAGE", "The image could not be processed within the safe memory limit."),
    "FILE_TOO_LARGE": (413, "FILE_TOO_LARGE", "The photograph is larger than the 50 MB limit."),
    "PREVIEW_SIZE_LIMIT": (400, "INVALID_IMAGE", "The processed preview is larger than the 10 MB limit."),
}


@dataclass(frozen=True)
class RoomUploadOutcome:
    id: str
    project_id: str
    name: str
    original_file_id: str
    original_sha256: str
    original_mime_type: str
    original_size_bytes: int
    source_width: int
    source_height: int
    oriented_sha256: str
    width: int
    height: int
    created_at: str
    updated_at: str
    status: str


def scan_metadata_free_jpeg(data: bytes) -> bool:
    """Return True only for a complete JPEG header with no EXIF/XMP/ICC/comment."""
    if len(data) < 4 or data[:2] != b"\xff\xd8" or data[-2:] != b"\xff\xd9":
        return False
    index = 2
    seen_app0 = False
    saw_sos = False
    while index < len(data):
        if data[index] != 0xFF:
            return False
        while index < len(data) and data[index] == 0xFF:
            index += 1
        if index >= len(data):
            return False
        marker = data[index]
        index += 1
        if marker == 0xDA:
            saw_sos = True
            break
        if marker == 0xD9:
            break
        if marker == 0x01 or 0xD0 <= marker <= 0xD8:
            continue
        if index + 2 > len(data):
            return False
        length = int.from_bytes(data[index : index + 2], "big")
        if length < 2 or index + length > len(data):
            return False
        if marker == 0xFE or 0xE1 <= marker <= 0xEF:
            return False
        if marker == 0xE0:
            if seen_app0:
                return False
            seen_app0 = True
        index += length
    return saw_sos and True


def _require_int(payload: dict[str, Any], key: str, low: int, high: int) -> int:
    value = payload.get(key)
    if isinstance(value, bool) or not isinstance(value, int) or not low <= value <= high:
        raise WorkerFailed("Worker returned an invalid field.")
    return value


class DecoderService:
    """One active upload decoder with immediate busy refusal."""

    def __init__(
        self,
        storage: PrivateStorage,
        database: Database,
        *,
        limits: DecoderLimits = LIMITS,
        runner: Callable[..., dict] = run_decode_worker,
        memory_probe: Callable[[], int | None] = available_memory_bytes,
    ) -> None:
        self.storage = storage
        self.database = database
        self.limits = limits
        self._runner = runner
        self._memory_probe = memory_probe
        self._slot = threading.Lock()

    def try_acquire(self) -> None:
        if not self._slot.acquire(blocking=False):
            raise DecoderBusy()
        return None

    def release(self) -> None:
        self._slot.release()

    def check_headroom(self) -> None:
        available = self._memory_probe()
        if available is None or available < self.limits.required_available_bytes:
            raise InsufficientMemory()

    def _check_worker_result(
        self,
        result: dict[str, Any],
        upload: MultipartUpload,
        output_path: Path,
    ) -> tuple[dict[str, Any], bytes]:
        if result.get("ok") is not True:
            raise WorkerFailed("Worker did not complete.")
        if result.get("kind") not in ("jpeg", "png", "webp"):
            raise WorkerFailed("Worker returned an invalid format.")
        orientation = _require_int(result, "orientation", 1, 8)
        source_width = _require_int(result, "sourceWidth", 2, self.limits.max_side)
        source_height = _require_int(result, "sourceHeight", 2, self.limits.max_side)
        oriented_width = _require_int(result, "orientedWidth", 2, self.limits.max_side)
        oriented_height = _require_int(result, "orientedHeight", 2, self.limits.max_side)
        preview_width = _require_int(result, "previewWidth", 2, self.limits.preview_max_side)
        preview_height = _require_int(result, "previewHeight", 2, self.limits.preview_max_side)
        if source_width * source_height > self.limits.max_pixels:
            raise WorkerFailed("Worker dimensions exceed the pixel limit.")
        if oriented_width * oriented_height > self.limits.max_pixels:
            raise WorkerFailed("Worker orientation dimensions are invalid.")
        if sorted((source_width, source_height)) != sorted((oriented_width, oriented_height)):
            raise WorkerFailed("Worker orientation dimensions do not match.")
        if max(preview_width, preview_height) > self.limits.preview_max_side:
            raise WorkerFailed("Preview exceeds the long-edge limit.")
        estimated = _require_int(result, "estimatedDecodedBytes", 1, self.limits.max_decoded_bytes)
        if estimated != source_width * source_height * 4:
            raise WorkerFailed("Worker decoded RGBA estimate is invalid.")
        if result.get("originalSha256") != upload.file_sha256:
            raise WorkerFailed("Staged original digest changed before decode.")
        if result.get("originalSizeBytes") != upload.file_size:
            raise WorkerFailed("Staged original size changed before decode.")

        try:
            stat_result = os.lstat(output_path)
        except OSError:
            raise WorkerFailed("Worker produced no preview.") from None
        if (
            stat.S_ISLNK(stat_result.st_mode)
            or not stat.S_ISREG(stat_result.st_mode)
            or stat_result.st_size <= 0
            or stat_result.st_size > MAX_PREVIEW_BYTES
        ):
            raise WorkerFailed("Worker preview is not a valid regular file.")
        preview = output_path.read_bytes()
        if len(preview) > MAX_PREVIEW_BYTES:
            raise WorkerFailed("Worker preview is too large.")
        digest = hashlib.sha256(preview).hexdigest()
        if result.get("derivativeSha256") != digest:
            raise WorkerFailed("Worker preview digest does not match.")
        if result.get("derivativeSizeBytes") != len(preview):
            raise WorkerFailed("Worker preview size does not match.")
        if not scan_metadata_free_jpeg(preview):
            raise WorkerFailed("Worker preview contains unsupported metadata.")
        return result, preview

    def process_staged(
        self,
        owner: OwnerContext,
        project_id: str,
        upload: MultipartUpload,
        staging_dir: Path,
    ) -> RoomUploadOutcome:
        """Decode one staged upload and persist the room. Caller holds the slot."""
        self.check_headroom()
        output_path = staging_dir / "preview.jpg"
        try:
            result = self._runner(
                upload.file_path,
                output_path,
                upload.declared_mime,
                timeout_seconds=self.limits.timeout_seconds,
            )
        except WorkerTimeout:
            raise UploadError(
                400, "INVALID_IMAGE",
                "The image could not be processed within the 15 second limit.",
                recoverable=True,
            ) from None
        except WorkerRejected as exc:
            details = _REJECTIONS.get(exc.code)
            if details is None:
                raise WorkerFailed("Worker rejected the image for an unknown reason.") from None
            status, code, message = details
            raise UploadError(status, code, message, recoverable=True) from None
        except WorkerFailed:
            raise
        except MemoryError:
            raise UploadError(
                400, "INVALID_IMAGE", "The image could not be processed within the safe memory limit.",
                recoverable=True,
            ) from None
        except Exception:
            raise WorkerFailed("Worker execution failed.") from None

        checked, preview = self._check_worker_result(result, upload, output_path)
        original_stored = None
        derivative_stored = None
        try:
            try:
                with open(upload.file_path, "rb") as original_file:
                    original_stored = self.storage.put_original(
                        project_id,
                        original_file,
                        max_bytes=self.limits.max_file_bytes,
                    )
                if (
                    original_stored.sha256 != upload.file_sha256
                    or original_stored.size_bytes != upload.file_size
                ):
                    raise WorkerFailed("Stored original does not match staged bytes.")
                derivative_stored = self.storage.put_object(
                    project_id,
                    StorageArea.WORKING,
                    preview,
                    max_bytes=MAX_PREVIEW_BYTES,
                )
                if derivative_stored.sha256 != checked["derivativeSha256"]:
                    raise WorkerFailed("Stored preview does not match validated preview.")
            except StorageError:
                raise WorkerFailed("Private storage could not save the photograph.") from None

            payload = {
                "name": upload.name,
                "original_file_id": original_stored.file_id,
                "original_sha256": original_stored.sha256,
                "oriented_sha256": derivative_stored.sha256,
                "source_width": checked["sourceWidth"],
                "source_height": checked["sourceHeight"],
                "width": checked["orientedWidth"],
                "height": checked["orientedHeight"],
                "original_mime_type": upload.declared_mime,
                "original_size_bytes": original_stored.size_bytes,
                "oriented_file_id": derivative_stored.file_id,
            }
            with self.database.transaction() as session:
                room = create_room(session, owner, project_id, payload)
                room.status = "ready"
                session.flush()
                outcome = RoomUploadOutcome(
                    id=room.id,
                    project_id=room.project_id,
                    name=room.name,
                    original_file_id=original_stored.file_id,
                    original_sha256=original_stored.sha256,
                    original_mime_type=upload.declared_mime,
                    original_size_bytes=original_stored.size_bytes,
                    source_width=room.source_width,
                    source_height=room.source_height,
                    oriented_sha256=derivative_stored.sha256,
                    width=room.width,
                    height=room.height,
                    created_at=room.created_at,
                    updated_at=room.updated_at,
                    status=room.status,
                )
            return outcome
        except BaseException:
            if derivative_stored is not None:
                try:
                    self.storage.remove_unpublished(
                        project_id, StorageArea.WORKING, derivative_stored.file_id
                    )
                except Exception:
                    pass
            if original_stored is not None:
                try:
                    self.storage.remove_unpublished(
                        project_id, StorageArea.ORIGINALS, original_stored.file_id
                    )
                except Exception:
                    pass
            raise

"""Bounded streaming multipart parser for the room upload route.

The parser writes file bytes directly to private staging and never holds an
unrestricted upload body in memory. It accepts exactly one `name` field and one
`file` field, enforces the file limit independently from multipart overhead,
and rejects malformed, duplicated, truncated or extra content.
"""

from __future__ import annotations

import hashlib
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .errors import UploadError
from .limits import LIMITS, SUPPORTED_MIME, DecoderLimits

_TOKEN = re.compile(r"[A-Za-z0-9!#$%&'*+.^_`|~-]+")
_BOUNDARY = re.compile(r"[A-Za-z0-9'()+_,\-./:=? ]{1,70}")
_NAME_MAX_CHARS = 120
_NAME_MAX_BYTES = 480
_HEADER_MAX_BYTES = 8_192


@dataclass(frozen=True)
class MultipartUpload:
    name: str
    file_path: Path
    declared_mime: str
    file_size: int
    file_sha256: str


def _invalid(message: str = "The upload request is not valid.") -> UploadError:
    return UploadError(400, "INVALID_REQUEST", message, recoverable=True)


def _too_large(message: str = "The photograph is larger than the 50 MB limit.") -> UploadError:
    return UploadError(413, "FILE_TOO_LARGE", message, recoverable=True)


def parse_multipart_content_type(values: list[str]) -> str | None:
    """Return the validated boundary, or None when Content-Type is not multipart."""
    if len(values) != 1:
        return None
    parts = values[0].split(";")
    if parts[0].strip().lower() != "multipart/form-data":
        return None
    boundary: str | None = None
    for raw in parts[1:]:
        name, separator, value = raw.partition("=")
        key = name.strip().lower()
        if not separator or key != "boundary" or boundary is not None:
            return None
        candidate = value.strip()
        if len(candidate) >= 2 and candidate[0] == '"' and candidate[-1] == '"':
            candidate = candidate[1:-1]
        if _BOUNDARY.fullmatch(candidate) is None or candidate.endswith(" "):
            return None
        boundary = candidate
    return boundary


def check_content_length(values: list[str], limits: DecoderLimits = LIMITS) -> int | None:
    if not values:
        return None
    if len(values) != 1:
        raise _invalid()
    raw = values[0].strip()
    if not raw.isascii() or not raw.isdigit() or len(raw) > 18:
        raise _invalid()
    value = int(raw)
    if value > limits.max_request_bytes:
        raise _too_large("The upload request is larger than the allowed limit.")
    return value


def _parse_disposition(value: str) -> tuple[str, dict[str, str]]:
    parts: list[str] = []
    current: list[str] = []
    quoted = False
    escaped = False
    for char in value:
        if escaped:
            current.append(char)
            escaped = False
            continue
        if quoted and char == "\\":
            escaped = True
            continue
        if char == '"':
            quoted = not quoted
            current.append(char)
            continue
        if char == ";" and not quoted:
            parts.append("".join(current))
            current = []
            continue
        current.append(char)
    if quoted or escaped:
        raise _invalid()
    parts.append("".join(current))
    if not parts or parts[0].strip().lower() != "form-data":
        raise _invalid()
    params: dict[str, str] = {}
    for raw in parts[1:]:
        name, separator, value = raw.partition("=")
        key = name.strip().lower()
        if not separator or key not in ("name", "filename") or key in params:
            raise _invalid()
        candidate = value.strip()
        if len(candidate) >= 2 and candidate[0] == '"' and candidate[-1] == '"':
            candidate = candidate[1:-1]
        if any(ord(char) < 32 or ord(char) == 127 for char in candidate):
            raise _invalid()
        params[key] = candidate
    if "name" not in params:
        raise _invalid()
    return params["name"], params


def _parse_headers(block: bytes) -> dict[str, str]:
    if not block:
        raise _invalid()
    try:
        text = block.decode("latin-1")
    except UnicodeDecodeError:
        raise _invalid() from None
    headers: dict[str, str] = {}
    for line in text.split("\r\n"):
        if not line or line[0] in (" ", "\t"):
            raise _invalid()
        name, separator, value = line.partition(":")
        if not separator or _TOKEN.fullmatch(name) is None:
            raise _invalid()
        key = name.lower()
        if key in headers:
            raise _invalid()
        if any(ord(char) < 32 or ord(char) == 127 for char in value):
            raise _invalid()
        headers[key] = value.strip()
    if len(headers) > 16:
        raise _invalid()
    return headers


class _Body:
    def __init__(self, request: Any, max_body_bytes: int) -> None:
        self._iterator = request.stream().__aiter__()
        self._buffer = bytearray()
        self._total = 0
        self._max = max_body_bytes
        self._eof = False

    @property
    def buffer(self) -> bytearray:
        return self._buffer

    async def more(self) -> bool:
        if self._eof:
            return False
        try:
            chunk = await self._iterator.__anext__()
        except StopAsyncIteration:
            self._eof = True
            return False
        except Exception:
            raise _invalid("The upload stream was interrupted.") from None
        if not isinstance(chunk, (bytes, bytearray, memoryview)):
            raise _invalid()
        data = bytes(chunk)
        if not data:
            return True
        self._total += len(data)
        if self._total > self._max:
            raise _too_large("The upload request is larger than the allowed limit.")
        self._buffer.extend(data)
        return True

    async def need(self, count: int) -> bool:
        while len(self._buffer) < count:
            if not await self.more():
                return False
        return True

    async def read_headers(self) -> dict[str, str]:
        while True:
            index = self._buffer.find(b"\r\n\r\n")
            if index != -1:
                if index > _HEADER_MAX_BYTES:
                    raise _invalid()
                block = bytes(self._buffer[:index])
                del self._buffer[: index + 4]
                return _parse_headers(block)
            if len(self._buffer) > _HEADER_MAX_BYTES:
                raise _invalid()
            if not await self.more():
                raise _invalid()

    async def read_small_part(self, delimiter: bytes) -> bytes:
        while True:
            index = self._buffer.find(delimiter)
            if index != -1:
                if index > _NAME_MAX_BYTES:
                    raise _invalid("Enter a room name between 1 and 120 characters.")
                data = bytes(self._buffer[:index])
                del self._buffer[: index + len(delimiter)]
                return data
            if len(self._buffer) > _NAME_MAX_BYTES + len(delimiter):
                raise _invalid("Enter a room name between 1 and 120 characters.")
            if not await self.more():
                raise _invalid()

    async def read_file_part(
        self,
        delimiter: bytes,
        target: Path,
        max_file_bytes: int,
    ) -> tuple[int, str]:
        digest = hashlib.sha256()
        size = 0
        try:
            handle = open(target, "xb")
        except OSError:
            raise UploadError(500, "INTERNAL_ERROR", "Upload failed. Retry later.", recoverable=False) from None
        try:
            while True:
                index = self._buffer.find(delimiter)
                if index != -1:
                    piece = bytes(self._buffer[:index])
                    del self._buffer[: index + len(delimiter)]
                    if size + len(piece) > max_file_bytes:
                        raise _too_large()
                    size += len(piece)
                    digest.update(piece)
                    handle.write(piece)
                    handle.flush()
                    return size, digest.hexdigest()
                safe = len(self._buffer) - (len(delimiter) - 1)
                if safe > 0:
                    piece = bytes(self._buffer[:safe])
                    del self._buffer[:safe]
                    if size + len(piece) > max_file_bytes:
                        raise _too_large()
                    size += len(piece)
                    digest.update(piece)
                    handle.write(piece)
                if not await self.more():
                    raise _invalid("The image upload is incomplete.")
        finally:
            handle.close()

    async def expect_delimiter_end(self) -> bool:
        """Return True for a closing boundary, False for another part."""
        if not await self.need(2):
            raise _invalid()
        prefix = bytes(self._buffer[:2])
        if prefix == b"--":
            del self._buffer[:2]
            return True
        if prefix == b"\r\n":
            del self._buffer[:2]
            return False
        raise _invalid()

    async def finish(self) -> None:
        if len(self._buffer) > 2:
            raise _invalid()
        if len(self._buffer) == 2 and bytes(self._buffer) != b"\r\n":
            raise _invalid()
        self._buffer.clear()
        while await self.more():
            if self._buffer:
                raise _invalid()


def _validate_name(raw: bytes) -> str:
    try:
        name = raw.decode("utf-8")
    except UnicodeDecodeError:
        raise _invalid("Enter a room name between 1 and 120 characters.") from None
    if not 1 <= len(name) <= _NAME_MAX_CHARS or not name.strip():
        raise _invalid("Enter a room name between 1 and 120 characters.")
    if any(ord(char) < 32 or ord(char) == 127 for char in name):
        raise _invalid("Room name cannot contain control characters.")
    return name


async def parse_room_multipart(
    request: Any,
    *,
    target: Path,
    boundary: str,
    limits: DecoderLimits = LIMITS,
) -> MultipartUpload:
    """Stream the room upload into `target`. Never buffers file bytes in memory."""
    body = _Body(request, limits.max_request_bytes)
    marker = b"--" + boundary.encode("ascii")
    delimiter = b"\r\n" + marker

    if not await body.need(len(marker) + 2):
        raise _invalid()
    if bytes(body.buffer[: len(marker)]) != marker:
        raise _invalid()
    del body.buffer[: len(marker)]
    if bytes(body.buffer[:2]) != b"\r\n":
        raise _invalid()
    del body.buffer[:2]

    name: str | None = None
    declared_mime: str | None = None
    file_size = 0
    file_sha256 = ""
    closed = False

    while not closed:
        headers = await body.read_headers()
        disposition = headers.get("content-disposition")
        if disposition is None:
            raise _invalid()
        field_name, params = _parse_disposition(disposition)
        content_type = headers.get("content-type")

        if field_name == "name":
            if name is not None or "filename" in params:
                raise _invalid()
            if content_type is not None:
                parts = [part.strip().lower() for part in content_type.split(";")]
                if parts[0] != "text/plain" or any(
                    part not in ("charset=utf-8", "charset=utf8", 'charset="utf-8"') for part in parts[1:]
                ):
                    raise UploadError(415, "UNSUPPORTED_MEDIA_TYPE", "The room name field is not valid.", recoverable=True)
            name = _validate_name(await body.read_small_part(delimiter))
        elif field_name == "file":
            if declared_mime is not None:
                raise _invalid()
            if content_type is None:
                raise UploadError(415, "UNSUPPORTED_MEDIA_TYPE", "Use JPEG, PNG or WebP.", recoverable=True)
            normalized = content_type.strip().lower()
            if normalized not in SUPPORTED_MIME:
                raise UploadError(
                    415,
                    "UNSUPPORTED_MEDIA_TYPE",
                    "Only JPEG, PNG and WebP images are supported.",
                    recoverable=True,
                )
            declared_mime = normalized
            file_size, file_sha256 = await body.read_file_part(delimiter, target, limits.max_file_bytes)
        else:
            raise _invalid()

        if await body.expect_delimiter_end():
            closed = True

    if name is None or declared_mime is None:
        raise _invalid("Send a room name and one image file.")
    await body.finish()
    return MultipartUpload(
        name=name,
        file_path=target,
        declared_mime=declared_mime,
        file_size=file_size,
        file_sha256=file_sha256,
    )

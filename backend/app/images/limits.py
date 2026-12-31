"""Approved ADR-014 decoder limits. Values are fixed by the owner decision."""

from __future__ import annotations

from dataclasses import dataclass

MAX_FILE_BYTES = 50_000_000
MAX_SIDE = 8_000
MAX_PIXELS = 24_000_000
MAX_DECODED_BYTES = 96_000_000
WORKER_MEMORY_LIMIT_MIB = 1_024
WORKER_TIMEOUT_SECONDS = 15.0
PREVIEW_MAX_SIDE = 1_600
SYSTEM_HEADROOM_MIB = 512
REQUIRED_AVAILABLE_MIB = WORKER_MEMORY_LIMIT_MIB + SYSTEM_HEADROOM_MIB
MAX_PREVIEW_BYTES = 10_000_000
MAX_MULTIPART_OVERHEAD_BYTES = 1_048_576
SUPPORTED_MIME = {
    "image/jpeg": "jpeg",
    "image/png": "png",
    "image/webp": "webp",
}
FORMAT_KIND = {"JPEG": "jpeg", "PNG": "png", "WEBP": "webp"}


@dataclass(frozen=True)
class DecoderLimits:
    max_file_bytes: int = MAX_FILE_BYTES
    max_side: int = MAX_SIDE
    max_pixels: int = MAX_PIXELS
    max_decoded_bytes: int = MAX_DECODED_BYTES
    memory_limit_mib: int = WORKER_MEMORY_LIMIT_MIB
    timeout_seconds: float = WORKER_TIMEOUT_SECONDS
    preview_max_side: int = PREVIEW_MAX_SIDE
    system_headroom_mib: int = SYSTEM_HEADROOM_MIB
    max_multipart_overhead_bytes: int = MAX_MULTIPART_OVERHEAD_BYTES
    max_preview_bytes: int = MAX_PREVIEW_BYTES

    @property
    def memory_limit_bytes(self) -> int:
        return self.memory_limit_mib * 1024 * 1024

    @property
    def required_available_bytes(self) -> int:
        return (self.memory_limit_mib + self.system_headroom_mib) * 1024 * 1024

    @property
    def max_request_bytes(self) -> int:
        return self.max_file_bytes + self.max_multipart_overhead_bytes


LIMITS = DecoderLimits()

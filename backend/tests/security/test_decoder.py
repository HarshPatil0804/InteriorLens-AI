"""ADR-014 decoder limit, OS guard and timeout verification (synthetic data)."""

from __future__ import annotations

import datetime
import io
import os
import stat
import subprocess
import sys
import time
import tomllib
from pathlib import Path

import pytest
from PIL import Image

from backend.app.images.errors import ImageRejection, WorkerFailed, WorkerTimeout
from backend.app.images.limits import LIMITS, DecoderLimits
from backend.app.images.resources import (
    apply_memory_limit,
    available_memory_bytes,
    has_required_headroom,
)
from backend.app.images.service import scan_metadata_free_jpeg
from backend.app.images.supervisor import run_decode_worker
from backend.app.images.worker import _decode

PROJECT_ROOT = Path(__file__).resolve().parents[3]


def _png(mode: str = "RGB", size: tuple[int, int] = (20, 10), **kwargs) -> bytes:
    buffer = io.BytesIO()
    Image.new(mode, size, (100, 120, 140) if mode == "RGB" else (100, 120, 140, 255)).save(
        buffer, "PNG", **kwargs
    )
    return buffer.getvalue()


def test_approved_limits_match_owner_decision() -> None:
    assert LIMITS.max_file_bytes == 50_000_000
    assert LIMITS.max_side == 8_000
    assert LIMITS.max_pixels == 24_000_000
    assert LIMITS.max_decoded_bytes == 96_000_000
    assert LIMITS.memory_limit_mib == 1_024
    assert LIMITS.timeout_seconds == 15.0
    assert LIMITS.preview_max_side == 1_600
    assert LIMITS.max_preview_bytes == 10_000_000
    assert LIMITS.required_available_bytes == (1_024 + 512) * 1024 * 1024
    assert LIMITS.max_request_bytes == 50_000_000 + 1_048_576


def test_available_memory_probe_and_headroom_fail_closed() -> None:
    available = available_memory_bytes()
    assert available is None or available > 0
    assert has_required_headroom(available=10**12) is True
    assert has_required_headroom(available=1024) is False
    assert has_required_headroom(available=None) is False


@pytest.mark.skipif(sys.platform not in ("win32", "linux"), reason="OS memory guard applies to Windows and Linux only")
def test_os_memory_guard_blocks_allocation_above_limit() -> None:
    script = (
        "from backend.app.images.resources import apply_memory_limit\n"
        "apply_memory_limit(128 * 1024 * 1024)\n"
        "try:\n"
        "    value = bytearray(300 * 1024 * 1024)\n"
        "except MemoryError:\n"
        "    print('MEMORY_ERROR')\n"
        "else:\n"
        "    print('ALLOCATED', len(value))\n"
    )
    result = subprocess.run(
        [sys.executable, "-c", script],
        cwd=str(PROJECT_ROOT),
        capture_output=True,
        text=True,
        timeout=30,
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == "MEMORY_ERROR"


def test_os_memory_guard_rejects_invalid_limit() -> None:
    for value in (0, -1, True):
        with pytest.raises(Exception):
            apply_memory_limit(value)  # type: ignore[arg-type]


def test_supervisor_kills_worker_at_timeout_and_reports_failure_on_crash() -> None:
    target = Path(os.devnull)
    started = time.perf_counter()
    with pytest.raises(WorkerTimeout):
        run_decode_worker(
            target,
            target,
            "image/jpeg",
            timeout_seconds=0.4,
            command=[sys.executable, "-c", "import time; time.sleep(30)"],
        )
    elapsed = time.perf_counter() - started
    assert 0.3 <= elapsed < 8

    with pytest.raises(WorkerFailed):
        run_decode_worker(
            target,
            target,
            "image/jpeg",
            timeout_seconds=5,
            command=[sys.executable, "-c", "import os; os._exit(77)"],
        )


def test_worker_validates_limits_before_decode(tmp_path: Path) -> None:
    input_path = tmp_path / "input.png"
    output_path = tmp_path / "output.jpg"

    input_path.write_bytes(_png(size=(20, 10)))
    with pytest.raises(ImageRejection) as excinfo:
        _decode(input_path, output_path, "image/png", DecoderLimits(max_file_bytes=10))
    assert excinfo.value.code == "FILE_TOO_LARGE"

    with pytest.raises(ImageRejection) as excinfo:
        _decode(input_path, output_path, "image/png", DecoderLimits(max_side=12))
    assert excinfo.value.code == "DIMENSION_LIMIT"

    with pytest.raises(ImageRejection) as excinfo:
        _decode(input_path, output_path, "image/png", DecoderLimits(max_side=100, max_pixels=100))
    assert excinfo.value.code == "PIXEL_LIMIT"

    rgba = tmp_path / "rgba.png"
    rgba.write_bytes(_png(mode="RGBA", size=(4, 4)))
    with pytest.raises(ImageRejection) as excinfo:
        _decode(rgba, output_path, "image/png", DecoderLimits(max_decoded_bytes=10))
    assert excinfo.value.code == "DECODED_BYTES_LIMIT"

    with pytest.raises(ImageRejection) as excinfo:
        _decode(rgba, output_path, "image/jpeg", LIMITS)
    assert excinfo.value.code == "FORMAT_MISMATCH"

    # Exactly 4 bytes per pixel for RGBA is accepted at the approved 96,000,000 estimate.
    probe = tmp_path / "probe.png"
    probe.write_bytes(_png(mode="RGBA", size=(24, 10)))
    limits = DecoderLimits(max_decoded_bytes=24 * 10 * 4)
    result = _decode(probe, output_path, "image/png", limits)
    assert result["ok"] is True
    assert result["estimatedDecodedBytes"] == 24 * 10 * 4
    assert output_path.is_file()
    output_path.unlink()

    with pytest.raises(ImageRejection) as excinfo:
        _decode(probe, output_path, "image/png", DecoderLimits(max_decoded_bytes=24 * 10 * 4 - 1))
    assert excinfo.value.code == "DECODED_BYTES_LIMIT"


def test_worker_rejects_generated_preview_above_size_limit(tmp_path: Path) -> None:
    input_path = tmp_path / "input.png"
    output_path = tmp_path / "output.jpg"
    input_path.write_bytes(_png(size=(20, 10)))
    with pytest.raises(ImageRejection) as excinfo:
        _decode(input_path, output_path, "image/png", DecoderLimits(max_preview_bytes=100))
    assert excinfo.value.code == "PREVIEW_SIZE_LIMIT"
    assert not output_path.exists()


def test_worker_rejects_multiframe_before_decode(tmp_path: Path) -> None:
    buffer = io.BytesIO()
    first = Image.new("RGB", (16, 16), (200, 0, 0))
    second = Image.new("RGB", (16, 16), (0, 0, 200))
    first.save(buffer, "WEBP", save_all=True, append_images=[second], duration=20, loop=0)
    input_path = tmp_path / "animated.webp"
    input_path.write_bytes(buffer.getvalue())
    with pytest.raises(ImageRejection) as excinfo:
        _decode(input_path, tmp_path / "out.jpg", "image/webp", LIMITS)
    assert excinfo.value.code == "MULTI_FRAME_IMAGE"


def test_preview_metadata_scanner_rejects_exif_and_comment() -> None:
    clean_buffer = io.BytesIO()
    Image.new("RGB", (20, 20), (10, 20, 30)).save(clean_buffer, "JPEG")
    assert scan_metadata_free_jpeg(clean_buffer.getvalue()) is True

    exif_buffer = io.BytesIO()
    exif = Image.Exif()
    exif[315] = "Private Artist"
    Image.new("RGB", (20, 20), (10, 20, 30)).save(exif_buffer, "JPEG", exif=exif.tobytes())
    assert scan_metadata_free_jpeg(exif_buffer.getvalue()) is False

    comment_buffer = io.BytesIO()
    Image.new("RGB", (20, 20), (10, 20, 30)).save(comment_buffer, "JPEG", comment=b"private")
    assert scan_metadata_free_jpeg(comment_buffer.getvalue()) is False
    assert scan_metadata_free_jpeg(b"not a jpeg") is False
    assert scan_metadata_free_jpeg(clean_buffer.getvalue()[:-2]) is False


def test_decoder_code_does_not_use_imagemath_or_tiff(tmp_path: Path) -> None:
    """The Pillow 13.0.0 OSV advisory requires ImageMath on crafted TIFF pixels."""
    source_root = PROJECT_ROOT / "backend" / "app"
    for path in source_root.rglob("*.py"):
        text = path.read_text(encoding="utf-8")
        assert "imagemath" not in text.casefold()
    from backend.app.images import limits

    assert "image/tiff" not in limits.SUPPORTED_MIME
    assert set(limits.FORMAT_KIND) == {"JPEG", "PNG", "WEBP"}

    # Real TIFF bytes are rejected from the signature before any decoder call.
    buffer = io.BytesIO()
    Image.new("RGB", (20, 10), (10, 20, 30)).save(buffer, "TIFF")
    input_path = tmp_path / "input.tiff"
    output_path = tmp_path / "output.jpg"
    input_path.write_bytes(buffer.getvalue())
    for declared in ("image/tiff", "image/png", "image/jpeg"):
        with pytest.raises(ImageRejection) as excinfo:
            _decode(input_path, output_path, declared, LIMITS)
        assert excinfo.value.code == "UNSUPPORTED_FORMAT"
        assert not output_path.exists()


def test_osv_exception_is_limited_to_documented_pillow_advisory() -> None:
    """Keep the exception to one exact advisory, one expiry and a reason."""
    config = tomllib.loads((PROJECT_ROOT / "osv-scanner.toml").read_text(encoding="utf-8"))
    assert set(config) == {"IgnoredVulns"}
    entries = config["IgnoredVulns"]
    assert isinstance(entries, list) and len(entries) == 1
    entry = entries[0]
    assert set(entry) == {"id", "effectiveUntil", "reason"}
    assert entry["id"] == "GHSA-rr9w-vmjp-9cg9"
    assert entry["effectiveUntil"] == datetime.date(2027, 3, 31)
    assert "ImageMath" in entry["reason"] and "TIFF" in entry["reason"]
    assert not (PROJECT_ROOT / ".osv-scanner.toml").exists()

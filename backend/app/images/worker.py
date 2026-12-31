"""Resource-bounded decoder worker.

The worker applies the OS memory guard before importing Pillow, validates the
file before allocation, decodes once, applies EXIF orientation once, converts
to a metadata-free sRGB preview, and returns one JSON line on stdout.
"""

from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import stat
import sys
import time
import warnings
from pathlib import Path

from .errors import ImageRejection
from .limits import FORMAT_KIND, LIMITS, SUPPORTED_MIME, DecoderLimits
from .resources import MemoryGuardError, apply_memory_limit


def sniff_kind(head: bytes) -> str | None:
    if len(head) >= 3 and head[:3] == b"\xff\xd8\xff":
        return "jpeg"
    if len(head) >= 8 and head[:8] == b"\x89PNG\r\n\x1a\n":
        return "png"
    if len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return "webp"
    return None


def _sha256_file(path: Path) -> tuple[str, int]:
    digest = hashlib.sha256()
    size = 0
    with open(path, "rb") as handle:
        while True:
            chunk = handle.read(1024 * 1024)
            if not chunk:
                break
            size += len(chunk)
            digest.update(chunk)
    return digest.hexdigest(), size


def _flatten_or_convert(image, *, icc_profile: bytes | None):  # type: ignore[no-untyped-def]
    from PIL import Image, ImageCms

    def convert_with_profile(source, *, output_mode: str):  # type: ignore[no-untyped-def]
        if not icc_profile:
            return None
        try:
            source_profile = ImageCms.ImageCmsProfile(io.BytesIO(icc_profile))
            target_profile = ImageCms.createProfile("sRGB")
            return ImageCms.profileToProfile(
                source,
                source_profile,
                target_profile,
                outputMode=output_mode,
                renderingIntent=ImageCms.Intent.PERCEPTUAL,
            )
        except Exception:
            return None

    has_alpha = image.mode in ("RGBA", "LA", "PA") or (
        image.mode == "P" and "transparency" in image.info
    )
    if image.mode == "CMYK":
        converted = convert_with_profile(image, output_mode="RGB")
        if converted is not None:
            clean = Image.new("RGB", converted.size)
            clean.paste(converted)
            converted.close()
            return clean
        source_rgb = image.convert("RGB")
    elif has_alpha:
        rgba = image.convert("RGBA")
        clean = Image.new("RGB", rgba.size, (248, 243, 234))
        clean.paste(rgba, mask=rgba.getchannel("A"))
        rgba.close()
        return clean
    else:
        source_rgb = image.convert("RGB")

    converted = convert_with_profile(source_rgb, output_mode="RGB")
    if converted is not None:
        clean = Image.new("RGB", converted.size)
        clean.paste(converted)
        converted.close()
        source_rgb.close()
        return clean
    clean = Image.new("RGB", source_rgb.size)
    clean.paste(source_rgb)
    source_rgb.close()
    return clean


def _decode(input_path: Path, output_path: Path, declared_mime: str, limits: DecoderLimits) -> dict:
    original_before, size = _sha256_file(input_path)
    if size == 0:
        raise ImageRejection("EMPTY_FILE", "The file is empty.")
    if size > limits.max_file_bytes:
        raise ImageRejection("FILE_TOO_LARGE", "File exceeds the approved size limit.")
    with open(input_path, "rb") as handle:
        head = handle.read(16)
    kind = sniff_kind(head)
    if kind is None:
        raise ImageRejection("UNSUPPORTED_FORMAT", "Only JPEG, PNG and WebP images are supported.")
    if SUPPORTED_MIME.get(declared_mime) != kind:
        raise ImageRejection("FORMAT_MISMATCH", "Declared media type does not match file signature.")

    from PIL import Image, ImageOps, UnidentifiedImageError

    old_max = Image.MAX_IMAGE_PIXELS
    Image.MAX_IMAGE_PIXELS = limits.max_pixels
    img = None
    transposed = None
    clean = None
    preview = None
    temp_path = output_path.with_name(output_path.name + ".part")
    try:
        try:
            with warnings.catch_warnings():
                warnings.simplefilter("error", Image.DecompressionBombWarning)
                img = Image.open(input_path)
                detected = FORMAT_KIND.get(img.format or "")
                if detected != kind:
                    raise ImageRejection("FORMAT_MISMATCH", "Decoder format does not match signature.")
                width, height = img.size
                if width <= 1 or height <= 1:
                    raise ImageRejection("INVALID_DIMENSIONS", "Image dimensions must exceed 1 pixel.")
                if width > limits.max_side or height > limits.max_side:
                    raise ImageRejection("DIMENSION_LIMIT", "Image side exceeds the approved limit.")
                pixels = width * height
                if pixels > limits.max_pixels:
                    raise ImageRejection("PIXEL_LIMIT", "Image pixel count exceeds the approved limit.")
                frames = int(getattr(img, "n_frames", 1))
                if frames != 1 or bool(getattr(img, "is_animated", False)):
                    raise ImageRejection("MULTI_FRAME_IMAGE", "Multi-frame images are not supported.")
                # Approved limit is estimated RGBA decoded bytes, independent of source mode.
                estimated = width * height * 4
                if estimated > limits.max_decoded_bytes:
                    raise ImageRejection("DECODED_BYTES_LIMIT", "Decoded size estimate exceeds the limit.")
                exif = img.getexif()
                orientation = exif.get(274, 1)
                if isinstance(orientation, bool) or not isinstance(orientation, int) or not 1 <= orientation <= 8:
                    raise ImageRejection("INVALID_ORIENTATION", "EXIF orientation is invalid.")
                icc_profile = img.info.get("icc_profile")
                if icc_profile is not None and not isinstance(icc_profile, (bytes, bytearray)):
                    icc_profile = None
        except ImageRejection:
            raise
        except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
            raise ImageRejection("PIXEL_LIMIT", "Image exceeds the decoder pixel limit.") from exc
        except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
            raise ImageRejection("MALFORMED_IMAGE", "Image header is not valid.") from exc

        try:
            img.load()
        except (Image.DecompressionBombError, Image.DecompressionBombWarning) as exc:
            raise ImageRejection("PIXEL_LIMIT", "Image exceeds the decoder pixel limit.") from exc
        except MemoryError as exc:
            raise ImageRejection("RESOURCE_LIMIT", "Image exceeds the safe memory limit.") from exc
        except (OSError, SyntaxError, ValueError) as exc:
            raise ImageRejection("MALFORMED_IMAGE", "Image data could not be decoded.") from exc

        try:
            transposed = ImageOps.exif_transpose(img)
        except Exception as exc:
            raise ImageRejection("MALFORMED_IMAGE", "EXIF orientation could not be applied.") from exc
        if transposed is None:
            raise ImageRejection("MALFORMED_IMAGE", "EXIF orientation could not be applied.")
        oriented_width, oriented_height = transposed.size

        try:
            clean = _flatten_or_convert(transposed, icc_profile=icc_profile)
        except MemoryError as exc:
            raise ImageRejection("RESOURCE_LIMIT", "Image exceeds the safe memory limit.") from exc
        except Exception as exc:
            raise ImageRejection("MALFORMED_IMAGE", "Image colour data could not be normalized.") from exc

        try:
            preview = clean.copy()
            preview.thumbnail(
                (limits.preview_max_side, limits.preview_max_side),
                Image.Resampling.LANCZOS,
            )
            preview.save(temp_path, "JPEG", quality=85, optimize=True)
        except MemoryError as exc:
            raise ImageRejection("RESOURCE_LIMIT", "Image exceeds the safe memory limit.") from exc
        except (OSError, ValueError) as exc:
            raise ImageRejection("MALFORMED_IMAGE", "Image preview could not be encoded.") from exc
        preview_width, preview_height = preview.size

        with Image.open(temp_path) as check:
            info_keys = {key.lower() for key in check.info}
            if info_keys - {"jfif", "jfif_version", "jfif_unit", "jfif_density", "dpi"}:
                raise ImageRejection("MALFORMED_IMAGE", "Preview contains unsupported metadata.")
        derivative_sha, derivative_size = _sha256_file(temp_path)
        if derivative_size > limits.max_preview_bytes:
            raise ImageRejection("PREVIEW_SIZE_LIMIT", "Preview exceeds the approved size limit.")
        os.replace(temp_path, output_path)

        original_after, _ = _sha256_file(input_path)
        if original_after != original_before:
            raise ImageRejection("MALFORMED_IMAGE", "Original bytes changed during processing.")
        return {
            "ok": True,
            "kind": kind,
            "detectedFormat": img.format,
            "mode": img.mode,
            "orientation": orientation,
            "sourceWidth": width,
            "sourceHeight": height,
            "orientedWidth": oriented_width,
            "orientedHeight": oriented_height,
            "previewWidth": preview_width,
            "previewHeight": preview_height,
            "estimatedDecodedBytes": estimated,
            "originalSha256": original_before,
            "originalSizeBytes": size,
            "derivativeSha256": derivative_sha,
            "derivativeSizeBytes": derivative_size,
        }
    finally:
        Image.MAX_IMAGE_PIXELS = old_max
        for resource in (preview, clean, transposed, img):
            if resource is not None:
                try:
                    resource.close()
                except Exception:
                    pass
        try:
            if temp_path.exists() and not temp_path.is_symlink():
                temp_path.unlink()
        except OSError:
            pass


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument("--input", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--mime", required=True)
    args = parser.parse_args(argv)
    started = time.perf_counter()
    try:
        apply_memory_limit(LIMITS.memory_limit_bytes)
        input_stat = os.lstat(args.input)
        if not stat.S_ISREG(input_stat.st_mode) or stat.S_ISLNK(input_stat.st_mode):
            raise ImageRejection("MALFORMED_IMAGE", "Staged input is not a regular file.")
        result = _decode(args.input, args.output, args.mime, LIMITS)
        result["workerElapsedMs"] = round((time.perf_counter() - started) * 1000, 3)
        print(json.dumps(result, separators=(",", ":")))
        return 0
    except ImageRejection as exc:
        print(json.dumps({"ok": False, "code": exc.code}, separators=(",", ":")))
        return 2
    except MemoryError:
        print(json.dumps({"ok": False, "code": "RESOURCE_LIMIT"}, separators=(",", ":")))
        return 2
    except MemoryGuardError:
        print(json.dumps({"ok": False, "code": "RESOURCE_LIMIT"}, separators=(",", ":")))
        return 2
    except Exception:
        print(json.dumps({"ok": False, "code": "WORKER_FAILED"}, separators=(",", ":")))
        return 3


if __name__ == "__main__":
    raise SystemExit(main())

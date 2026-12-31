"""Create small synthetic images for the owner-operated Phase 03D live upload check.

Run from the project root with the backend virtual environment:
    .venv/Scripts/python.exe scripts/create_room_upload_samples.py
Optional output directory (default tmp/phase03d-live-samples):
    .venv/Scripts/python.exe scripts/create_room_upload_samples.py tmp/my-samples
The images contain no real people, rooms, customer data or GPS location.
"""
from __future__ import annotations

import sys
from pathlib import Path

from PIL import Image, ImageDraw


def room_image(width: int, height: int) -> Image.Image:
    image = Image.new("RGB", (width, height), (232, 220, 202))
    draw = ImageDraw.Draw(image)
    # Simple abstract interior shapes: wall, floor, window light and a sofa block.
    draw.rectangle([0, int(height * 0.62), width, height], fill=(139, 101, 69))
    draw.rectangle([int(width * 0.08), int(height * 0.12), int(width * 0.42), int(height * 0.5)], fill=(208, 226, 232), outline=(90, 56, 37), width=6)
    draw.rectangle([int(width * 0.52), int(height * 0.55), int(width * 0.9), int(height * 0.82)], fill=(67, 93, 76))
    draw.rectangle([int(width * 0.56), int(height * 0.48), int(width * 0.86), int(height * 0.60)], fill=(90, 116, 97))
    draw.rectangle([int(width * 0.1), int(height * 0.64), int(width * 0.26), int(height * 0.78)], fill=(120, 67, 40))
    return image


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    output = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "tmp" / "phase03d-live-samples"
    output.mkdir(parents=True, exist_ok=True)

    jpeg = room_image(1600, 1200)
    jpeg.save(output / "room-jpeg.jpg", "JPEG", quality=88)
    exif = Image.Exif()
    exif[274] = 6  # Rotate 90 degrees clockwise on display.
    exif[271] = "Synthetic Camera"
    jpeg.save(output / "room-rotated.jpg", "JPEG", quality=88, exif=exif.tobytes())
    jpeg.close()

    png = room_image(1200, 900)
    png.save(output / "room-png.png", "PNG")
    png.save(output / "room-webp.webp", "WEBP", quality=85)
    png.close()

    first = room_image(640, 480)
    second = room_image(640, 480).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    first.save(
        output / "room-animated.webp",
        "WEBP",
        save_all=True,
        append_images=[second],
        duration=120,
        loop=0,
        quality=80,
    )
    first.close()
    second.close()
    (output / "room-unsupported.txt").write_text("Synthetic unsupported file for the Phase 03D live check.\n", encoding="utf-8")

    for path in sorted(output.iterdir()):
        print(f"{path.name}: {path.stat().st_size} bytes")
    print(f"Wrote synthetic samples to {output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

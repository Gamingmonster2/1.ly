# This Source Code Form is subject to the terms of the Mozilla Public License, v. 2.0.
# If a copy of the MPL was not distributed with this file, You can obtain one at
# https://mozilla.org/MPL/2.0/. SPDX-License-Identifier: MPL-2.0
"""Generate the PWA and Android launcher icons without third-party packages.

Run from the repository root:
    python tools/generate-icons.py
"""

from __future__ import annotations

import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TEAL = (11, 122, 107)
WHITE = (255, 255, 255)
SAMPLES = 3


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def rounded_rect(x: float, y: float, x0: float, y0: float, x1: float, y1: float, r: float) -> bool:
    if x < x0 or x > x1 or y < y0 or y > y1:
        return False
    cx = clamp(x, x0 + r, x1 - r)
    cy = clamp(y, y0 + r, y1 - r)
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def circle(x: float, y: float, cx: float, cy: float, r: float) -> bool:
    return (x - cx) ** 2 + (y - cy) ** 2 <= r * r


def triangle(x: float, y: float, a: tuple[float, float], b: tuple[float, float], c: tuple[float, float]) -> bool:
    def sign(p1: tuple[float, float], p2: tuple[float, float], p3: tuple[float, float]) -> float:
        return (p1[0] - p3[0]) * (p2[1] - p3[1]) - (p2[0] - p3[0]) * (p1[1] - p3[1])

    d1 = sign((x, y), a, b)
    d2 = sign((x, y), b, c)
    d3 = sign((x, y), c, a)
    has_neg = d1 < 0 or d2 < 0 or d3 < 0
    has_pos = d1 > 0 or d2 > 0 or d3 > 0
    return not (has_neg and has_pos)


def sample(x: float, y: float) -> tuple[int, int, int, int]:
    if not rounded_rect(x, y, 0.02, 0.02, 0.98, 0.98, 0.22):
        return (0, 0, 0, 0)

    bubble = rounded_rect(x, y, 0.20, 0.28, 0.80, 0.66, 0.11) or triangle(
        x, y, (0.33, 0.60), (0.27, 0.79), (0.53, 0.64)
    )
    if not bubble:
        return (*TEAL, 255)

    dot = any(circle(x, y, cx, 0.47, 0.032) for cx in (0.37, 0.50, 0.63))
    return (*TEAL, 255) if dot else (*WHITE, 255)


def render(size: int) -> bytes:
    rows: list[bytes] = []
    for py in range(size):
        row = bytearray([0])  # PNG filter: none
        for px in range(size):
            acc = [0, 0, 0, 0]
            for sy in range(SAMPLES):
                for sx in range(SAMPLES):
                    x = (px + (sx + 0.5) / SAMPLES) / size
                    y = (py + (sy + 0.5) / SAMPLES) / size
                    r, g, b, a = sample(x, y)
                    acc[0] += r * a
                    acc[1] += g * a
                    acc[2] += b * a
                    acc[3] += a
            total = SAMPLES * SAMPLES
            alpha_sum = acc[3]
            alpha = alpha_sum // total
            if alpha:
                rgb = tuple(component // alpha_sum for component in acc[:3])
                row.extend((*rgb, min(alpha, 255)))
            else:
                row.extend((0, 0, 0, 0))
        rows.append(bytes(row))
    return b"".join(rows)


def chunk(kind: bytes, payload: bytes) -> bytes:
    return (
        struct.pack(">I", len(payload))
        + kind
        + payload
        + struct.pack(">I", zlib.crc32(kind + payload) & 0xFFFFFFFF)
    )


def write_png(path: Path, size: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    header = struct.pack(">IIBBBBB", size, size, 8, 6, 0, 0, 0)
    data = chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(render(size), 9)) + chunk(b"IEND", b"")
    path.write_bytes(b"\x89PNG\r\n\x1a\n" + data)
    print(f"wrote {path.relative_to(ROOT)} ({size}x{size})")


def main() -> None:
    for size in (192, 512):
        write_png(ROOT / "web" / "icons" / f"icon-{size}.png", size)
    write_png(ROOT / "web" / "icons" / "apple-touch-icon.png", 192)

    densities = {"mdpi": 48, "hdpi": 72, "xhdpi": 96, "xxhdpi": 144, "xxxhdpi": 192}
    for density, size in densities.items():
        write_png(ROOT / "android" / "res" / f"mipmap-{density}" / "ic_launcher.png", size)
        if density != "mdpi":
            write_png(
                ROOT / "android" / "res" / f"mipmap-{density}" / "ic_launcher_round.png",
                size,
            )


if __name__ == "__main__":
    main()

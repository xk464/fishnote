"""Generate FishNote extension icons (PNG) without external assets.

Run with the bundled Python:
    python tools/make_icons.py
The source drawing is rendered at 4x and then downsampled with Lanczos.
"""
from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "extension" / "icons"
BASE = 512
SS = 4
W = BASE * SS


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def mix(c1: tuple[int, int, int], c2: tuple[int, int, int], t: float) -> tuple[int, int, int]:
    return tuple(round(lerp(a, b, t)) for a, b in zip(c1, c2))  # type: ignore[return-value]


def draw_icon() -> Image.Image:
    canvas = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    # Rounded-square background with a diagonal sea-glass gradient.
    radius = 118 * SS
    mask = Image.new("L", (W, W), 0)
    mask_draw = ImageDraw.Draw(mask)
    mask_draw.rounded_rectangle((0, 0, W - 1, W - 1), radius, fill=255)

    gradient = Image.new("RGBA", (W, W))
    gdraw = ImageDraw.Draw(gradient)
    top = (24, 138, 124)
    bottom = (8, 82, 75)
    for y in range(W):
        t = y / max(1, W - 1)
        gdraw.line((0, y, W, y), fill=(*mix(top, bottom, t), 255))
    # warm highlight in the upper-left
    glow = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    gd.ellipse((-260 * SS, -360 * SS, 620 * SS, 380 * SS), fill=(143, 244, 223, 68))
    glow = glow.filter(ImageFilter.GaussianBlur(46 * SS))
    gradient = Image.alpha_composite(gradient, glow)
    canvas.alpha_composite(Image.composite(gradient, Image.new("RGBA", (W, W), (0, 0, 0, 0)), mask))

    draw = ImageDraw.Draw(canvas)
    cream = (255, 250, 236, 255)
    ink = (10, 62, 56, 255)
    light = (173, 244, 228, 255)

    # tail
    draw.polygon(
        [(145 * SS, 262 * SS), (58 * SS, 190 * SS), (68 * SS, 330 * SS)],
        fill=cream,
    )
    # top fin
    draw.polygon(
        [(235 * SS, 191 * SS), (282 * SS, 112 * SS), (326 * SS, 200 * SS)],
        fill=cream,
    )
    # lower fin
    draw.polygon(
        [(245 * SS, 335 * SS), (278 * SS, 384 * SS), (315 * SS, 324 * SS)],
        fill=cream,
    )
    # body
    draw.ellipse((132 * SS, 166 * SS, 383 * SS, 353 * SS), fill=cream)
    # belly shading
    draw.arc(
        (172 * SS, 214 * SS, 354 * SS, 362 * SS),
        start=18,
        end=162,
        fill=(245, 232, 203, 220),
        width=12 * SS,
    )
    # gill
    draw.arc(
        (224 * SS, 194 * SS, 305 * SS, 312 * SS),
        start=268,
        end=92,
        fill=(226, 211, 180, 150),
        width=5 * SS,
    )
    # mouth
    draw.arc(
        (338 * SS, 270 * SS, 380 * SS, 300 * SS),
        start=28,
        end=138,
        fill=ink,
        width=4 * SS,
    )
    # eye
    draw.ellipse((316 * SS, 210 * SS, 356 * SS, 250 * SS), fill=(255, 255, 255, 255))
    draw.ellipse((327 * SS, 221 * SS, 352 * SS, 246 * SS), fill=ink)
    draw.ellipse((342 * SS, 223 * SS, 350 * SS, 231 * SS), fill=(255, 255, 255, 220))
    # bubbles
    draw.ellipse((401 * SS, 146 * SS, 441 * SS, 186 * SS), fill=(*light[:3], 235))
    draw.ellipse((442 * SS, 102 * SS, 462 * SS, 122 * SS), fill=(*light[:3], 190))
    draw.ellipse((422 * SS, 212 * SS, 438 * SS, 228 * SS), fill=(*light[:3], 150))

    # Inner edge highlight
    outline = Image.new("RGBA", (W, W), (0, 0, 0, 0))
    od = ImageDraw.Draw(outline)
    od.rounded_rectangle((2 * SS, 2 * SS, W - 2 * SS, W - 2 * SS), radius, outline=(255, 255, 255, 90), width=3 * SS)
    canvas.alpha_composite(outline)
    return canvas


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    source = draw_icon()
    for target in (16, 32, 48, 128):
        image = source.resize((target, target), Image.Resampling.LANCZOS)
        image.save(OUT / f"icon-{target}.png", optimize=True)
        print(f"wrote {OUT / f'icon-{target}.png'}")
    # A larger preview is handy for development docs.
    source.resize((512, 512), Image.Resampling.LANCZOS).save(ROOT / "tests" / "artifacts" / "icon-preview.png", optimize=True)


if __name__ == "__main__":
    main()

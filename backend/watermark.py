"""Watermark / Brand Logo Engine — Pillow compositing helpers.

Burns a studio logo (or studio-name text fallback) onto delivered images.
Used by the Studio OS Branding tab (live preview) and the public OTT
photo vault (`/api/weddings/{slug}/wm`).
"""
import base64
from io import BytesIO
from typing import Optional, Tuple

from PIL import Image, ImageDraw, ImageFont

POSITIONS = (
    "top-left", "top-center", "top-right",
    "center-left", "center", "center-right",
    "bottom-left", "bottom-center", "bottom-right",
)
MARGIN_PCT = 0.035
GOLD = (212, 175, 55, 255)  # brand soft-gold #D4AF37
_SERIF_FONT = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"


def decode_logo(logo_b64: str) -> Tuple[bytes, str]:
    """Validate a base64 (or data-URL) logo. Returns (raw_bytes, format)."""
    if "," in logo_b64 and logo_b64.strip().startswith("data:"):
        logo_b64 = logo_b64.split(",", 1)[1]
    raw = base64.b64decode(logo_b64, validate=True)
    img = Image.open(BytesIO(raw))
    img.verify()  # raises on corrupt data
    return raw, (img.format or "PNG").lower()


def _anchor(base_w: int, base_h: int, mark_w: int, mark_h: int, position: str) -> Tuple[int, int]:
    margin = int(base_w * MARGIN_PCT)
    xs = {"left": margin, "center": (base_w - mark_w) // 2, "right": base_w - mark_w - margin}
    ys = {"top": margin, "center": (base_h - mark_h) // 2, "bottom": base_h - mark_h - margin}
    if position == "center":
        return xs["center"], ys["center"]
    v, h = position.split("-", 1)
    return xs[h], ys[v]


def _logo_mark(logo_bytes: bytes, base_w: int, scale: float, opacity: float) -> Image.Image:
    logo = Image.open(BytesIO(logo_bytes)).convert("RGBA")
    target_w = max(24, int(base_w * scale))
    ratio = target_w / logo.width
    logo = logo.resize((target_w, max(1, int(logo.height * ratio))), Image.LANCZOS)
    alpha = logo.getchannel("A").point(lambda a: int(a * opacity))
    logo.putalpha(alpha)
    return logo


def _text_mark(text: str, base_w: int, scale: float, opacity: float) -> Image.Image:
    font_size = max(14, int(base_w * scale * 0.42))
    try:
        font = ImageFont.truetype(_SERIF_FONT, font_size)
    except OSError:
        font = ImageFont.load_default(font_size)
    probe = ImageDraw.Draw(Image.new("RGBA", (1, 1)))
    box = probe.textbbox((0, 0), text, font=font)
    pad = max(4, font_size // 6)
    mark = Image.new("RGBA", (box[2] - box[0] + pad * 2, box[3] - box[1] + pad * 2), (0, 0, 0, 0))
    draw = ImageDraw.Draw(mark)
    fill = (GOLD[0], GOLD[1], GOLD[2], int(255 * opacity))
    shadow = (0, 0, 0, int(160 * opacity))
    draw.text((pad - box[0] + 2, pad - box[1] + 2), text, font=font, fill=shadow)
    draw.text((pad - box[0], pad - box[1]), text, font=font, fill=fill)
    return mark


def composite_watermark(
    image_bytes: bytes,
    logo_bytes: Optional[bytes],
    text_fallback: str,
    position: str = "bottom-right",
    opacity: float = 0.6,
    scale: float = 0.16,
) -> bytes:
    """Burn the logo (or text fallback) onto an image. Returns JPEG bytes."""
    base = Image.open(BytesIO(image_bytes)).convert("RGB")
    if logo_bytes:
        mark = _logo_mark(logo_bytes, base.width, scale, opacity)
    elif text_fallback.strip():
        mark = _text_mark(text_fallback.strip(), base.width, scale, opacity)
    else:
        mark = None
    if mark is not None:
        x, y = _anchor(base.width, base.height, mark.width, mark.height, position)
        base.paste(mark, (x, y), mark)
    out = BytesIO()
    base.save(out, format="JPEG", quality=88)
    return out.getvalue()

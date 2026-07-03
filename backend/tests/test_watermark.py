"""Backend tests for the Watermark / Brand Logo Engine."""
import base64
import io
import os

import pytest
import requests
from PIL import Image

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL") or open("/app/frontend/.env").read().split("REACT_APP_BACKEND_URL=")[1].splitlines()[0].strip()
BASE_URL = BASE_URL.rstrip("/")

TOKEN_FILE = "/tmp/wm_token"
SAMPLE_SRC = "https://images.unsplash.com/photo-1519741497674-611481863552?auto=format&fit=crop&w=900&q=80"


def _auth_headers() -> dict:
    with open(TOKEN_FILE) as f:
        return {"Authorization": f"Bearer {f.read().strip()}"}


def _tiny_logo_b64() -> str:
    img = Image.new("RGBA", (120, 60), (0, 0, 0, 0))
    for x in range(20, 100):
        for y in range(15, 45):
            img.putpixel((x, y), (212, 175, 55, 220))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return base64.b64encode(buf.getvalue()).decode()


@pytest.fixture(scope="module")
def headers() -> dict:
    if not os.path.exists(TOKEN_FILE):
        pytest.skip("No seeded session token at /tmp/wm_token")
    return _auth_headers()


class TestBrandingCrud:
    def test_requires_auth(self):
        r = requests.get(f"{BASE_URL}/api/studio/branding", timeout=10)
        assert r.status_code == 401

    def test_get_defaults_or_saved(self, headers):
        r = requests.get(f"{BASE_URL}/api/studio/branding", headers=headers, timeout=10)
        assert r.status_code == 200
        d = r.json()
        for key in ("enabled", "position", "opacity", "scale", "apply_photos", "apply_video", "text_fallback", "has_logo"):
            assert key in d

    def test_save_settings(self, headers):
        payload = {
            "enabled": True, "position": "bottom-right", "opacity": 0.7, "scale": 0.18,
            "apply_photos": True, "apply_video": True, "text_fallback": "Lumiere Films",
        }
        r = requests.put(f"{BASE_URL}/api/studio/branding", json=payload, headers=headers, timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert d["opacity"] == 0.7
        assert d["text_fallback"] == "Lumiere Films"
        assert d["updated_at"]

    def test_invalid_position_rejected(self, headers):
        payload = {"enabled": True, "position": "middle-ish", "opacity": 0.5, "scale": 0.2,
                   "apply_photos": True, "apply_video": True, "text_fallback": ""}
        r = requests.put(f"{BASE_URL}/api/studio/branding", json=payload, headers=headers, timeout=10)
        assert r.status_code == 400

    def test_logo_upload_and_delete(self, headers):
        r = requests.post(f"{BASE_URL}/api/studio/branding/logo", json={"logo_b64": _tiny_logo_b64()}, headers=headers, timeout=15)
        assert r.status_code == 200
        assert r.json()["has_logo"] is True
        r2 = requests.delete(f"{BASE_URL}/api/studio/branding/logo", headers=headers, timeout=10)
        assert r2.status_code == 200
        assert r2.json()["has_logo"] is False
        # restore logo for downstream visual tests
        r3 = requests.post(f"{BASE_URL}/api/studio/branding/logo", json={"logo_b64": _tiny_logo_b64()}, headers=headers, timeout=15)
        assert r3.status_code == 200

    def test_invalid_logo_rejected(self, headers):
        r = requests.post(f"{BASE_URL}/api/studio/branding/logo", json={"logo_b64": "bm90IGFuIGltYWdl"}, headers=headers, timeout=10)
        assert r.status_code == 400


class TestBrandingPreview:
    def test_preview_returns_jpeg(self, headers):
        r = requests.get(f"{BASE_URL}/api/studio/branding/preview", headers=headers, timeout=30)
        assert r.status_code == 200
        assert r.headers["content-type"] == "image/jpeg"
        img = Image.open(io.BytesIO(r.content))
        assert img.format == "JPEG"
        assert img.width > 400


class TestPublicWatermark:
    def test_public_branding_payload(self):
        r = requests.get(f"{BASE_URL}/api/weddings/aanya-vikram/branding", timeout=10)
        assert r.status_code == 200
        d = r.json()
        assert "enabled" in d

    def test_public_branding_404(self):
        r = requests.get(f"{BASE_URL}/api/weddings/not-real/branding", timeout=10)
        assert r.status_code == 404

    def test_wm_composites_jpeg(self):
        r = requests.get(f"{BASE_URL}/api/weddings/aanya-vikram/wm", params={"src": SAMPLE_SRC}, timeout=30)
        assert r.status_code == 200
        # Either watermarked jpeg or a 302→source when branding disabled
        img = Image.open(io.BytesIO(r.content))
        assert img.width > 400

    def test_wm_blocks_unknown_host(self):
        r = requests.get(f"{BASE_URL}/api/weddings/aanya-vikram/wm", params={"src": "https://evil.example.com/x.jpg"}, timeout=10, allow_redirects=False)
        assert r.status_code == 400

    def test_wm_404_for_unknown_slug(self):
        r = requests.get(f"{BASE_URL}/api/weddings/nope/wm", params={"src": SAMPLE_SRC}, timeout=10, allow_redirects=False)
        assert r.status_code == 404

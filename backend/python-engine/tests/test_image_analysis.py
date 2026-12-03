import io
import zipfile
from PIL import Image
import pytest

from app.image_analysis.analyzer import analyze_zip, ImageArchiveError


def make_zip(entries):
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w") as z:
        for name, payload in entries:
            z.writestr(name, payload)
    return out.getvalue()


def png_bytes(color=(255, 0, 0)):
    out = io.BytesIO()
    Image.new("RGB", (800, 600), color).save(out, format="PNG")
    return out.getvalue()


def test_analyzes_valid_image():
    result = analyze_zip(make_zip([("img/a.png", png_bytes())]))
    assert result["status"] == "analyzed"
    assert result["image_count"] == 1
    assert result["valid_image_count"] == 1


def test_finds_exact_duplicates():
    payload = png_bytes()
    result = analyze_zip(make_zip([("a.png", payload), ("b.png", payload)]))
    assert result["issue_counts"]["exact_duplicate"] == 2


def test_rejects_path_traversal():
    with pytest.raises(ImageArchiveError):
        analyze_zip(make_zip([("../escape.png", png_bytes())]))


def test_rejects_invalid_zip():
    with pytest.raises(ImageArchiveError):
        analyze_zip(b"not a zip")

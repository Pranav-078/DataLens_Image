from __future__ import annotations

import hashlib
import io
import zipfile
from collections import defaultdict
from pathlib import PurePosixPath
from typing import Any

from PIL import Image, ImageFilter, UnidentifiedImageError
import imagehash

SUPPORTED = {".jpg", ".jpeg", ".png", ".webp", ".bmp", ".tif", ".tiff"}
MAX_ARCHIVE_BYTES = 100 * 1024 * 1024
MAX_TOTAL_UNCOMPRESSED = 300 * 1024 * 1024
MAX_FILES = 500
MAX_SINGLE_IMAGE = 25 * 1024 * 1024
MAX_PIXELS = 40_000_000


class ImageArchiveError(ValueError):
    pass


def _safe_members(zf: zipfile.ZipFile):
    infos = zf.infolist()
    if len(infos) > MAX_FILES:
        raise ImageArchiveError(f"Archive contains more than {MAX_FILES} entries.")
    total = 0
    for info in infos:
        name = info.filename.replace("\\", "/")
        path = PurePosixPath(name)
        if path.is_absolute() or ".." in path.parts or (path.parts and ":" in path.parts[0]):
            raise ImageArchiveError("Archive contains an unsafe file path.")
        # Reject Unix symlinks.
        if ((info.external_attr >> 16) & 0o170000) == 0o120000:
            raise ImageArchiveError("Archive contains a symbolic link.")
        total += info.file_size
        if total > MAX_TOTAL_UNCOMPRESSED:
            raise ImageArchiveError("Archive expands beyond the allowed size.")
        if info.file_size > MAX_SINGLE_IMAGE:
            raise ImageArchiveError("An archive entry exceeds the per-image size limit.")
        if info.file_size and info.compress_size == 0:
            raise ImageArchiveError("Archive contains an invalid compressed entry.")
        if info.compress_size and info.file_size / info.compress_size > 200:
            raise ImageArchiveError("Archive compression ratio is too high.")
        yield info


def analyze_zip(raw: bytes, min_width: int = 640, min_height: int = 480,
                blur_threshold: float = 80.0, hash_distance: int = 5) -> dict[str, Any]:
    if not raw:
        raise ImageArchiveError("The ZIP archive is empty.")
    if len(raw) > MAX_ARCHIVE_BYTES:
        raise ImageArchiveError("ZIP archive exceeds the 100 MB upload limit.")
    try:
        zf = zipfile.ZipFile(io.BytesIO(raw))
    except (zipfile.BadZipFile, OSError):
        raise ImageArchiveError("The uploaded file is not a valid ZIP archive.")

    assets, issues = [], []
    exact_groups: dict[str, list[str]] = defaultdict(list)
    visual_hashes: list[tuple[str, imagehash.ImageHash]] = []
    image_count = 0

    with zf:
        for info in _safe_members(zf):
            if info.is_dir():
                continue
            suffix = PurePosixPath(info.filename).suffix.lower()
            if suffix not in SUPPORTED:
                issues.append({
                    "file": info.filename, "type": "unsupported_format",
                    "severity": "low", "message": "File extension is not a supported image format."
                })
                continue
            image_count += 1
            content = zf.read(info)
            digest = hashlib.sha256(content).hexdigest()
            exact_groups[digest].append(info.filename)
            asset = {
                "filename": info.filename, "sha256": digest,
                "size_bytes": len(content), "format": suffix.lstrip("."),
                "width": None, "height": None, "blur_score": None,
                "perceptual_hash": None, "status": "valid"
            }
            try:
                with Image.open(io.BytesIO(content)) as image:
                    if image.width * image.height > MAX_PIXELS:
                        raise ImageArchiveError(f"{info.filename} exceeds the pixel limit.")
                    image.verify()
                with Image.open(io.BytesIO(content)) as image:
                    image.load()
                    asset["format"] = (image.format or suffix.lstrip(".")).lower()
                    asset["width"], asset["height"] = image.size
                    gray = image.convert("L")
                    # Variance of Laplacian: a heuristic, not a universal blur score.
                    edges = gray.filter(ImageFilter.FIND_EDGES)
                    pixels = list(edges.resize((min(256, edges.width), min(256, edges.height))).getdata())
                    mean = sum(pixels) / max(1, len(pixels))
                    asset["blur_score"] = round(sum((p - mean) ** 2 for p in pixels) / max(1, len(pixels)), 2)
                    asset["perceptual_hash"] = str(imagehash.phash(image))
                    visual_hashes.append((info.filename, imagehash.phash(image)))
                    if image.width < min_width or image.height < min_height:
                        issues.append({
                            "file": info.filename, "type": "low_resolution",
                            "severity": "medium",
                            "message": f"Image is {image.width}×{image.height}; recommended minimum is {min_width}×{min_height}."
                        })
                    if asset["blur_score"] < blur_threshold:
                        issues.append({
                            "file": info.filename, "type": "possible_blur",
                            "severity": "medium",
                            "message": f"Low edge-detail score ({asset['blur_score']}); review image sharpness."
                        })
            except ImageArchiveError:
                raise
            except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError):
                asset["status"] = "corrupted"
                issues.append({
                    "file": info.filename, "type": "corrupted_image",
                    "severity": "high", "message": "The file has an image extension but could not be decoded."
                })
            assets.append(asset)

    for names in exact_groups.values():
        if len(names) > 1:
            for name in names:
                issues.append({
                    "file": name, "type": "exact_duplicate", "severity": "medium",
                    "message": "Identical file content also appears as: " + ", ".join(n for n in names if n != name)
                })

    # Pairwise pHash comparison is bounded by MAX_FILES.
    similar_pairs = []
    for i, (name_a, hash_a) in enumerate(visual_hashes):
        for name_b, hash_b in visual_hashes[i + 1:]:
            distance = hash_a - hash_b
            if 0 < distance <= hash_distance:
                similar_pairs.append({"file_a": name_a, "file_b": name_b, "hash_distance": int(distance)})

    counts = defaultdict(int)
    for issue in issues:
        counts[issue["type"]] += 1
    return {
        "status": "analyzed", "image_count": image_count,
        "valid_image_count": sum(a["status"] == "valid" for a in assets),
        "corrupted_image_count": sum(a["status"] == "corrupted" for a in assets),
        "issue_count": len(issues), "issue_counts": dict(counts),
        "assets": assets, "issues": issues, "visually_similar_pairs": similar_pairs,
        "settings": {"min_width": min_width, "min_height": min_height,
                     "blur_threshold": blur_threshold, "hash_distance": hash_distance},
        "notes": [
            "Blur detection is a heuristic; inspect flagged images manually.",
            "Perceptual-hash matches indicate visual similarity, not semantic equivalence.",
            "No deep-learning object recognition is performed."
        ]
    }

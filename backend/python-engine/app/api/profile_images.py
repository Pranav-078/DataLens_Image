from fastapi import APIRouter, File, HTTPException, Query, UploadFile
from app.image_analysis.analyzer import analyze_zip, ImageArchiveError

router = APIRouter(prefix="/internal/profile/images", tags=["internal"])


@router.post("")
async def profile_images(
    file: UploadFile = File(...),
    min_width: int = Query(640, ge=1, le=10000),
    min_height: int = Query(480, ge=1, le=10000),
    blur_threshold: float = Query(80.0, ge=0, le=10000),
    hash_distance: int = Query(5, ge=1, le=16),
):
    if not file.filename or not file.filename.lower().endswith(".zip"):
        raise HTTPException(status_code=415, detail="Upload one ZIP archive containing images.")
    raw = await file.read(100 * 1024 * 1024 + 1)
    try:
        return analyze_zip(raw, min_width, min_height, blur_threshold, hash_distance)
    except ImageArchiveError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    finally:
        await file.close()

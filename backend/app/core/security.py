from __future__ import annotations

import hashlib
import os
import re
from pathlib import Path
from typing import Set

from fastapi import HTTPException, status

ALLOWED_EXTENSIONS: Set[str] = {".pdf", ".csv", ".xlsx", ".txt", ".json"}
FILENAME_SAFE_RE = re.compile(r"[^A-Za-z0-9._-]+")


def sanitize_filename(filename: str) -> str:
    """Strip directory traversal components and normalize unsafe characters."""
    base = os.path.basename(filename or "upload.txt")
    cleaned = FILENAME_SAFE_RE.sub("_", base).strip("._")
    if not cleaned:
        cleaned = "document.txt"
    return cleaned[:150]


def validate_upload_file(filename: str, content_bytes: bytes, max_bytes: int) -> str:
    """Validate file extension and size; return normalized extension."""
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file format '{ext}'. Allowed formats: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )
    if len(content_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(content_bytes) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.",
        )
    return ext


def compute_sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def compute_sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def safe_join_upload_path(upload_dir: str, safe_name: str, unique_prefix: str) -> Path:
    """Resolve upload destination safely inside upload_dir, preventing path traversal."""
    root = Path(upload_dir).resolve()
    target = (root / f"{unique_prefix}_{safe_name}").resolve()
    if root not in target.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid upload path.",
        )
    return target

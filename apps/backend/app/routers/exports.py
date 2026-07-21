"""Export endpoint: bundle all tailored resumes into a timestamped ZIP.

The ZIP contains an `applications.xlsx` overview and per-resume PDFs in
`resumes/` and `cover-letters/` subfolders. The ZIP is also persisted to
`apps/backend/data/exports/<timestamp>/` on disk as an audit trail before
being streamed back to the browser.
"""

from __future__ import annotations

import io
import logging
import re
import unicodedata
import zipfile
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from openpyxl import Workbook
from openpyxl.styles import Font
from pydantic import BaseModel

from app.config import settings
from app.database import db
from app.pdf import PDFRenderError, render_resume_pdf
from app.photo_store import temp_photos

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/resumes", tags=["exports"])


class ExportApplicationsRequest(BaseModel):
    """Optional client-supplied data not stored in the DB."""

    remarks: dict[str, str] = {}
    photoUrl: str | None = None
    locale: str | None = None
    save_only: bool = False


_EXCEL_COLUMNS = [
    "Role",
    "Company",
    "Status",
    "Applied At",
    "Resume File",
    "Cover Letter File",
    "Remarks",
]

_INVALID_FILENAME = re.compile(r'[/\\:*?"<>|]+')


def _sanitize_part(value: str | None) -> str:
    """Sanitize a single filename component (no extension)."""
    if not value:
        return ""
    normalized = unicodedata.normalize("NFC", value).strip()
    cleaned = _INVALID_FILENAME.sub("-", normalized)
    cleaned = re.sub(r"\s+", "_", cleaned)
    return cleaned[:80]


def _build_filename(
    name: str | None,
    job_title: str | None,
    company: str | None,
    fallback_id: str,
    kind: str = "resume",
) -> str:
    """Mirror the frontend buildResumeFilename convention."""
    parts: list[str] = []
    for value in (name, job_title, company):
        cleaned = _sanitize_part(value)
        if cleaned:
            parts.append(cleaned)
    if not parts:
        return f"{kind}_{fallback_id}.pdf"
    return "_".join(parts) + ".pdf"


def _format_applied_at(iso_value: str | None) -> str:
    if not iso_value:
        return ""
    try:
        dt = datetime.fromisoformat(iso_value.replace("Z", "+00:00"))
    except ValueError:
        return iso_value
    return dt.strftime("%Y-%m-%d %H:%M %Z").strip()


def _status_label(value: str | None) -> str:
    mapping = {
        "not_applied": "Not Applied",
        "in_progress": "In Progress",
        "applied": "Applied",
    }
    return mapping.get(value or "not_applied", "Not Applied")


def _build_print_url(
    kind: str,
    resume_id: str,
    page_size: str,
    photo_uuid: str | None,
    locale: str | None,
) -> str:
    """Build the frontend print URL the headless browser will render.

    Uses default template settings; users who want custom formatting per PDF
    should download from the builder instead.
    """
    params = [f"pageSize={page_size}"]
    if locale:
        params.append(f"lang={locale}")
    if kind == "resume":
        params.append("template=swiss-single")
        if photo_uuid:
            photo_ref = f"http://127.0.0.1:{settings.port}/api/v1/resumes/tmp-photo/{photo_uuid}"
            params.append(f"photoUrl={quote(photo_ref, safe='')}")
        return f"{settings.frontend_base_url}/print/resumes/{resume_id}?{'&'.join(params)}"
    return f"{settings.frontend_base_url}/print/cover-letter/{resume_id}?{'&'.join(params)}"


async def _render_pdf_safe(
    url: str, page_size: str, selector: str, margins: dict[str, int] | None = None
) -> bytes | None:
    """Render a PDF, swallow errors so a single bad resume doesn't kill the export."""
    try:
        return await render_resume_pdf(url, page_size, selector=selector, margins=margins)
    except PDFRenderError as exc:
        logger.warning(f"Skipping PDF for {url}: {exc}")
        return None
    except Exception as exc:  # noqa: BLE001
        logger.exception(f"Unexpected PDF render failure for {url}: {exc}")
        return None


@router.post("/export")
async def export_applications(request: ExportApplicationsRequest) -> StreamingResponse:
    """Build an XLSX + PDF bundle of every tailored resume.

    Writes to `data/exports/applications_<timestamp>/` on disk and also
    streams the resulting ZIP back to the caller.
    """
    resumes = [r for r in db.list_resumes() if not r.get("is_master")]
    if not resumes:
        raise HTTPException(status_code=404, detail="No tailored resumes to export")

    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H-%M-%S")
    export_root = settings.data_dir / "exports" / f"applications_{timestamp}"
    resumes_dir = export_root / "resumes"
    cover_letters_dir = export_root / "cover-letters"
    export_root.mkdir(parents=True, exist_ok=True)
    resumes_dir.mkdir(exist_ok=True)
    cover_letters_dir.mkdir(exist_ok=True)

    # Build workbook
    wb = Workbook()
    ws = wb.active
    ws.title = "Applications"
    ws.append(_EXCEL_COLUMNS)
    bold = Font(bold=True)
    for col_idx in range(1, len(_EXCEL_COLUMNS) + 1):
        ws.cell(row=1, column=col_idx).font = bold

    page_size = "A4"

    # Store photo in temp_photos once; all resume PDFs share the same UUID so
    # we don't re-encode on every iteration. Cleaned up after the loop.
    photo_uuid: str | None = None
    if request.photoUrl:
        from uuid import uuid4
        photo_uuid = str(uuid4())
        temp_photos[photo_uuid] = request.photoUrl

    # Render each PDF + write an XLSX row
    for resume in resumes:
        personal_info: dict[str, Any] = (resume.get("processed_data") or {}).get("personalInfo") or {}
        name = personal_info.get("name") or ""
        job_title = personal_info.get("targetJobTitle") or ""
        company = personal_info.get("targetCompany") or ""
        resume_id = resume["resume_id"]

        resume_filename = _build_filename(name, job_title, company, resume_id, "resume")
        cover_letter_filename = ""

        # Render the resume PDF
        resume_url = _build_print_url(
            "resume", resume_id, page_size, photo_uuid, request.locale
        )
        # Margins are baked into each page's HTML via PageContainer's inset
        # (see PrintPaginatedResume), so Playwright applies zero PDF margins.
        resume_margins = {"top": 0, "right": 0, "bottom": 0, "left": 0}
        pdf_bytes = await _render_pdf_safe(resume_url, page_size, ".resume-print", resume_margins)
        if pdf_bytes:
            (resumes_dir / resume_filename).write_bytes(pdf_bytes)
        else:
            resume_filename = ""  # row should reflect that no PDF was rendered

        # Render the cover letter if present
        if resume.get("cover_letter"):
            cl_url = _build_print_url(
                "cover-letter", resume_id, page_size, None, request.locale
            )
            cl_bytes = await _render_pdf_safe(cl_url, page_size, ".cover-letter-print")
            if cl_bytes:
                cover_letter_filename = _build_filename(
                    name, "Cover_Letter", company, resume_id, "cover-letter"
                )
                (cover_letters_dir / cover_letter_filename).write_bytes(cl_bytes)

        ws.append(
            [
                job_title,
                company,
                _status_label(resume.get("application_status")),
                _format_applied_at(resume.get("applied_at")),
                resume_filename,
                cover_letter_filename,
                request.remarks.get(resume_id, ""),
            ]
        )

    if photo_uuid:
        temp_photos.pop(photo_uuid, None)

    # Reasonable column widths
    column_widths = [36, 24, 14, 22, 48, 48, 60]
    for idx, width in enumerate(column_widths, start=1):
        ws.column_dimensions[ws.cell(row=1, column=idx).column_letter].width = width

    xlsx_path = export_root / "applications.xlsx"
    wb.save(xlsx_path)

    # Build the ZIP in memory; also persist a copy next to the folder.
    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in export_root.rglob("*"):
            if path.is_file():
                zf.write(path, path.relative_to(export_root))
    zip_bytes = zip_buffer.getvalue()
    (export_root.parent / f"applications_{timestamp}.zip").write_bytes(zip_bytes)

    if request.save_only:
        return JSONResponse({"saved": True, "timestamp": timestamp})

    filename = f"applications_{timestamp}.zip"
    return StreamingResponse(
        iter([zip_bytes]),
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )



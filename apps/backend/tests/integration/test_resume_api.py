"""Integration tests for resume CRUD endpoints."""

from unittest.mock import patch, AsyncMock, MagicMock
from uuid import uuid4

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app


@pytest.fixture
def client():
    transport = ASGITransport(app=app)
    return AsyncClient(transport=transport, base_url="http://test")


@pytest.fixture
def mock_resume_record(sample_resume):
    """A resume DB record with all fields."""
    return {
        "resume_id": "res-123",
        "content": "# Jane Doe\nSenior Backend Engineer",
        "content_type": "md",
        "filename": "resume.pdf",
        "is_master": True,
        "parent_id": None,
        "processed_data": sample_resume,
        "processing_status": "ready",
        "cover_letter": None,
        "outreach_message": None,
        "title": None,
        "original_markdown": "# Jane Doe\nSenior Backend Engineer",
        "created_at": "2026-01-01T00:00:00Z",
        "updated_at": "2026-01-01T00:00:00Z",
    }


class TestGetResume:
    """GET /api/v1/resumes?resume_id=..."""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_fetch_existing_resume(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        async with client:
            resp = await client.get("/api/v1/resumes", params={"resume_id": "res-123"})
        assert resp.status_code == 200
        data = resp.json()["data"]
        assert data["resume_id"] == "res-123"
        assert data["processed_resume"] is not None
        assert data["processed_resume"]["summary"] != ""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_fetch_nonexistent_returns_404(self, mock_db, client):
        mock_db.get_resume.return_value = None
        async with client:
            resp = await client.get("/api/v1/resumes", params={"resume_id": "nonexistent"})
        assert resp.status_code == 404


class TestListResumes:
    """GET /api/v1/resumes/list"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_list_excludes_master_by_default(self, mock_db, client):
        mock_db.list_resumes.return_value = [
            {"resume_id": "master", "is_master": True, "created_at": "2026-01-01", "updated_at": "2026-01-01"},
            {"resume_id": "tailored-1", "is_master": False, "created_at": "2026-01-02", "updated_at": "2026-01-02"},
        ]
        async with client:
            resp = await client.get("/api/v1/resumes/list")
        assert resp.status_code == 200
        data = resp.json()["data"]
        assert len(data) == 1
        assert data[0]["resume_id"] == "tailored-1"

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_list_includes_master_when_requested(self, mock_db, client):
        mock_db.list_resumes.return_value = [
            {"resume_id": "master", "is_master": True, "created_at": "2026-01-01", "updated_at": "2026-01-01"},
            {"resume_id": "tailored-1", "is_master": False, "created_at": "2026-01-02", "updated_at": "2026-01-02"},
        ]
        async with client:
            resp = await client.get("/api/v1/resumes/list", params={"include_master": True})
        assert resp.status_code == 200
        data = resp.json()["data"]
        assert len(data) == 2


class TestDeleteResume:
    """DELETE /api/v1/resumes/{resume_id}"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_delete_existing_resume(self, mock_db, client):
        mock_db.delete_resume.return_value = True
        async with client:
            resp = await client.delete("/api/v1/resumes/res-123")
        assert resp.status_code == 200

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_delete_nonexistent_returns_404(self, mock_db, client):
        mock_db.delete_resume.return_value = False
        async with client:
            resp = await client.delete("/api/v1/resumes/nonexistent")
        assert resp.status_code == 404


class TestUpdateTitle:
    """PATCH /api/v1/resumes/{resume_id}/title"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_title(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        mock_db.update_resume.return_value = {**mock_resume_record, "title": "New Title"}
        async with client:
            resp = await client.patch("/api/v1/resumes/res-123/title", json={"title": "New Title"})
        assert resp.status_code == 200

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_title_nonexistent_returns_404(self, mock_db, client):
        mock_db.get_resume.return_value = None
        async with client:
            resp = await client.patch("/api/v1/resumes/nonexistent/title", json={"title": "X"})
        assert resp.status_code == 404


class TestUpdateCoverLetter:
    """PATCH /api/v1/resumes/{resume_id}/cover-letter"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_cover_letter(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        mock_db.update_resume.return_value = {**mock_resume_record, "cover_letter": "Dear hiring manager..."}
        async with client:
            resp = await client.patch("/api/v1/resumes/res-123/cover-letter", json={"content": "Dear hiring manager..."})
        assert resp.status_code == 200


class TestUpdateOutreachMessage:
    """PATCH /api/v1/resumes/{resume_id}/outreach-message"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_outreach(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        mock_db.update_resume.return_value = {**mock_resume_record, "outreach_message": "Hi, I saw your posting..."}
        async with client:
            resp = await client.patch("/api/v1/resumes/res-123/outreach-message", json={"content": "Hi, I saw your posting..."})
        assert resp.status_code == 200


SAMPLE_TEMPLATE_SETTINGS = {
    "template": "modern-sidebar",
    "pageSize": "A4",
    "margins": {"top": 10, "bottom": 10, "left": 10, "right": 10},
    "spacing": {"section": 3, "item": 2, "lineHeight": 3},
    "fontSize": {"base": 5, "headerScale": 3, "headerFont": "serif", "bodyFont": "sans-serif"},
    "compactMode": False,
    "showContactIcons": False,
    "showPhoto": True,
    "accentColor": "blue",
    "compactProjectLinks": False,
    "sidebar": {
        "spacing": {"section": 3, "item": 2, "lineHeight": 3},
        "fontSize": {"base": 5, "headerScale": 3},
    },
}


class TestUpdateTemplateSettings:
    """PATCH /api/v1/resumes/{resume_id}/template-settings"""

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_template_settings(self, mock_db, client, mock_resume_record):
        mock_db.get_resume.return_value = mock_resume_record
        mock_db.update_resume.return_value = {
            **mock_resume_record,
            "template_settings": SAMPLE_TEMPLATE_SETTINGS,
        }
        async with client:
            resp = await client.patch(
                "/api/v1/resumes/res-123/template-settings",
                json={"settings": SAMPLE_TEMPLATE_SETTINGS},
            )
        assert resp.status_code == 200
        mock_db.update_resume.assert_called_once_with(
            "res-123", {"template_settings": SAMPLE_TEMPLATE_SETTINGS}
        )

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_template_settings_nonexistent_returns_404(self, mock_db, client):
        mock_db.get_resume.return_value = None
        async with client:
            resp = await client.patch(
                "/api/v1/resumes/nonexistent/template-settings",
                json={"settings": SAMPLE_TEMPLATE_SETTINGS},
            )
        assert resp.status_code == 404

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_update_template_settings_rejects_invalid_template(
        self, mock_db, client, mock_resume_record
    ):
        mock_db.get_resume.return_value = mock_resume_record
        invalid_settings = {**SAMPLE_TEMPLATE_SETTINGS, "template": "not-a-real-template"}
        async with client:
            resp = await client.patch(
                "/api/v1/resumes/res-123/template-settings",
                json={"settings": invalid_settings},
            )
        assert resp.status_code == 422

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_get_resume_returns_stored_template_settings(
        self, mock_db, client, mock_resume_record
    ):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "template_settings": SAMPLE_TEMPLATE_SETTINGS,
        }
        async with client:
            resp = await client.get("/api/v1/resumes", params={"resume_id": "res-123"})
        assert resp.status_code == 200
        data = resp.json()["data"]
        assert data["template_settings"]["template"] == "modern-sidebar"

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_get_resume_discards_corrupt_template_settings(
        self, mock_db, client, mock_resume_record
    ):
        mock_db.get_resume.return_value = {
            **mock_resume_record,
            "template_settings": {"template": "swiss-single"},  # missing required fields
        }
        async with client:
            resp = await client.get("/api/v1/resumes", params={"resume_id": "res-123"})
        assert resp.status_code == 200
        assert resp.json()["data"]["template_settings"] is None


class TestUpdateApplicationStatus:
    """PATCH /api/v1/resumes/{resume_id}/application-status

    Uses the real isolated_db (not a mock) so these tests exercise the actual
    async db.get_resume/update_resume calls end-to-end.
    """

    async def test_update_application_status_stamps_applied_at(
        self, isolated_db, client
    ):
        resume = await isolated_db.create_resume(
            content="# Jane Doe", is_master=True, processing_status="ready"
        )
        async with client:
            resp = await client.patch(
                f"/api/v1/resumes/{resume['resume_id']}/application-status",
                json={"status": "applied"},
            )
        assert resp.status_code == 200
        data = resp.json()
        assert data["application_status"] == "applied"
        assert data["applied_at"] is not None

        stored = await isolated_db.get_resume(resume["resume_id"])
        assert stored["application_status"] == "applied"
        assert stored["applied_at"] is not None

    async def test_update_application_status_clears_applied_at(
        self, isolated_db, client
    ):
        resume = await isolated_db.create_resume(
            content="# Jane Doe", is_master=True, processing_status="ready"
        )
        await isolated_db.update_resume(
            resume["resume_id"],
            {"application_status": "applied", "applied_at": "2026-01-01T00:00:00+00:00"},
        )
        async with client:
            resp = await client.patch(
                f"/api/v1/resumes/{resume['resume_id']}/application-status",
                json={"status": "rejected"},
            )
        assert resp.status_code == 200
        data = resp.json()
        assert data["application_status"] == "rejected"
        assert data["applied_at"] is None

    async def test_update_application_status_nonexistent_returns_404(
        self, isolated_db, client
    ):
        async with client:
            resp = await client.patch(
                "/api/v1/resumes/nonexistent/application-status",
                json={"status": "applied"},
            )
        assert resp.status_code == 404


class TestRetryProcessing:
    """POST /api/v1/resumes/{resume_id}/retry-processing"""

    @patch("app.routers.resumes.parse_resume_to_json", new_callable=AsyncMock)
    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_retry_successful(self, mock_db, mock_parse, client, mock_resume_record, sample_resume):
        failed_record = {**mock_resume_record, "processing_status": "failed"}
        mock_db.get_resume.return_value = failed_record
        mock_parse.return_value = sample_resume
        mock_db.update_resume.return_value = {**failed_record, "processing_status": "ready", "processed_data": sample_resume}
        async with client:
            resp = await client.post("/api/v1/resumes/res-123/retry-processing")
        assert resp.status_code == 200
        data = resp.json()
        assert data["processing_status"] == "ready"

    @patch("app.routers.resumes.db", new_callable=AsyncMock)
    async def test_retry_not_failed_returns_400(self, mock_db, client, mock_resume_record):
        # processing_status is "ready", not "failed"
        mock_db.get_resume.return_value = mock_resume_record
        async with client:
            resp = await client.post("/api/v1/resumes/res-123/retry-processing")
        assert resp.status_code == 400

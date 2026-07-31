"""End-to-end pipeline test through the REAL routers + a REAL (isolated) TinyDB.

Every existing integration test mocks the database away (``patch("...db")``), so
nothing proves that the core user journey actually persists through the routers.
This module fills that gap: it drives the genuine FastAPI app against the
disposable ``isolated_db`` fixture (a temp-file ``Database`` swapped into every
router module) and asserts real persisted state via the yielded db — not just
status codes. Only the LLM boundaries are mocked; the routers, schemas,
validation, and TinyDB persistence are all real.

Pipeline stages covered:
    upload  -> POST /api/v1/resumes/upload (parse_document + parse_resume_to_json mocked)
    jobs    -> POST /api/v1/jobs/upload
    fetch   -> GET  /api/v1/resumes?resume_id=...
    improve -> POST /api/v1/resumes/improve/preview then /improve/confirm
               (every LLM-touching service in the diff flow mocked)

The real LLM is NEVER called: parse_resume_to_json, extract_job_keywords,
generate_skill_target_plan, generate_resume_diffs, refine_resume, and the
auxiliary cover-letter/outreach/title generators are all replaced with
Mock/AsyncMock returning canned data.
"""

import contextlib
import copy
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from httpx import ASGITransport, AsyncClient

from app.main import app
from app.schemas.models import ResumeData


def _new_client():
    """A fresh ASGI-in-process client.

    httpx.AsyncClient cannot be reopened once its ``async with`` block exits, so
    multi-request flows construct one client per request rather than reusing a
    single fixture instance.
    """
    transport = ASGITransport(app=app)
    return AsyncClient(transport=transport, base_url="http://test")


@pytest.fixture
def client():
    """Async HTTP client bound to the real FastAPI app (ASGI in-process)."""
    return _new_client()


async def _upload_resume(isolated_db, sample_resume):
    """Upload a fake PDF through the real router with the parse boundary mocked.

    Returns the upload response. parse_document yields markdown and
    parse_resume_to_json yields the structured ``sample_resume`` dict, so the
    upload should end in ``processing_status == "ready"`` with ``sample_resume``
    persisted as ``processed_data``.
    """
    markdown = "# Jane Doe\nSenior Backend Engineer\njane@example.com\n"
    with (
        patch(
            "app.routers.resumes.parse_document",
            new_callable=AsyncMock,
            return_value=markdown,
        ),
        patch(
            "app.routers.resumes.parse_resume_to_json",
            new_callable=AsyncMock,
            return_value=copy.deepcopy(sample_resume),
        ),
    ):
        async with _new_client() as client:
            resp = await client.post(
                "/api/v1/resumes/upload",
                files={"file": ("resume.pdf", b"%PDF-1.4 fake", "application/pdf")},
            )
    return resp


class TestPipelineCore:
    """The minimum bar: upload -> store -> jobs -> fetch, end to end."""

    async def test_upload_persists_master_resume_through_router(
        self, isolated_db, sample_resume
    ):
        """Upload a fake PDF; assert the resume is the persisted master, marked
        ``ready``, with ``processed_data`` round-tripped through real TinyDB.

        This proves the upload handler actually wires parse_document ->
        parse_resume_to_json -> create_resume_atomic_master -> update_resume
        against a real database, which the DB-mocking tests cannot.
        """
        resp = await _upload_resume(isolated_db, sample_resume)

        assert resp.status_code == 200
        body = resp.json()
        assert body["processing_status"] == "ready"
        assert body["is_master"] is True
        resume_id = body["resume_id"]
        assert resume_id

        # Inspect REAL persisted state via the yielded isolated db.
        master = await isolated_db.get_master_resume()
        assert master is not None
        assert master["resume_id"] == resume_id
        assert master["processing_status"] == "ready"
        assert master["is_master"] is True
        # processed_data round-tripped through TinyDB JSON storage.
        assert master["processed_data"] is not None
        assert master["processed_data"]["personalInfo"]["name"] == "Jane Doe"
        assert (
            master["processed_data"]["summary"] == sample_resume["summary"]
        )
        # Exactly one resume exists, and it is the master.
        assert len(await isolated_db.list_resumes()) == 1

    async def test_jobs_upload_persists_job_through_router(
        self, isolated_db, client
    ):
        """POST /jobs/upload stores the JD text and returns a job_id that is
        actually retrievable from the real db; stats reflect one job.

        Fixture safety: ``isolated_db`` is listed before ``client`` (pytest
        resolves same-scope fixtures left-to-right), and the routers look up the
        module-global ``db`` at REQUEST time — so the monkeypatched isolated db
        is always the one the ASGI app reads, independent of when ``client`` was
        constructed.
        """
        async with client:
            resp = await client.post(
                "/api/v1/jobs/upload",
                json={
                    "job_descriptions": [
                        "Senior Python role building scalable FastAPI services. "
                        "Docker and AWS required."
                    ]
                },
            )

        assert resp.status_code == 200
        body = resp.json()
        job_ids = body["job_id"]
        assert isinstance(job_ids, list)
        assert len(job_ids) == 1
        job_id = job_ids[0]

        # Real persistence check via the yielded db.
        stored_job = await isolated_db.get_job(job_id)
        assert stored_job is not None
        assert "FastAPI" in stored_job["content"]
        assert (await isolated_db.get_stats())["total_jobs"] == 1

    async def test_full_journey_upload_jobs_then_fetch(
        self, isolated_db, sample_resume
    ):
        """The cohesive core journey in one flow: upload a resume, upload a job,
        then fetch the resume back by id — all through real routers + real db.

        Asserts the fetched ``processed_resume`` (a fully validated ResumeData)
        carries the expected summary, proving the stored data survives the
        round trip out through the GET handler. Also confirms both the resume
        and the job coexist in the same isolated database.
        """
        # 1. Upload.
        upload_resp = await _upload_resume(isolated_db, sample_resume)
        assert upload_resp.status_code == 200
        resume_id = upload_resp.json()["resume_id"]

        # The resume_id is recoverable from the db too (anti-theater).
        listed = await isolated_db.list_resumes()
        assert resume_id in {r["resume_id"] for r in listed}

        # 2. Jobs upload.
        async with _new_client() as client:
            jobs_resp = await client.post(
                "/api/v1/jobs/upload",
                json={"job_descriptions": ["Senior Python role at TechCorp."]},
            )
        assert jobs_resp.status_code == 200
        job_id = jobs_resp.json()["job_id"][0]
        assert await isolated_db.get_job(job_id) is not None

        # 3. Fetch the resume back through the real GET handler.
        async with _new_client() as client:
            fetch_resp = await client.get(
                "/api/v1/resumes", params={"resume_id": resume_id}
            )
        assert fetch_resp.status_code == 200
        data = fetch_resp.json()["data"]
        assert data["resume_id"] == resume_id
        assert data["raw_resume"]["processing_status"] == "ready"
        processed = data["processed_resume"]
        assert processed is not None
        assert processed["personalInfo"]["name"] == "Jane Doe"
        assert processed["summary"] == sample_resume["summary"]

        # Both resume and job live in the same isolated db.
        stats = await isolated_db.get_stats()
        assert stats["total_resumes"] == 1
        assert stats["total_jobs"] == 1
        assert stats["has_master_resume"] is True

    async def test_fetch_unknown_resume_returns_404(self, isolated_db, client):
        """Fetching a non-existent id is a real 404 from the GET handler against
        an empty isolated db (sanity guard that the fixture starts clean)."""
        async with client:
            resp = await client.get(
                "/api/v1/resumes", params={"resume_id": "does-not-exist"}
            )
        assert resp.status_code == 404
        assert await isolated_db.list_resumes() == []


class TestTailoringPipeline:
    """Stretch: the preview -> confirm tailoring handshake, end to end.

    The diff-based improve flow calls many LLM services. We mock every
    LLM-touching boundary imported into ``app.routers.resumes`` so the flow is
    deterministic, drive a real ``/improve/preview``, then echo the returned
    ``resume_preview`` back into ``/improve/confirm`` (exactly as the real
    client does). Confirm re-hashes the payload and validates the preview_hash
    persisted on the job, so a self-consistent round trip is what proves the
    handshake + tailored-resume persistence actually wire together.

    Refinement (``refine_resume``) is mocked to raise: the router explicitly
    catches refinement failures and falls back to the unrefined result, so the
    preview_hash is computed on our canned ``improved_data`` and the
    brittle ``RefinementResult`` attribute surface never has to be faked.
    """

    async def test_preview_then_confirm_persists_tailored_resume(
        self, isolated_db, sample_resume
    ):
        # Seed a master resume (with processed_data so the diff path runs) and a
        # job, both through the real upload routers.
        upload_resp = await _upload_resume(isolated_db, sample_resume)
        assert upload_resp.status_code == 200
        resume_id = upload_resp.json()["resume_id"]

        async with _new_client() as client:
            jobs_resp = await client.post(
                "/api/v1/jobs/upload",
                json={
                    "job_descriptions": [
                        "Senior Backend Engineer: Python, FastAPI, Docker, AWS."
                    ]
                },
            )
        assert jobs_resp.status_code == 200
        job_id = jobs_resp.json()["job_id"][0]

        # Canned tailored resume: identical personalInfo (required by the confirm
        # invariant) with a tweaked summary so we can prove the *tailored* copy
        # is what gets stored.
        #
        # Run it through ResumeData first so it carries the full, default-filled
        # key set the real ``parse_resume_to_json``/``apply_diffs`` pipeline
        # produces. The preview hashes this raw dict, while the preview *response*
        # serializes ``ResumeData.model_validate(...)``; canonicalizing here makes
        # the two byte-identical (mirroring production, where stored processed_data
        # is already Pydantic-normalized) so the confirm preview_hash matches.
        improved = ResumeData.model_validate(copy.deepcopy(sample_resume)).model_dump()
        improved["summary"] = (
            "Senior backend engineer with 6 years building scalable Python and "
            "FastAPI services on AWS and Docker."
        )

        diff_result = SimpleNamespace(changes=[])

        with (
            patch(
                "app.routers.resumes.extract_job_keywords",
                new_callable=AsyncMock,
                return_value={"keywords": ["Python", "FastAPI"], "required_skills": []},
            ),
            patch(
                "app.routers.resumes.generate_skill_target_plan",
                new_callable=AsyncMock,
                return_value={"accepted": [], "rejected": []},
            ),
            patch(
                "app.routers.resumes.verify_skill_target_plan",
                return_value={"accepted": [], "rejected": []},
            ),
            patch(
                "app.routers.resumes.generate_resume_diffs",
                new_callable=AsyncMock,
                return_value=diff_result,
            ),
            patch(
                "app.routers.resumes.apply_diffs",
                return_value=(copy.deepcopy(improved), [], []),
            ),
            patch("app.routers.resumes.verify_diff_result", return_value=[]),
            # Force the unrefined fallback path (handled gracefully by the router)
            # so we don't have to fake the RefinementResult object.
            patch(
                "app.routers.resumes.refine_resume",
                new_callable=AsyncMock,
                side_effect=RuntimeError("refinement disabled for test"),
            ),
            # Auxiliary generators are awaited in confirm; keep them cheap.
            patch(
                "app.routers.resumes.generate_resume_title",
                new_callable=AsyncMock,
                return_value="Senior Backend Engineer - TechCorp",
            ),
        ):
            # --- Preview (no persistence; resume_id stays null) ---
            async with _new_client() as client:
                preview_resp = await client.post(
                    "/api/v1/resumes/improve/preview",
                    json={"resume_id": resume_id, "job_id": job_id},
                )
            assert preview_resp.status_code == 200, preview_resp.text
            preview_data = preview_resp.json()["data"]
            assert preview_data["resume_id"] is None
            assert preview_data["job_id"] == job_id
            preview_resume = preview_data["resume_preview"]
            assert preview_resume["summary"] == improved["summary"]
            # Preview must NOT have persisted a tailored resume.
            assert (await isolated_db.get_stats())["total_resumes"] == 1
            # The preview_hash was persisted on the job for the confirm handshake.
            job_after_preview = await isolated_db.get_job(job_id)
            assert job_after_preview.get("preview_hash")

            # --- Confirm (echo the preview back, exactly as the client does) ---
            async with _new_client() as client:
                confirm_resp = await client.post(
                    "/api/v1/resumes/improve/confirm",
                    json={
                        "resume_id": resume_id,
                        "job_id": job_id,
                        "improved_data": preview_resume,
                        "improvements": preview_data["improvements"],
                    },
                )
            assert confirm_resp.status_code == 200, confirm_resp.text

        confirm_data = confirm_resp.json()["data"]
        tailored_id = confirm_data["resume_id"]
        assert tailored_id is not None
        assert tailored_id != resume_id

        # The tailored resume is REALLY persisted, as a non-master child of the
        # original, carrying the tailored summary.
        stored_tailored = await isolated_db.get_resume(tailored_id)
        assert stored_tailored is not None
        assert stored_tailored["is_master"] is False
        assert stored_tailored["parent_id"] == resume_id
        assert stored_tailored["processing_status"] == "ready"
        assert stored_tailored["processed_data"]["summary"] == improved["summary"]
        # personalInfo preserved from the master (the confirm invariant).
        assert (
            stored_tailored["processed_data"]["personalInfo"]
            == sample_resume["personalInfo"]
        )

        # An improvements record links original -> tailored for this job.
        improvement = await isolated_db.get_improvement_by_tailored_resume(tailored_id)
        assert improvement is not None
        assert improvement["original_resume_id"] == resume_id
        assert improvement["job_id"] == job_id

        # Master + tailored both present; master unchanged.
        stats = await isolated_db.get_stats()
        assert stats["total_resumes"] == 2
        assert stats["total_improvements"] == 1
        master = await isolated_db.get_master_resume()
        assert master["resume_id"] == resume_id
        assert master["processed_data"]["summary"] == sample_resume["summary"]

    async def test_preview_confirm_succeeds_for_non_canonical_stored_resume(
        self, isolated_db, sample_resume
    ):
        """A stored resume whose ``processed_data`` OMITS optional schema fields
        must still tailor + confirm successfully (regression for the confirm 400).

        ``improve/preview`` hashes the raw ``improved_data`` — here a project that
        omits the optional ``github``/``website`` keys ``ResumeData`` defaults to
        ``None`` — while ``improve/confirm`` hashes the schema-defaulted
        ``ResumeData`` round-trip. Before ``_hash_improved_data`` canonicalized
        both sides these diverged and confirm returned 400 ("preview hash
        mismatch"). NO canonicalize workaround is applied to ``improved`` here —
        that is exactly the point.
        """
        upload_resp = await _upload_resume(isolated_db, sample_resume)
        assert upload_resp.status_code == 200
        resume_id = upload_resp.json()["resume_id"]

        async with _new_client() as client:
            jobs_resp = await client.post(
                "/api/v1/jobs/upload",
                json={"job_descriptions": ["Senior Backend Engineer: Python, FastAPI."]},
            )
        assert jobs_resp.status_code == 200
        job_id = jobs_resp.json()["job_id"][0]

        # Non-canonical tailored data: a project missing the optional
        # github/website fields. personalInfo stays canonical/unchanged so the
        # confirm identity invariant holds; only personalProjects is non-canonical.
        improved = ResumeData.model_validate(copy.deepcopy(sample_resume)).model_dump()
        improved["summary"] = (
            "Senior backend engineer building Python and FastAPI services."
        )
        improved["personalProjects"] = [
            {
                "id": 1,
                "name": "Sidecar",
                "role": "Author",
                "years": "2022",
                "description": ["Shipped a CLI"],
            }  # deliberately NO github/website keys
        ]
        assert "github" not in improved["personalProjects"][0]

        with (
            patch(
                "app.routers.resumes.extract_job_keywords",
                new_callable=AsyncMock,
                return_value={"keywords": ["Python", "FastAPI"], "required_skills": []},
            ),
            patch(
                "app.routers.resumes.generate_skill_target_plan",
                new_callable=AsyncMock,
                return_value={"accepted": [], "rejected": []},
            ),
            patch(
                "app.routers.resumes.verify_skill_target_plan",
                return_value={"accepted": [], "rejected": []},
            ),
            patch(
                "app.routers.resumes.generate_resume_diffs",
                new_callable=AsyncMock,
                return_value=SimpleNamespace(changes=[]),
            ),
            patch(
                "app.routers.resumes.apply_diffs",
                return_value=(copy.deepcopy(improved), [], []),
            ),
            patch("app.routers.resumes.verify_diff_result", return_value=[]),
            patch(
                "app.routers.resumes.refine_resume",
                new_callable=AsyncMock,
                side_effect=RuntimeError("refinement disabled for test"),
            ),
            patch(
                "app.routers.resumes.generate_resume_title",
                new_callable=AsyncMock,
                return_value="Senior Backend Engineer",
            ),
        ):
            async with _new_client() as client:
                preview_resp = await client.post(
                    "/api/v1/resumes/improve/preview",
                    json={"resume_id": resume_id, "job_id": job_id},
                )
            assert preview_resp.status_code == 200, preview_resp.text
            preview_data = preview_resp.json()["data"]
            preview_resume = preview_data["resume_preview"]
            # The preview RESPONSE is schema-complete even though the stored
            # improved_data wasn't — this asymmetry is what used to break confirm.
            assert "github" in preview_resume["personalProjects"][0]

            async with _new_client() as client:
                confirm_resp = await client.post(
                    "/api/v1/resumes/improve/confirm",
                    json={
                        "resume_id": resume_id,
                        "job_id": job_id,
                        "improved_data": preview_resume,
                        "improvements": preview_data["improvements"],
                    },
                )
            assert confirm_resp.status_code == 200, confirm_resp.text

        # The tailored resume really persisted as a child of the master.
        tailored_id = confirm_resp.json()["data"]["resume_id"]
        assert tailored_id is not None and tailored_id != resume_id
        assert await isolated_db.get_resume(tailored_id) is not None


class TestConfigurableImproveTimeout:
    """Issue #776: the improve timeout is driven by settings.request_timeout_seconds
    (not a hardcoded 240), so a configured smaller value actually causes a 504."""

    async def test_preview_times_out_per_configured_setting(
        self, isolated_db, sample_resume, monkeypatch
    ):
        import asyncio

        from app.config import settings

        # Seed a master resume + a job through the real routers.
        resume_id = (await _upload_resume(isolated_db, sample_resume)).json()["resume_id"]
        async with _new_client() as client:
            jr = await client.post(
                "/api/v1/jobs/upload",
                json={"job_descriptions": ["Senior Python / FastAPI role."]},
            )
        job_id = jr.json()["job_id"][0]

        # Configure a tiny timeout and make the inner flow exceed it. The flow
        # body never really runs (it is cancelled), so no LLM mocking is needed.
        monkeypatch.setattr(settings, "request_timeout_seconds", 0.05)

        async def _slow_flow(**_kwargs):
            await asyncio.sleep(1.0)

        monkeypatch.setattr("app.routers.resumes._improve_preview_flow", _slow_flow)

        async with _new_client() as client:
            resp = await client.post(
                "/api/v1/resumes/improve/preview",
                json={"resume_id": resume_id, "job_id": job_id},
            )

        assert resp.status_code == 504, resp.text
        assert "timed out" in resp.json()["detail"].lower()


class TestSelectiveChangeConfirm:
    """Confirm with per-change accept/reject/edit decisions + tailor history.

    Drives the same real preview -> confirm handshake as ``TestTailoringPipeline``
    but sends ``change_adjustments``. The point is that the *server* replays the
    user's decisions: the preview hash still guards the LLM output, and what
    lands in the database reflects the boxes the user unticked and the text they
    rewrote — not whatever body a client felt like posting.
    """

    @staticmethod
    def _tailored(sample_resume):
        """A canned tailored resume with one summary + one skill change."""
        improved = ResumeData.model_validate(copy.deepcopy(sample_resume)).model_dump()
        improved["summary"] = "Rewritten by the model for a Kubernetes platform role."
        improved["additional"]["technicalSkills"] = [
            *sample_resume["additional"]["technicalSkills"],
            "Kubernetes",
        ]
        return improved

    @staticmethod
    def _mocks(improved):
        return (
            patch(
                "app.routers.resumes.extract_job_keywords",
                new_callable=AsyncMock,
                return_value={"keywords": ["Python", "Kubernetes"], "required_skills": []},
            ),
            patch(
                "app.routers.resumes.generate_skill_target_plan",
                new_callable=AsyncMock,
                return_value={"accepted": [], "rejected": []},
            ),
            patch(
                "app.routers.resumes.verify_skill_target_plan",
                return_value={"accepted": [], "rejected": []},
            ),
            patch(
                "app.routers.resumes.generate_resume_diffs",
                new_callable=AsyncMock,
                return_value=SimpleNamespace(changes=[]),
            ),
            patch(
                "app.routers.resumes.apply_diffs",
                return_value=(copy.deepcopy(improved), [], []),
            ),
            patch("app.routers.resumes.verify_diff_result", return_value=[]),
            patch(
                "app.routers.resumes.refine_resume",
                new_callable=AsyncMock,
                side_effect=RuntimeError("refinement disabled for test"),
            ),
            patch(
                "app.routers.resumes.generate_resume_title",
                new_callable=AsyncMock,
                return_value="Platform Engineer - TechCorp",
            ),
        )

    async def _preview(self, isolated_db, sample_resume, improved):
        """Seed resume + job, run a real preview, return (ids, preview payload)."""
        resume_id = (await _upload_resume(isolated_db, sample_resume)).json()["resume_id"]
        async with _new_client() as client:
            jobs_resp = await client.post(
                "/api/v1/jobs/upload",
                json={"job_descriptions": ["Platform Engineer: Python, Kubernetes."]},
            )
        job_id = jobs_resp.json()["job_id"][0]

        with contextlib.ExitStack() as stack:
            for mock in self._mocks(improved):
                stack.enter_context(mock)
            async with _new_client() as client:
                preview_resp = await client.post(
                    "/api/v1/resumes/improve/preview",
                    json={"resume_id": resume_id, "job_id": job_id},
                )
        assert preview_resp.status_code == 200, preview_resp.text
        return resume_id, job_id, preview_resp.json()["data"]

    async def _confirm(self, improved, resume_id, job_id, preview, adjustments):
        with contextlib.ExitStack() as stack:
            for mock in self._mocks(improved):
                stack.enter_context(mock)
            async with _new_client() as client:
                return await client.post(
                    "/api/v1/resumes/improve/confirm",
                    json={
                        "resume_id": resume_id,
                        "job_id": job_id,
                        "improved_data": preview["resume_preview"],
                        "improvements": preview["improvements"],
                        "change_adjustments": adjustments,
                    },
                )

    async def test_rejected_change_is_not_persisted(self, isolated_db, sample_resume):
        improved = self._tailored(sample_resume)
        resume_id, job_id, preview = await self._preview(
            isolated_db, sample_resume, improved
        )

        changes = preview["detailed_changes"]
        summary_idx = next(
            i for i, c in enumerate(changes) if c["field_path"] == "summary"
        )
        skill_idx = next(
            i
            for i, c in enumerate(changes)
            if c["field_path"] == "additional.technicalSkills"
        )

        confirm_resp = await self._confirm(
            improved,
            resume_id,
            job_id,
            preview,
            [{**changes[summary_idx], "index": summary_idx, "accepted": False}],
        )
        assert confirm_resp.status_code == 200, confirm_resp.text
        tailored_id = confirm_resp.json()["data"]["resume_id"]

        stored = (await isolated_db.get_resume(tailored_id))["processed_data"]
        # The deselected summary change was dropped...
        assert stored["summary"] == sample_resume["summary"]
        # ...while the change the user left ticked survived.
        assert "Kubernetes" in stored["additional"]["technicalSkills"]
        assert changes[skill_idx]["change_type"] == "added"

    async def test_edited_change_persists_the_users_text(
        self, isolated_db, sample_resume
    ):
        improved = self._tailored(sample_resume)
        resume_id, job_id, preview = await self._preview(
            isolated_db, sample_resume, improved
        )
        changes = preview["detailed_changes"]
        summary_idx = next(
            i for i, c in enumerate(changes) if c["field_path"] == "summary"
        )

        confirm_resp = await self._confirm(
            improved,
            resume_id,
            job_id,
            preview,
            [
                {
                    **changes[summary_idx],
                    "index": summary_idx,
                    "accepted": True,
                    "edited_value": "Words I actually wrote myself.",
                }
            ],
        )
        assert confirm_resp.status_code == 200, confirm_resp.text
        data = confirm_resp.json()["data"]

        stored = (await isolated_db.get_resume(data["resume_id"]))["processed_data"]
        assert stored["summary"] == "Words I actually wrote myself."
        # The response mirrors what was stored, not the raw preview.
        assert data["resume_preview"]["summary"] == "Words I actually wrote myself."

    async def test_adjustment_that_does_not_match_the_preview_is_rejected(
        self, isolated_db, sample_resume
    ):
        """A stale/tampered modal cannot redirect a decision onto another field."""
        improved = self._tailored(sample_resume)
        resume_id, job_id, preview = await self._preview(
            isolated_db, sample_resume, improved
        )
        changes = preview["detailed_changes"]
        summary_idx = next(
            i for i, c in enumerate(changes) if c["field_path"] == "summary"
        )

        confirm_resp = await self._confirm(
            improved,
            resume_id,
            job_id,
            preview,
            [
                {
                    **changes[summary_idx],
                    "index": summary_idx,
                    "new_value": "something the preview never produced",
                    "accepted": False,
                }
            ],
        )
        assert confirm_resp.status_code == 400, confirm_resp.text
        assert "retry preview" in confirm_resp.json()["detail"].lower()
        # Nothing was persisted.
        assert (await isolated_db.get_stats())["total_resumes"] == 1

    async def test_confirm_persists_tailor_history_for_the_builder_tab(
        self, isolated_db, sample_resume
    ):
        """The Tailor tab's data lives in the database, like every other tab."""
        improved = self._tailored(sample_resume)
        resume_id, job_id, preview = await self._preview(
            isolated_db, sample_resume, improved
        )
        confirm_resp = await self._confirm(improved, resume_id, job_id, preview, [])
        assert confirm_resp.status_code == 200, confirm_resp.text
        tailored_id = confirm_resp.json()["data"]["resume_id"]

        stored = await isolated_db.get_resume(tailored_id)
        assert len(stored["tailor_history"]) == 1

        # And it comes back out of the fetch endpoint the builder actually calls.
        async with _new_client() as client:
            fetch_resp = await client.get(
                "/api/v1/resumes", params={"resume_id": tailored_id}
            )
        assert fetch_resp.status_code == 200, fetch_resp.text
        history = fetch_resp.json()["data"]["tailor_history"]
        assert len(history) == 1
        entry = history[0]
        assert entry["tailored_at"]
        assert entry["diff_summary"]["total_changes"] == len(preview["detailed_changes"])
        assert any(c["field_path"] == "summary" for c in entry["detailed_changes"])

    async def test_tailor_history_reflects_the_applied_selection(
        self, isolated_db, sample_resume
    ):
        """History records what was applied, not what the model proposed."""
        improved = self._tailored(sample_resume)
        resume_id, job_id, preview = await self._preview(
            isolated_db, sample_resume, improved
        )
        changes = preview["detailed_changes"]
        summary_idx = next(
            i for i, c in enumerate(changes) if c["field_path"] == "summary"
        )
        confirm_resp = await self._confirm(
            improved,
            resume_id,
            job_id,
            preview,
            [{**changes[summary_idx], "index": summary_idx, "accepted": False}],
        )
        assert confirm_resp.status_code == 200, confirm_resp.text
        tailored_id = confirm_resp.json()["data"]["resume_id"]

        history = (await isolated_db.get_resume(tailored_id))["tailor_history"]
        recorded = history[0]["detailed_changes"]
        assert not any(c["field_path"] == "summary" for c in recorded)
        assert len(recorded) == len(changes) - 1

    async def test_master_resume_has_no_tailor_history(
        self, isolated_db, sample_resume
    ):
        """Sanity guard: an untailored resume reports an empty history."""
        resume_id = (await _upload_resume(isolated_db, sample_resume)).json()["resume_id"]
        async with _new_client() as client:
            resp = await client.get("/api/v1/resumes", params={"resume_id": resume_id})
        assert resp.status_code == 200
        assert resp.json()["data"]["tailor_history"] == []


class TestTailorHistoryAdjust:
    """Re-deciding an applied tailoring from the builder's Tailor tab.

    Runs a real tailoring through preview -> confirm, then drives
    ``POST /resumes/{id}/tailor-history/adjust`` against the persisted resume
    and asserts the *stored* resume and history both move.
    """

    async def _tailored_resume(self, isolated_db, sample_resume):
        """Confirm a tailoring and return (tailored_id, master summary)."""
        improved = ResumeData.model_validate(copy.deepcopy(sample_resume)).model_dump()
        improved["summary"] = "Model-written summary for a platform role."
        improved["additional"]["technicalSkills"] = [
            *sample_resume["additional"]["technicalSkills"],
            "Kubernetes",
        ]

        helper = TestSelectiveChangeConfirm()
        resume_id, job_id, preview = await helper._preview(
            isolated_db, sample_resume, improved
        )
        resp = await helper._confirm(improved, resume_id, job_id, preview, [])
        assert resp.status_code == 200, resp.text
        return resp.json()["data"]["resume_id"]

    async def test_unticking_a_change_reverts_it_in_the_saved_resume(
        self, isolated_db, sample_resume
    ):
        tailored_id = await self._tailored_resume(isolated_db, sample_resume)
        stored = await isolated_db.get_resume(tailored_id)
        changes = stored["tailor_history"][0]["detailed_changes"]
        summary_idx = next(
            i for i, c in enumerate(changes) if c["field_path"] == "summary"
        )
        assert changes[summary_idx]["accepted"] is True

        async with _new_client() as client:
            resp = await client.post(
                f"/api/v1/resumes/{tailored_id}/tailor-history/adjust",
                json={
                    "entry_index": 0,
                    "resume_data": stored["processed_data"],
                    "adjustments": [
                        {**changes[summary_idx], "index": summary_idx, "accepted": False}
                    ],
                },
            )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["warnings"] == []
        assert body["processed_resume"]["summary"] == sample_resume["summary"]

        # The database moved too — not just the response.
        after = await isolated_db.get_resume(tailored_id)
        assert after["processed_data"]["summary"] == sample_resume["summary"]
        # ...and the skill change the user left alone survived.
        assert "Kubernetes" in after["processed_data"]["additional"]["technicalSkills"]
        # The decision is remembered, so the checkbox stays unticked on reload.
        assert after["tailor_history"][0]["detailed_changes"][summary_idx]["accepted"] is False

    async def test_editing_a_change_rewrites_the_saved_resume(
        self, isolated_db, sample_resume
    ):
        tailored_id = await self._tailored_resume(isolated_db, sample_resume)
        stored = await isolated_db.get_resume(tailored_id)
        changes = stored["tailor_history"][0]["detailed_changes"]
        summary_idx = next(
            i for i, c in enumerate(changes) if c["field_path"] == "summary"
        )

        async with _new_client() as client:
            resp = await client.post(
                f"/api/v1/resumes/{tailored_id}/tailor-history/adjust",
                json={
                    "entry_index": 0,
                    "resume_data": stored["processed_data"],
                    "adjustments": [
                        {
                            **changes[summary_idx],
                            "index": summary_idx,
                            "accepted": True,
                            "edited_value": "A summary in my own voice.",
                        }
                    ],
                },
            )
        assert resp.status_code == 200, resp.text

        after = await isolated_db.get_resume(tailored_id)
        assert after["processed_data"]["summary"] == "A summary in my own voice."
        recorded = after["tailor_history"][0]["detailed_changes"][summary_idx]
        assert recorded["edited_value"] == "A summary in my own voice."

    async def test_untick_then_retick_restores_the_tailored_wording(
        self, isolated_db, sample_resume
    ):
        tailored_id = await self._tailored_resume(isolated_db, sample_resume)
        stored = await isolated_db.get_resume(tailored_id)
        tailored_summary = stored["processed_data"]["summary"]
        changes = stored["tailor_history"][0]["detailed_changes"]
        idx = next(i for i, c in enumerate(changes) if c["field_path"] == "summary")

        async def adjust(accepted: bool):
            current = await isolated_db.get_resume(tailored_id)
            entry_changes = current["tailor_history"][0]["detailed_changes"]
            async with _new_client() as client:
                return await client.post(
                    f"/api/v1/resumes/{tailored_id}/tailor-history/adjust",
                    json={
                        "entry_index": 0,
                        "resume_data": current["processed_data"],
                        "adjustments": [
                            {**entry_changes[idx], "index": idx, "accepted": accepted}
                        ],
                    },
                )

        assert (await adjust(False)).status_code == 200
        assert (await isolated_db.get_resume(tailored_id))["processed_data"][
            "summary"
        ] == sample_resume["summary"]

        assert (await adjust(True)).status_code == 200
        assert (await isolated_db.get_resume(tailored_id))["processed_data"][
            "summary"
        ] == tailored_summary

    async def test_a_hand_edited_field_is_reported_and_left_alone(
        self, isolated_db, sample_resume
    ):
        tailored_id = await self._tailored_resume(isolated_db, sample_resume)
        stored = await isolated_db.get_resume(tailored_id)
        changes = stored["tailor_history"][0]["detailed_changes"]
        idx = next(i for i, c in enumerate(changes) if c["field_path"] == "summary")

        # The builder's live copy has a manual edit the tailoring never made.
        live = copy.deepcopy(stored["processed_data"])
        live["summary"] = "I rewrote this myself after tailoring."

        async with _new_client() as client:
            resp = await client.post(
                f"/api/v1/resumes/{tailored_id}/tailor-history/adjust",
                json={
                    "entry_index": 0,
                    "resume_data": live,
                    "adjustments": [{**changes[idx], "index": idx, "accepted": False}],
                },
            )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["warnings"], "a clobbered hand-edit must be reported"
        assert body["processed_resume"]["summary"] == "I rewrote this myself after tailoring."

    async def test_unknown_entry_index_is_404(self, isolated_db, sample_resume):
        tailored_id = await self._tailored_resume(isolated_db, sample_resume)
        stored = await isolated_db.get_resume(tailored_id)
        async with _new_client() as client:
            resp = await client.post(
                f"/api/v1/resumes/{tailored_id}/tailor-history/adjust",
                json={
                    "entry_index": 9,
                    "resume_data": stored["processed_data"],
                    "adjustments": [],
                },
            )
        assert resp.status_code == 404

    async def test_mismatched_adjustment_is_rejected_without_persisting(
        self, isolated_db, sample_resume
    ):
        tailored_id = await self._tailored_resume(isolated_db, sample_resume)
        stored = await isolated_db.get_resume(tailored_id)
        changes = stored["tailor_history"][0]["detailed_changes"]
        idx = next(i for i, c in enumerate(changes) if c["field_path"] == "summary")

        async with _new_client() as client:
            resp = await client.post(
                f"/api/v1/resumes/{tailored_id}/tailor-history/adjust",
                json={
                    "entry_index": 0,
                    "resume_data": stored["processed_data"],
                    "adjustments": [
                        {
                            **changes[idx],
                            "index": idx,
                            "new_value": "never recorded",
                            "accepted": False,
                        }
                    ],
                },
            )
        assert resp.status_code == 400, resp.text

        after = await isolated_db.get_resume(tailored_id)
        assert after["processed_data"]["summary"] == stored["processed_data"]["summary"]


class TestTailorHistoryImport:
    """Adopting a browser-local tailoring log into the resume record.

    Sessions tailored before the history moved server-side live only in the
    builder's localStorage. Importing them is what gives those sessions the
    same editable controls as new ones — and it must never overwrite the
    server's own copy, which carries decision state the browser log lacks.
    """

    LEGACY_ENTRY = {
        "diff_summary": {
            "total_changes": 1,
            "skills_added": 1,
            "skills_removed": 0,
            "descriptions_modified": 0,
            "certifications_added": 0,
            "high_risk_changes": 1,
        },
        "detailed_changes": [
            {
                "field_path": "additional.technicalSkills",
                "field_type": "skill",
                "change_type": "added",
                "new_value": "Kubernetes",
                "confidence": "high",
            }
        ],
        "tailored_at": "2026-07-01T09:00:00+00:00",
    }

    async def test_import_adopts_a_local_log(self, isolated_db, sample_resume):
        resume_id = (await _upload_resume(isolated_db, sample_resume)).json()["resume_id"]
        assert (await isolated_db.get_resume(resume_id))["tailor_history"] == []

        async with _new_client() as client:
            resp = await client.post(
                f"/api/v1/resumes/{resume_id}/tailor-history/import",
                json={"entries": [self.LEGACY_ENTRY]},
            )
        assert resp.status_code == 200, resp.text
        body = resp.json()
        assert body["imported"] is True

        stored = (await isolated_db.get_resume(resume_id))["tailor_history"]
        assert len(stored) == 1
        # Legacy records carry no decision state; they default to "applied".
        change = stored[0]["detailed_changes"][0]
        assert change["accepted"] is True
        assert change["edited_value"] is None

    async def test_import_never_overwrites_server_history(
        self, isolated_db, sample_resume
    ):
        """The stored copy wins — it holds decisions the browser log doesn't."""
        helper = TestTailorHistoryAdjust()
        tailored_id = await helper._tailored_resume(isolated_db, sample_resume)
        before = (await isolated_db.get_resume(tailored_id))["tailor_history"]
        assert len(before) == 1

        async with _new_client() as client:
            resp = await client.post(
                f"/api/v1/resumes/{tailored_id}/tailor-history/import",
                json={"entries": [self.LEGACY_ENTRY]},
            )
        assert resp.status_code == 200, resp.text
        assert resp.json()["imported"] is False

        after = (await isolated_db.get_resume(tailored_id))["tailor_history"]
        assert after == before

    async def test_import_is_idempotent(self, isolated_db, sample_resume):
        """The builder attempts this on every load, so twice must equal once."""
        resume_id = (await _upload_resume(isolated_db, sample_resume)).json()["resume_id"]

        async with _new_client() as client:
            first = await client.post(
                f"/api/v1/resumes/{resume_id}/tailor-history/import",
                json={"entries": [self.LEGACY_ENTRY]},
            )
            second = await client.post(
                f"/api/v1/resumes/{resume_id}/tailor-history/import",
                json={"entries": [self.LEGACY_ENTRY]},
            )
        assert first.json()["imported"] is True
        assert second.json()["imported"] is False
        assert len((await isolated_db.get_resume(resume_id))["tailor_history"]) == 1

    async def test_empty_import_is_a_no_op(self, isolated_db, sample_resume):
        resume_id = (await _upload_resume(isolated_db, sample_resume)).json()["resume_id"]
        async with _new_client() as client:
            resp = await client.post(
                f"/api/v1/resumes/{resume_id}/tailor-history/import",
                json={"entries": []},
            )
        assert resp.status_code == 200
        assert resp.json()["imported"] is False
        assert (await isolated_db.get_resume(resume_id))["tailor_history"] == []

    async def test_import_unknown_resume_is_404(self, isolated_db):
        async with _new_client() as client:
            resp = await client.post(
                "/api/v1/resumes/nope/tailor-history/import",
                json={"entries": [self.LEGACY_ENTRY]},
            )
        assert resp.status_code == 404

    async def test_imported_session_can_then_be_adjusted(
        self, isolated_db, sample_resume
    ):
        """The point of importing: an old session becomes revertable."""
        resume_id = (await _upload_resume(isolated_db, sample_resume)).json()["resume_id"]
        # Give the resume the skill the legacy session claims to have added.
        data = copy.deepcopy(sample_resume)
        data["additional"]["technicalSkills"] = [
            *sample_resume["additional"]["technicalSkills"],
            "Kubernetes",
        ]
        await isolated_db.update_resume(resume_id, {"processed_data": data})

        async with _new_client() as client:
            await client.post(
                f"/api/v1/resumes/{resume_id}/tailor-history/import",
                json={"entries": [self.LEGACY_ENTRY]},
            )
            changes = (await isolated_db.get_resume(resume_id))["tailor_history"][0][
                "detailed_changes"
            ]
            resp = await client.post(
                f"/api/v1/resumes/{resume_id}/tailor-history/adjust",
                json={
                    "entry_index": 0,
                    "resume_data": data,
                    "adjustments": [{**changes[0], "index": 0, "accepted": False}],
                },
            )
        assert resp.status_code == 200, resp.text
        after = await isolated_db.get_resume(resume_id)
        assert "Kubernetes" not in after["processed_data"]["additional"]["technicalSkills"]

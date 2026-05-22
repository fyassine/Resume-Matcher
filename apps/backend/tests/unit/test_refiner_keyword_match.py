"""Tests for the weighted keyword matcher (JDM-001).

Mirrors `apps/frontend/tests/keyword-matcher.test.ts` so backend and frontend
scoring stay aligned.
"""

from __future__ import annotations

from app.services.refiner import (
    _keyword_in_text,
    _porter_stem,
    calculate_keyword_match,
    compute_keyword_match_detail,
    remove_ai_phrases,
)


class TestPorterStem:
    def test_collapses_plurals(self) -> None:
        assert _porter_stem("algorithms") == _porter_stem("algorithm")
        assert _porter_stem("frameworks") == _porter_stem("framework")
        assert _porter_stem("methods") == _porter_stem("method")

    def test_collapses_ing_ed_base(self) -> None:
        assert _porter_stem("imaging") == _porter_stem("image")
        assert _porter_stem("imaged") == _porter_stem("image")
        assert _porter_stem("images") == _porter_stem("image")

    def test_leaves_short_words_alone(self) -> None:
        assert _porter_stem("go") == "go"
        assert _porter_stem("ai") == "ai"


class TestKeywordInText:
    def test_acronyms_match_verbatim_not_substring(self) -> None:
        # 'ct' is whitelisted: matches 'CT' but never the inside of 'connect'.
        assert _keyword_in_text("CT", "CT scan completed")
        assert not _keyword_in_text("CT", "connect the cables")

    def test_plural_singular_via_stemming(self) -> None:
        assert _keyword_in_text("algorithms", "designed an algorithm pipeline")
        assert _keyword_in_text("algorithm", "developed novel algorithms today")

    def test_phrase_matches_contiguously(self) -> None:
        assert _keyword_in_text("medical imaging", "expert in medical imaging analysis")
        # 'scene' missing between '3d' and 'reconstruction' — not contiguous.
        assert not _keyword_in_text("3D scene reconstruction", "performed 3D reconstruction")


class TestComputeKeywordMatchDetail:
    def _resume(self, summary: str) -> dict:
        return {"summary": summary}

    def test_weighted_scoring(self) -> None:
        # Matched: 1 required (2.0) + 1 preferred (1.5) = 3.5
        # Total:   1 required (2.0) + 2 preferred (3.0) + 2 keywords (2.0) = 7.0
        # 3.5 / 7.0 = 50%
        detail = compute_keyword_match_detail(
            self._resume("alpha bravo project work"),
            {
                "required_skills": ["alpha"],
                "preferred_skills": ["bravo", "charlie"],
                "keywords": ["delta", "echo"],
            },
        )
        assert detail["score"] == 50.0
        assert len(detail["matched"]) == 2
        assert len(detail["missing"]) == 3

    def test_missing_lists_required_and_preferred(self) -> None:
        detail = compute_keyword_match_detail(
            self._resume("nothing relevant"),
            {
                "required_skills": ["PyTorch"],
                "preferred_skills": ["MRI"],
                "keywords": [],
            },
        )
        missing_keywords = [m["keyword"] for m in detail["missing"]]
        assert "PyTorch" in missing_keywords
        assert "MRI" in missing_keywords

    def test_zero_when_no_keywords(self) -> None:
        detail = compute_keyword_match_detail(
            self._resume("anything"),
            {"required_skills": [], "preferred_skills": [], "keywords": []},
        )
        assert detail["score"] == 0.0
        assert detail["matched"] == []
        assert detail["missing"] == []


class TestCalculateKeywordMatchWrapper:
    """`calculate_keyword_match` must still return a float between 0 and 100."""

    def test_wrapper_returns_same_score_as_detail(self) -> None:
        resume = {"summary": "Python and PyTorch projects"}
        keywords = {
            "required_skills": ["Python"],
            "preferred_skills": ["PyTorch"],
            "keywords": [],
        }
        assert calculate_keyword_match(resume, keywords) == compute_keyword_match_detail(
            resume, keywords
        )["score"]


class TestRemoveAiPhrasesImmutableSubtrees:
    """`remove_ai_phrases` must not rewrite personalInfo/customSections/sectionMeta.

    The confirm endpoint validates personalInfo byte-for-byte against the
    original. If the phrase scrubber rewrites e.g. personalInfo.title (a free
    text field), confirm fails with a 400.
    """

    def test_personal_info_preserved_even_with_blacklisted_phrase(self) -> None:
        data = {
            "personalInfo": {
                "name": "Robust Researcher",  # contains 'robust'
                "title": "Robust ML Engineer",  # contains 'robust'
                "email": "x@example.com",
            },
            "summary": "Built robust pipelines for image analysis.",
        }
        cleaned, removed = remove_ai_phrases(data, job_description="")

        # personalInfo must be byte-identical to the input.
        assert cleaned["personalInfo"] == data["personalInfo"]
        # The summary, which is mutable, still gets scrubbed.
        assert "robust" not in cleaned["summary"].lower()
        # The phrase was still tracked as removed (from summary).
        assert "robust" in {phrase.lower() for phrase in removed}

    def test_custom_sections_and_section_meta_preserved(self) -> None:
        data = {
            "personalInfo": {"name": "X"},
            "customSections": [
                {"title": "Robust Side Projects", "content": "robust work"}
            ],
            "sectionMeta": {"summary": {"label": "Robust Summary"}},
            "summary": "robust pipelines",
        }
        cleaned, _ = remove_ai_phrases(data, job_description="")
        assert cleaned["customSections"] == data["customSections"]
        assert cleaned["sectionMeta"] == data["sectionMeta"]
        assert "robust" not in cleaned["summary"].lower()

    def test_jd_protected_phrase_skipped_everywhere(self) -> None:
        data = {
            "personalInfo": {"name": "X"},
            "summary": "robust pipelines",
        }
        # When the phrase appears in the JD it is protected from removal.
        cleaned, removed = remove_ai_phrases(data, job_description="robust systems")
        assert cleaned["summary"] == "robust pipelines"
        assert removed == []

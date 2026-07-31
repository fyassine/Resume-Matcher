"""Content guards on the tailoring prompts.

Two invariants this locks:
1. JD-keyword incorporation is the DEFAULT across sections (the maintainer goal).
2. The anti-fabrication clauses stay present. Per the truthfulness audit,
   invented bullet *narrative* (e.g. "led 12 engineers") is NOT caught by
   verify_diff_result (its metric regex misses bare counts) or verify_alignment
   (which only checks skills/certs/companies) — so these prompt clauses are the
   ONLY guard. If a future edit drops them, this test fails loudly.
"""

from app.prompts.templates import (
    COVER_LETTER_PROMPT,
    DIFF_IMPROVE_PROMPT,
    DIFF_STRATEGY_INSTRUCTIONS,
    EXTRACT_KEYWORDS_PROMPT,
)
from app.prompts.refinement import KEYWORD_INJECTION_PROMPT


class TestJdIncorporationIsDefault:
    def test_diff_prompt_reframes_by_default(self):
        assert "By DEFAULT" in DIFF_IMPROVE_PROMPT
        assert "reframe" in DIFF_IMPROVE_PROMPT.lower()

    def test_keyword_injection_targets_every_section_by_default(self):
        assert "EVERY section" in KEYWORD_INJECTION_PROMPT
        assert "DEFAULT" in KEYWORD_INJECTION_PROMPT

    def test_cover_letter_reframes_in_jd_terminology(self):
        assert "terminology" in COVER_LETTER_PROMPT.lower()


class TestAntiFabricationClausesPresent:
    def test_diff_prompt_keeps_no_invented_work_clauses(self):
        # rule 11's reframe permission must ship WITH its anti-fabrication clause
        assert "Do NOT add new work, metrics, or responsibilities" in DIFF_IMPROVE_PROMPT
        # rule 2 must remain
        assert "Do not invent metrics or achievements not supported by the original resume" in DIFF_IMPROVE_PROMPT

    def test_keyword_injection_keeps_no_invent_clauses(self):
        assert "do not invent new content, metrics, or work history" in KEYWORD_INJECTION_PROMPT
        assert "Do NOT add skills, technologies, or certifications not in the master resume" in KEYWORD_INJECTION_PROMPT

    def test_cover_letter_keeps_no_invent_clauses(self):
        assert "Do NOT invent information not in the resume" in COVER_LETTER_PROMPT
        assert "proven experience supports it" in COVER_LETTER_PROMPT

    def test_full_strategy_keeps_its_anti_fabrication_clause(self):
        # "full" is the permissive strategy; its licence to add bullets and
        # skills must ship WITH the clause that bounds it.
        assert (
            "Never invent new responsibilities, employers, or metrics."
            in DIFF_STRATEGY_INSTRUCTIONS["full"]
        )


class TestCategorizedSkillsAreReachable:
    """Sidebar templates render skillCategories, not the flat list.

    If the diff prompt stops advertising the categorized path, skill tailoring
    silently becomes invisible on those templates.
    """

    def test_diff_prompt_advertises_skill_category_path(self):
        assert "additional.skillCategories[i].skills" in DIFF_IMPROVE_PROMPT

    def test_diff_prompt_asks_for_one_change_per_skill(self):
        assert "Emit one add_skill change per skill" in DIFF_IMPROVE_PROMPT


class TestLogisticsTermsAreNotSkills:
    """"remote"/"w/m/d" are working arrangements, not technical focus areas."""

    def test_diff_prompt_excludes_logistics_terms(self):
        assert "working arrangement, not the work" in DIFF_IMPROVE_PROMPT

    def test_keyword_extraction_excludes_logistics_terms(self):
        assert "Do NOT extract employment or location terms" in EXTRACT_KEYWORDS_PROMPT


class TestFullStrategyIsNotCapped:
    """"full" must not inherit the conservative change-count cap."""

    def test_conservative_strategies_cap_change_count(self):
        for prompt_id in ("nudge", "keywords"):
            assert (
                "Keep the total number of changes small"
                in DIFF_STRATEGY_INSTRUCTIONS[prompt_id]
            )

    def test_full_strategy_is_uncapped_and_sweeps_every_entry(self):
        full = DIFF_STRATEGY_INSTRUCTIONS["full"]
        assert "Keep the total number of changes small" not in full
        assert "EVERY work, research, project, and education entry" in full

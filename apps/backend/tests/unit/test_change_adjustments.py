"""Unit tests for apply_change_adjustments() — per-change accept/reject/edit.

These back the diff-preview modal's "pick which changes to apply, and edit them
first" flow. The invariant under test: replaying a user's decisions against the
recomputed diff yields exactly the resume they saw, and rejecting *every* change
round-trips back to the original.
"""

import copy

import pytest

from app.schemas.models import ChangeAdjustment
from app.services.improver import (
    ChangeAdjustmentError,
    apply_change_adjustments,
    calculate_resume_diff,
)


def _adjust(
    changes,
    index: int,
    *,
    accepted: bool = True,
    edited_value: str | None = None,
) -> ChangeAdjustment:
    """Build an adjustment that echoes the change at ``index``."""
    change = changes[index]
    return ChangeAdjustment(
        index=index,
        field_path=change.field_path,
        change_type=change.change_type,
        original_value=change.original_value,
        new_value=change.new_value,
        accepted=accepted,
        edited_value=edited_value,
    )


def _find(changes, *, field_path: str, change_type: str, value: str | None = None) -> int:
    for idx, change in enumerate(changes):
        if change.field_path != field_path or change.change_type != change_type:
            continue
        if value is not None and change.new_value != value and change.original_value != value:
            continue
        return idx
    raise AssertionError(
        f"No {change_type} change at {field_path}"
        + (f" for {value!r}" if value else "")
        + f" in {[(c.field_path, c.change_type, c.new_value) for c in changes]}"
    )


@pytest.fixture
def improved(sample_resume) -> dict:
    """A tailored variant touching every kind of diff the modal can show."""
    data = copy.deepcopy(sample_resume)
    data["summary"] = "Backend engineer specialising in Kubernetes-native Python platforms."
    data["additional"]["technicalSkills"] = [
        "Python",
        "FastAPI",
        "Docker",
        "AWS",
        "PostgreSQL",
        "Kubernetes",  # added
    ]  # Redis removed
    data["additional"]["certificationsTraining"] = [
        "AWS Solutions Architect Associate",
        "CKA: Certified Kubernetes Administrator",  # added
    ]
    data["workExperience"][0]["description"] = [
        "Built REST APIs serving 50K requests/day using Python and FastAPI",
        "Led migration from monolith to Kubernetes microservices",  # modified
        "Mentored 3 junior developers on backend best practices",
        "Owned the platform on-call rotation",  # added
    ]
    data["workExperience"][1]["description"] = [
        "Developed payment processing system handling $2M monthly",
        # second bullet removed
    ]
    data["education"][0]["description"] = "Graduated with honors; distributed systems focus"
    return data


class TestAcceptAll:
    def test_no_adjustments_is_identity(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        result, warnings = apply_change_adjustments(sample_resume, improved, changes, [])
        assert result == improved
        assert warnings == []

    def test_explicitly_accepting_every_change_is_identity(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        adjustments = [_adjust(changes, i) for i in range(len(changes))]
        result, _ = apply_change_adjustments(sample_resume, improved, changes, adjustments)
        assert result == improved

    def test_does_not_mutate_its_inputs(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        improved_before = copy.deepcopy(improved)
        original_before = copy.deepcopy(sample_resume)
        adjustments = [_adjust(changes, i, accepted=False) for i in range(len(changes))]
        apply_change_adjustments(sample_resume, improved, changes, adjustments)
        assert improved == improved_before
        assert sample_resume == original_before


class TestRejectAll:
    def test_rejecting_every_change_restores_the_original(self, sample_resume, improved):
        """The strongest guarantee: deselect everything and you keep your resume."""
        _, changes = calculate_resume_diff(sample_resume, improved)
        adjustments = [_adjust(changes, i, accepted=False) for i in range(len(changes))]
        result, _ = apply_change_adjustments(sample_resume, improved, changes, adjustments)

        _, residual = calculate_resume_diff(sample_resume, result)
        assert residual == [], (
            "Rejecting every change should leave no diff against the original; "
            f"got {[(c.field_path, c.change_type, c.new_value) for c in residual]}"
        )


class TestRejectIndividual:
    def test_reject_summary_restores_original_text(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(changes, field_path="summary", change_type="modified")
        result, _ = apply_change_adjustments(
            sample_resume, improved, changes, [_adjust(changes, idx, accepted=False)]
        )
        assert result["summary"] == sample_resume["summary"]
        # Everything else survives.
        assert "Kubernetes" in result["additional"]["technicalSkills"]

    def test_reject_added_skill_drops_only_that_skill(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(
            changes,
            field_path="additional.technicalSkills",
            change_type="added",
            value="Kubernetes",
        )
        result, _ = apply_change_adjustments(
            sample_resume, improved, changes, [_adjust(changes, idx, accepted=False)]
        )
        assert "Kubernetes" not in result["additional"]["technicalSkills"]
        assert "Redis" not in result["additional"]["technicalSkills"]  # removal still applied
        assert result["summary"] == improved["summary"]

    def test_reject_removed_skill_brings_it_back(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(
            changes,
            field_path="additional.technicalSkills",
            change_type="removed",
            value="Redis",
        )
        result, _ = apply_change_adjustments(
            sample_resume, improved, changes, [_adjust(changes, idx, accepted=False)]
        )
        assert "Redis" in result["additional"]["technicalSkills"]
        assert "Kubernetes" in result["additional"]["technicalSkills"]  # addition kept

    def test_reject_modified_bullet_restores_original_bullet_in_place(
        self, sample_resume, improved
    ):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(
            changes,
            field_path="workExperience[0].description",
            change_type="modified",
            value="Led migration from monolith to Kubernetes microservices",
        )
        result, _ = apply_change_adjustments(
            sample_resume, improved, changes, [_adjust(changes, idx, accepted=False)]
        )
        bullets = result["workExperience"][0]["description"]
        assert bullets[1] == sample_resume["workExperience"][0]["description"][1]
        assert "Owned the platform on-call rotation" in bullets  # added bullet kept

    def test_reject_added_bullet_removes_it(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(
            changes,
            field_path="workExperience[0].description",
            change_type="added",
            value="Owned the platform on-call rotation",
        )
        result, _ = apply_change_adjustments(
            sample_resume, improved, changes, [_adjust(changes, idx, accepted=False)]
        )
        assert "Owned the platform on-call rotation" not in (
            result["workExperience"][0]["description"]
        )

    def test_reject_removed_bullet_reinserts_at_original_position(
        self, sample_resume, improved
    ):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(
            changes,
            field_path="workExperience[1].description",
            change_type="removed",
        )
        result, _ = apply_change_adjustments(
            sample_resume, improved, changes, [_adjust(changes, idx, accepted=False)]
        )
        assert (
            result["workExperience"][1]["description"]
            == sample_resume["workExperience"][1]["description"]
        )

    def test_reject_education_description_restores_string(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(changes, field_path="education[0].description", change_type="modified")
        result, _ = apply_change_adjustments(
            sample_resume, improved, changes, [_adjust(changes, idx, accepted=False)]
        )
        assert (
            result["education"][0]["description"]
            == sample_resume["education"][0]["description"]
        )

    def test_reject_added_certification(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(
            changes,
            field_path="additional.certificationsTraining",
            change_type="added",
            value="CKA: Certified Kubernetes Administrator",
        )
        result, _ = apply_change_adjustments(
            sample_resume, improved, changes, [_adjust(changes, idx, accepted=False)]
        )
        assert result["additional"]["certificationsTraining"] == (
            sample_resume["additional"]["certificationsTraining"]
        )


class TestEditing:
    def test_edit_summary(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(changes, field_path="summary", change_type="modified")
        result, _ = apply_change_adjustments(
            sample_resume,
            improved,
            changes,
            [_adjust(changes, idx, edited_value="My own words, thanks.")],
        )
        assert result["summary"] == "My own words, thanks."

    def test_edit_added_skill(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(
            changes,
            field_path="additional.technicalSkills",
            change_type="added",
            value="Kubernetes",
        )
        result, _ = apply_change_adjustments(
            sample_resume,
            improved,
            changes,
            [_adjust(changes, idx, edited_value="Kubernetes (K8s)")],
        )
        skills = result["additional"]["technicalSkills"]
        assert "Kubernetes (K8s)" in skills
        assert "Kubernetes" not in skills

    def test_edit_modified_bullet_keeps_position(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(
            changes,
            field_path="workExperience[0].description",
            change_type="modified",
            value="Led migration from monolith to Kubernetes microservices",
        )
        result, _ = apply_change_adjustments(
            sample_resume,
            improved,
            changes,
            [_adjust(changes, idx, edited_value="Led the monolith-to-K8s migration")],
        )
        assert result["workExperience"][0]["description"][1] == (
            "Led the monolith-to-K8s migration"
        )

    def test_edit_added_bullet(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(
            changes,
            field_path="workExperience[0].description",
            change_type="added",
            value="Owned the platform on-call rotation",
        )
        result, _ = apply_change_adjustments(
            sample_resume,
            improved,
            changes,
            [_adjust(changes, idx, edited_value="Ran the platform on-call rotation")],
        )
        bullets = result["workExperience"][0]["description"]
        assert "Ran the platform on-call rotation" in bullets
        assert "Owned the platform on-call rotation" not in bullets

    def test_edit_education_description(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(changes, field_path="education[0].description", change_type="modified")
        result, _ = apply_change_adjustments(
            sample_resume,
            improved,
            changes,
            [_adjust(changes, idx, edited_value="Graduated with honors")],
        )
        assert result["education"][0]["description"] == "Graduated with honors"

    def test_editing_to_empty_string_drops_a_list_item(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(
            changes,
            field_path="additional.technicalSkills",
            change_type="added",
            value="Kubernetes",
        )
        result, _ = apply_change_adjustments(
            sample_resume, improved, changes, [_adjust(changes, idx, edited_value="")]
        )
        assert "Kubernetes" not in result["additional"]["technicalSkills"]

    def test_rejected_change_ignores_its_edit(self, sample_resume, improved):
        """Reject wins over edit — the original text comes back."""
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(changes, field_path="summary", change_type="modified")
        result, _ = apply_change_adjustments(
            sample_resume,
            improved,
            changes,
            [_adjust(changes, idx, accepted=False, edited_value="ignored")],
        )
        assert result["summary"] == sample_resume["summary"]


class TestEntryLevelChanges:
    @pytest.fixture
    def with_added_entry(self, sample_resume) -> dict:
        data = copy.deepcopy(sample_resume)
        data["workExperience"].append(
            {
                "id": 3,
                "title": "Consultant",
                "company": "Freelance",
                "location": "Remote",
                "years": "2017 - 2018",
                "description": ["Advised startups on API design"],
            }
        )
        return data

    def test_reject_added_entry_removes_it(self, sample_resume, with_added_entry):
        _, changes = calculate_resume_diff(sample_resume, with_added_entry)
        idx = _find(changes, field_path="workExperience[2]", change_type="added")
        result, _ = apply_change_adjustments(
            sample_resume, with_added_entry, changes, [_adjust(changes, idx, accepted=False)]
        )
        assert len(result["workExperience"]) == len(sample_resume["workExperience"])

    def test_reject_removed_entry_restores_it(self, sample_resume):
        trimmed = copy.deepcopy(sample_resume)
        trimmed["workExperience"].pop()
        _, changes = calculate_resume_diff(sample_resume, trimmed)
        idx = _find(changes, field_path="workExperience[1]", change_type="removed")
        result, _ = apply_change_adjustments(
            sample_resume, trimmed, changes, [_adjust(changes, idx, accepted=False)]
        )
        assert result["workExperience"] == sample_resume["workExperience"]

    def test_reject_modified_entry_keeps_accepted_bullet_edits(self, sample_resume):
        """Entry metadata reverts, but the bullets the user kept stay tailored."""
        modified = copy.deepcopy(sample_resume)
        modified["workExperience"][0]["title"] = "Staff Backend Engineer"
        modified["workExperience"][0]["description"][0] = "Built REST APIs on FastAPI at scale"
        _, changes = calculate_resume_diff(sample_resume, modified)
        idx = _find(changes, field_path="workExperience[0]", change_type="modified")
        result, _ = apply_change_adjustments(
            sample_resume, modified, changes, [_adjust(changes, idx, accepted=False)]
        )
        assert result["workExperience"][0]["title"] == "Senior Backend Engineer"
        assert result["workExperience"][0]["description"][0] == (
            "Built REST APIs on FastAPI at scale"
        )

    def test_editing_an_entry_change_warns_and_keeps_the_preview(
        self, sample_resume, with_added_entry
    ):
        _, changes = calculate_resume_diff(sample_resume, with_added_entry)
        idx = _find(changes, field_path="workExperience[2]", change_type="added")
        result, warnings = apply_change_adjustments(
            sample_resume,
            with_added_entry,
            changes,
            [_adjust(changes, idx, edited_value="nonsense")],
        )
        assert len(result["workExperience"]) == 3
        assert warnings and "workExperience[2]" in warnings[0]


class TestValidation:
    def test_out_of_range_index_is_rejected(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        bogus = ChangeAdjustment(
            index=len(changes),
            field_path="summary",
            change_type="modified",
            accepted=False,
        )
        with pytest.raises(ChangeAdjustmentError, match="outside"):
            apply_change_adjustments(sample_resume, improved, changes, [bogus])

    def test_mismatched_echo_is_rejected(self, sample_resume, improved):
        """A stale modal must not be able to redirect a decision at another field."""
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(changes, field_path="summary", change_type="modified")
        tampered = _adjust(changes, idx, accepted=False)
        tampered.field_path = "additional.technicalSkills"
        with pytest.raises(ChangeAdjustmentError, match="no longer matches"):
            apply_change_adjustments(sample_resume, improved, changes, [tampered])

    def test_duplicate_index_is_rejected(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        idx = _find(changes, field_path="summary", change_type="modified")
        with pytest.raises(ChangeAdjustmentError, match="Duplicate"):
            apply_change_adjustments(
                sample_resume,
                improved,
                changes,
                [_adjust(changes, idx, accepted=False), _adjust(changes, idx)],
            )

    def test_personal_info_is_never_touched(self, sample_resume, improved):
        _, changes = calculate_resume_diff(sample_resume, improved)
        adjustments = [_adjust(changes, i, accepted=False) for i in range(len(changes))]
        result, _ = apply_change_adjustments(
            sample_resume, improved, changes, adjustments
        )
        assert result["personalInfo"] == sample_resume["personalInfo"]

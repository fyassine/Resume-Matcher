"""Unit tests for apply_history_adjustments() — re-deciding a past tailoring.

Unlike the preview modal, these changes are *already applied* to a saved
resume, so a decision is a transition between the value the change currently
contributes and the value the new decision asks for. The properties that matter:
un-ticking reverts only that change, re-ticking restores it, toggling is
idempotent, and a change the user has since hand-edited is never clobbered.
"""

import copy

import pytest

from app.schemas.models import ChangeAdjustment, TailorHistoryChange
from app.services.improver import ChangeAdjustmentError, apply_history_adjustments


def _change(**kwargs) -> TailorHistoryChange:
    kwargs.setdefault("confidence", "medium")
    return TailorHistoryChange(**kwargs)


def _adjust(
    changes, index: int, *, accepted: bool = True, edited_value: str | None = None
) -> ChangeAdjustment:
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


@pytest.fixture
def tailored(sample_resume) -> dict:
    """A saved resume as it looks *after* a tailoring session was applied."""
    data = copy.deepcopy(sample_resume)
    data["summary"] = "Platform engineer focused on Kubernetes-native Python services."
    data["additional"]["technicalSkills"] = [
        "Python",
        "FastAPI",
        "Docker",
        "AWS",
        "PostgreSQL",
        "Kubernetes",
    ]  # Redis removed, Kubernetes added
    data["workExperience"][0]["description"] = [
        "Built REST APIs serving 50K requests/day using Python and FastAPI",
        "Led migration from monolith to Kubernetes microservices",
        "Mentored 3 junior developers on backend best practices",
    ]
    return data


@pytest.fixture
def changes(sample_resume) -> list[TailorHistoryChange]:
    """The recorded diff for that session — every change currently accepted."""
    return [
        _change(
            field_path="summary",
            field_type="summary",
            change_type="modified",
            original_value=sample_resume["summary"],
            new_value="Platform engineer focused on Kubernetes-native Python services.",
        ),
        _change(
            field_path="additional.technicalSkills",
            field_type="skill",
            change_type="added",
            new_value="Kubernetes",
            confidence="high",
        ),
        _change(
            field_path="additional.technicalSkills",
            field_type="skill",
            change_type="removed",
            original_value="Redis",
        ),
        _change(
            field_path="workExperience[0].description",
            field_type="description",
            change_type="modified",
            original_value="Led migration from monolith to microservices architecture",
            new_value="Led migration from monolith to Kubernetes microservices",
        ),
    ]


class TestUnticking:
    def test_untick_summary_restores_the_original(self, sample_resume, tailored, changes):
        result, updated, warnings = apply_history_adjustments(
            tailored, changes, [_adjust(changes, 0, accepted=False)]
        )
        assert result["summary"] == sample_resume["summary"]
        assert updated[0]["accepted"] is False
        assert warnings == []
        # Other changes are untouched.
        assert "Kubernetes" in result["additional"]["technicalSkills"]

    def test_untick_added_skill_removes_it(self, tailored, changes):
        result, updated, _ = apply_history_adjustments(
            tailored, changes, [_adjust(changes, 1, accepted=False)]
        )
        assert "Kubernetes" not in result["additional"]["technicalSkills"]
        assert updated[1]["accepted"] is False

    def test_untick_removed_skill_brings_it_back(self, tailored, changes):
        result, _, _ = apply_history_adjustments(
            tailored, changes, [_adjust(changes, 2, accepted=False)]
        )
        assert "Redis" in result["additional"]["technicalSkills"]

    def test_untick_bullet_restores_original_text_in_place(self, tailored, changes):
        result, _, _ = apply_history_adjustments(
            tailored, changes, [_adjust(changes, 3, accepted=False)]
        )
        assert result["workExperience"][0]["description"][1] == (
            "Led migration from monolith to microservices architecture"
        )

    def test_unticking_everything_restores_the_original_resume(
        self, sample_resume, tailored, changes
    ):
        result, updated, warnings = apply_history_adjustments(
            tailored,
            changes,
            [_adjust(changes, i, accepted=False) for i in range(len(changes))],
        )
        assert warnings == []
        assert result["summary"] == sample_resume["summary"]
        assert sorted(result["additional"]["technicalSkills"]) == sorted(
            sample_resume["additional"]["technicalSkills"]
        )
        assert (
            result["workExperience"][0]["description"]
            == sample_resume["workExperience"][0]["description"]
        )
        assert all(c["accepted"] is False for c in updated)


class TestReTicking:
    def test_untick_then_retick_round_trips(self, tailored, changes):
        reverted, after_untick, _ = apply_history_adjustments(
            tailored,
            changes,
            [_adjust(changes, i, accepted=False) for i in range(len(changes))],
        )
        restored_changes = [TailorHistoryChange.model_validate(c) for c in after_untick]
        readjusted, updated, warnings = apply_history_adjustments(
            reverted,
            restored_changes,
            [_adjust(restored_changes, i, accepted=True) for i in range(len(changes))],
        )
        assert warnings == []
        assert readjusted["summary"] == tailored["summary"]
        assert sorted(readjusted["additional"]["technicalSkills"]) == sorted(
            tailored["additional"]["technicalSkills"]
        )
        assert (
            readjusted["workExperience"][0]["description"]
            == tailored["workExperience"][0]["description"]
        )
        assert all(c["accepted"] is True for c in updated)

    def test_re_applying_the_same_decision_is_a_no_op(self, tailored, changes):
        """Everything is already accepted, so accepting again must change nothing."""
        result, updated, warnings = apply_history_adjustments(
            tailored,
            changes,
            [_adjust(changes, i, accepted=True) for i in range(len(changes))],
        )
        assert result == tailored
        assert warnings == []
        assert all(c["accepted"] is True for c in updated)


class TestEditing:
    def test_edit_summary(self, tailored, changes):
        result, updated, _ = apply_history_adjustments(
            tailored, changes, [_adjust(changes, 0, edited_value="My own summary.")]
        )
        assert result["summary"] == "My own summary."
        assert updated[0]["edited_value"] == "My own summary."

    def test_edit_then_edit_again_replaces_the_first_edit(self, tailored, changes):
        once, after, _ = apply_history_adjustments(
            tailored, changes, [_adjust(changes, 1, edited_value="Kubernetes (K8s)")]
        )
        assert "Kubernetes (K8s)" in once["additional"]["technicalSkills"]
        assert "Kubernetes" not in once["additional"]["technicalSkills"]

        stored = [TailorHistoryChange.model_validate(c) for c in after]
        twice, _, warnings = apply_history_adjustments(
            once, stored, [_adjust(stored, 1, edited_value="K8s")]
        )
        assert warnings == []
        skills = twice["additional"]["technicalSkills"]
        assert "K8s" in skills
        assert "Kubernetes (K8s)" not in skills

    def test_untick_after_edit_restores_the_original_not_the_edit(
        self, sample_resume, tailored, changes
    ):
        edited, after, _ = apply_history_adjustments(
            tailored, changes, [_adjust(changes, 0, edited_value="My own summary.")]
        )
        stored = [TailorHistoryChange.model_validate(c) for c in after]
        result, updated, _ = apply_history_adjustments(
            edited, stored, [_adjust(stored, 0, accepted=False)]
        )
        assert result["summary"] == sample_resume["summary"]
        assert updated[0]["edited_value"] is None

    def test_edit_bullet_keeps_its_position(self, tailored, changes):
        result, _, _ = apply_history_adjustments(
            tailored, changes, [_adjust(changes, 3, edited_value="Ran the K8s migration")]
        )
        assert result["workExperience"][0]["description"][1] == "Ran the K8s migration"


class TestHandEditsAreNotClobbered:
    def test_summary_edited_by_hand_is_left_alone(self, tailored, changes):
        hand_edited = copy.deepcopy(tailored)
        hand_edited["summary"] = "Something I wrote myself in the builder."

        result, updated, warnings = apply_history_adjustments(
            hand_edited, changes, [_adjust(changes, 0, accepted=False)]
        )
        assert result["summary"] == "Something I wrote myself in the builder."
        assert warnings and "edited since tailoring" in warnings[0]
        # The decision is not recorded either — the resume never moved.
        assert updated[0]["accepted"] is True

    def test_bullet_edited_by_hand_is_left_alone(self, tailored, changes):
        hand_edited = copy.deepcopy(tailored)
        hand_edited["workExperience"][0]["description"][1] = "My own bullet wording"

        result, _, warnings = apply_history_adjustments(
            hand_edited, changes, [_adjust(changes, 3, accepted=False)]
        )
        assert result["workExperience"][0]["description"][1] == "My own bullet wording"
        assert warnings and "edited since tailoring" in warnings[0]

    def test_skill_deleted_by_hand_reports_and_skips(self, tailored, changes):
        hand_edited = copy.deepcopy(tailored)
        hand_edited["additional"]["technicalSkills"].remove("Kubernetes")

        _, updated, warnings = apply_history_adjustments(
            hand_edited, changes, [_adjust(changes, 1, accepted=False)]
        )
        # Already in the desired state (absent) — treated as satisfied, no noise.
        assert warnings == []
        assert updated[1]["accepted"] is False


class TestEntryLevelChanges:
    def test_whole_entry_changes_cannot_be_re_decided(self, tailored):
        changes = [
            _change(
                field_path="workExperience[1]",
                field_type="experience",
                change_type="modified",
                original_value="Software Engineer | StartupCo",
                new_value="Backend Engineer | StartupCo",
            )
        ]
        result, updated, warnings = apply_history_adjustments(
            tailored, changes, [_adjust(changes, 0, accepted=False)]
        )
        assert result == tailored
        assert warnings and "cannot be changed" in warnings[0]
        assert updated[0]["accepted"] is True


class TestValidation:
    def test_out_of_range_index(self, tailored, changes):
        bogus = ChangeAdjustment(
            index=len(changes), field_path="summary", change_type="modified", accepted=False
        )
        with pytest.raises(ChangeAdjustmentError, match="outside"):
            apply_history_adjustments(tailored, changes, [bogus])

    def test_mismatched_echo(self, tailored, changes):
        tampered = _adjust(changes, 0, accepted=False)
        tampered.new_value = "not what was recorded"
        with pytest.raises(ChangeAdjustmentError, match="no longer matches"):
            apply_history_adjustments(tailored, changes, [tampered])

    def test_duplicate_index(self, tailored, changes):
        with pytest.raises(ChangeAdjustmentError, match="Duplicate"):
            apply_history_adjustments(
                tailored,
                changes,
                [_adjust(changes, 0, accepted=False), _adjust(changes, 0)],
            )

    def test_inputs_are_not_mutated(self, tailored, changes):
        before = copy.deepcopy(tailored)
        apply_history_adjustments(
            tailored,
            changes,
            [_adjust(changes, i, accepted=False) for i in range(len(changes))],
        )
        assert tailored == before
        assert all(c.accepted is True for c in changes)

    def test_personal_info_is_untouched(self, sample_resume, tailored, changes):
        result, _, _ = apply_history_adjustments(
            tailored,
            changes,
            [_adjust(changes, i, accepted=False) for i in range(len(changes))],
        )
        assert result["personalInfo"] == sample_resume["personalInfo"]

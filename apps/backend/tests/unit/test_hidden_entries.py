"""Per-entry visibility (``isHidden``).

Covers the schema round-trip and the ``_preserve_hidden_flags`` safety net,
which stops tailoring from silently unhiding entries the user hid.
"""

from typing import Any

from app.routers.resumes import _preserve_hidden_flags
from app.schemas.models import (
    CustomSectionItem,
    Education,
    Experience,
    Hobby,
    Project,
)


class TestSchemaRoundTrip:
    def test_hideable_models_default_to_visible(self) -> None:
        for model in (Experience, Education, Project, Hobby, CustomSectionItem):
            assert model().isHidden is False, model.__name__

    def test_hidden_flag_survives_validation(self) -> None:
        for model in (Experience, Education, Project, Hobby, CustomSectionItem):
            parsed = model.model_validate({"id": 1, "isHidden": True})
            assert parsed.isHidden is True, model.__name__
            assert parsed.model_dump()["isHidden"] is True, model.__name__


class TestPreserveHiddenFlags:
    def test_restores_flag_the_llm_dropped(self) -> None:
        original: dict[str, Any] = {
            "workExperience": [
                {"id": 1, "title": "Visible"},
                {"id": 2, "title": "Hidden", "isHidden": True},
            ]
        }
        # Full-output tailoring rebuilds entries and loses isHidden.
        improved: dict[str, Any] = {
            "workExperience": [
                {"id": 1, "title": "Visible, tailored"},
                {"id": 2, "title": "Hidden, tailored"},
            ]
        }

        result = _preserve_hidden_flags(original, improved)

        assert result["workExperience"][0]["isHidden"] is False
        assert result["workExperience"][1]["isHidden"] is True
        # Tailored content itself is untouched.
        assert result["workExperience"][1]["title"] == "Hidden, tailored"

    def test_matches_on_id_when_entries_are_reordered(self) -> None:
        original: dict[str, Any] = {
            "personalProjects": [
                {"id": 1, "name": "A"},
                {"id": 2, "name": "B", "isHidden": True},
            ]
        }
        improved: dict[str, Any] = {
            "personalProjects": [
                {"id": 2, "name": "B"},
                {"id": 1, "name": "A"},
            ]
        }

        result = _preserve_hidden_flags(original, improved)

        assert result["personalProjects"][0]["isHidden"] is True
        assert result["personalProjects"][1]["isHidden"] is False

    def test_does_not_hide_entries_the_user_left_visible(self) -> None:
        original: dict[str, Any] = {"education": [{"id": 1, "degree": "BSc"}]}
        improved: dict[str, Any] = {"education": [{"id": 1, "degree": "BSc, tailored"}]}

        result = _preserve_hidden_flags(original, improved)

        assert result["education"][0]["isHidden"] is False

    def test_covers_every_hideable_section(self) -> None:
        keys = (
            "workExperience",
            "research",
            "education",
            "personalProjects",
            "hobbies",
        )
        original: dict[str, Any] = {k: [{"id": 1, "isHidden": True}] for k in keys}
        improved: dict[str, Any] = {k: [{"id": 1}] for k in keys}

        result = _preserve_hidden_flags(original, improved)

        for key in keys:
            assert result[key][0]["isHidden"] is True, key

    def test_restores_flags_inside_custom_sections(self) -> None:
        original: dict[str, Any] = {
            "customSections": {
                "custom_1": {
                    "sectionType": "itemList",
                    "items": [
                        {"id": 1, "title": "Visible"},
                        {"id": 2, "title": "Hidden", "isHidden": True},
                    ],
                }
            }
        }
        improved: dict[str, Any] = {
            "customSections": {
                "custom_1": {
                    "sectionType": "itemList",
                    "items": [{"id": 1, "title": "Visible"}, {"id": 2, "title": "Hidden"}],
                }
            }
        }

        result = _preserve_hidden_flags(original, improved)

        items = result["customSections"]["custom_1"]["items"]
        assert items[0]["isHidden"] is False
        assert items[1]["isHidden"] is True

    def test_does_not_mutate_the_inputs(self) -> None:
        original: dict[str, Any] = {"workExperience": [{"id": 1, "isHidden": True}]}
        improved: dict[str, Any] = {"workExperience": [{"id": 1}]}

        _preserve_hidden_flags(original, improved)

        assert "isHidden" not in improved["workExperience"][0]
        assert original["workExperience"][0]["isHidden"] is True

    def test_passes_through_when_there_is_no_original(self) -> None:
        improved: dict[str, Any] = {"workExperience": [{"id": 1}]}
        assert _preserve_hidden_flags(None, improved) is improved

    def test_tolerates_missing_and_malformed_sections(self) -> None:
        original: dict[str, Any] = {
            "workExperience": [{"id": 1, "isHidden": True}],
            "customSections": {"custom_1": "not-a-dict"},
        }
        improved: dict[str, Any] = {"summary": "only a summary"}

        result = _preserve_hidden_flags(original, improved)

        assert result["summary"] == "only a summary"

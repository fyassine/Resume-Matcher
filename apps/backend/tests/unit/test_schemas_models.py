"""Unit tests for app.schemas.models helpers.

Regression coverage for a bug where the LLM parse prompt's schema example
shows only one item per array (always "id": 1), so a parsed resume with
multiple education/experience entries often comes back with every entry
sharing the same id. Duplicate ids collide as React keys on the frontend,
which causes rich-text editor state (e.g. the education description field)
to bleed between list items instead of staying attached to its own entry.
"""

from app.schemas.models import ResumeData, assign_unique_entry_ids


def test_assign_unique_entry_ids_deduplicates_llm_repeated_ids():
    data = ResumeData.model_validate(
        {
            "education": [
                {"institution": "TU Munich", "degree": "M.Sc.", "id": 1},
                {"institution": "TU Munich", "degree": "B.Sc.", "id": 1},
            ],
            "workExperience": [
                {"company": "Acme", "id": 1},
                {"company": "Globex", "id": 1},
            ],
        }
    )
    # Confirm the bug condition: the LLM output collapsed both entries to id=1.
    assert [e.id for e in data.education] == [1, 1]

    assign_unique_entry_ids(data)

    assert [e.id for e in data.education] == [1, 2]
    assert [e.id for e in data.workExperience] == [1, 2]
    # Order/content must be preserved — only the id changes.
    assert data.education[0].degree == "M.Sc."
    assert data.education[1].degree == "B.Sc."


def test_assign_unique_entry_ids_covers_all_entry_lists():
    data = ResumeData.model_validate(
        {
            "research": [{"company": "Lab A", "id": 5}, {"company": "Lab B", "id": 5}],
            "personalProjects": [{"name": "P1", "id": 9}, {"name": "P2", "id": 9}],
            "hobbies": [{"name": "H1", "id": 3}, {"name": "H2", "id": 3}],
            "customSections": {
                "volunteering": {
                    "sectionType": "itemList",
                    "items": [{"title": "V1", "id": 1}, {"title": "V2", "id": 1}],
                }
            },
        }
    )

    assign_unique_entry_ids(data)

    assert [e.id for e in data.research] == [1, 2]
    assert [p.id for p in data.personalProjects] == [1, 2]
    assert [h.id for h in data.hobbies] == [1, 2]
    assert [i.id for i in data.customSections["volunteering"].items] == [1, 2]


def test_assign_unique_entry_ids_is_noop_on_empty_lists():
    data = ResumeData.model_validate({})
    assign_unique_entry_ids(data)  # must not raise
    assert data.education == []

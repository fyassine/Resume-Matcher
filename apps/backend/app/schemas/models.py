"""Pydantic models matching frontend expectations."""

import copy
import re
from enum import Enum
from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

_TEXT_VALUE_KEYS = (
    "text",
    "summary",
    "description",
    "value",
    "content",
    "title",
    "subtitle",
    "name",
    "label",
)
_BULLET_PREFIX_RE = re.compile(r"^\s*(?:[-*•]+|\d+[.)])\s*")


def _extract_text_fragments(
    value: Any, depth: int = 0, max_depth: int = 10
) -> list[str]:
    """Extract text-like content from nested list/dict values."""
    if depth >= max_depth or value is None:
        return []

    if isinstance(value, str):
        stripped = value.strip()
        return [stripped] if stripped else []

    if isinstance(value, (int, float)):
        return [str(value)]

    if isinstance(value, list):
        fragments: list[str] = []
        for item in value:
            fragments.extend(_extract_text_fragments(item, depth + 1, max_depth))
        return fragments

    if isinstance(value, dict):
        fragments: list[str] = []

        for key in _TEXT_VALUE_KEYS:
            if key in value:
                fragments.extend(
                    _extract_text_fragments(value.get(key), depth + 1, max_depth)
                )

        if fragments:
            return fragments

        for nested in value.values():
            fragments.extend(_extract_text_fragments(nested, depth + 1, max_depth))
        return fragments

    return []


def _coerce_text(value: Any, joiner: str = " ") -> str:
    """Coerce nested values into a single text string."""
    return joiner.join(_extract_text_fragments(value)).strip()


def _coerce_optional_text(value: Any) -> str | None:
    """Coerce nested values into optional text."""
    if value is None:
        return None
    text = _coerce_text(value)
    return text or None


def _split_description_lines(value: str) -> list[str]:
    """Split a description block into clean bullet lines."""
    items: list[str] = []
    for raw_line in re.split(r"\r?\n+", value):
        line = _BULLET_PREFIX_RE.sub("", raw_line.strip())
        if line:
            items.append(line)
    return items


def _coerce_string_list(value: Any) -> list[str]:
    """Coerce nested/string values into a list of strings."""
    if value is None:
        return []

    if isinstance(value, str):
        return _split_description_lines(value)

    if isinstance(value, list):
        items: list[str] = []
        for entry in value:
            if isinstance(entry, str):
                items.extend(_split_description_lines(entry))
                continue

            coerced = _coerce_text(entry)
            if coerced:
                items.append(coerced)
        return items

    coerced = _coerce_text(value)
    return [coerced] if coerced else []


# Section Type Enum for dynamic sections
class SectionType(str, Enum):
    """Types of resume sections."""

    PERSONAL_INFO = "personalInfo"  # Special: always first, not reorderable
    TEXT = "text"  # Single text block (like summary)
    ITEM_LIST = "itemList"  # Array of items with fields (like experience)
    STRING_LIST = "stringList"  # Array of strings (like skills)


# Resume Data Models (matching frontend types in resume-component.tsx)
class PersonalInfo(BaseModel):
    """Personal information section."""

    name: str = ""
    title: str | None = None
    email: str = ""
    phone: str = ""
    location: str = ""
    website: str | None = None
    linkedin: str | None = None
    github: str | None = None
    targetJobTitle: str | None = None
    targetCompany: str | None = None
    motivation: str | None = None
    applicationFormLink: str | None = None


class Experience(BaseModel):
    """Work experience entry."""

    id: int = 0
    isHidden: bool = False  # Entry kept in the builder but omitted from the rendered resume
    title: str = ""
    company: str = ""
    location: str | None = None
    years: str = ""
    github: str | None = None
    website: str | None = None
    description: list[str] = Field(default_factory=list)

    @field_validator("description", mode="before")
    @classmethod
    def _normalize_description(cls, value: Any) -> list[str]:
        return _coerce_string_list(value)


class Education(BaseModel):
    """Education entry."""

    id: int = 0
    isHidden: bool = False  # Entry kept in the builder but omitted from the rendered resume
    institution: str = ""
    degree: str = ""
    years: str = ""
    description: str | None = None

    @field_validator("description", mode="before")
    @classmethod
    def _normalize_description(cls, value: Any) -> str | None:
        return _coerce_optional_text(value)


class Project(BaseModel):
    """Personal project entry."""

    id: int = 0
    isHidden: bool = False  # Entry kept in the builder but omitted from the rendered resume
    name: str = ""
    role: str = ""
    years: str = ""
    github: str | None = None
    website: str | None = None
    description: list[str] = Field(default_factory=list)

    @field_validator("description", mode="before")
    @classmethod
    def _normalize_description(cls, value: Any) -> list[str]:
        return _coerce_string_list(value)


class Hobby(BaseModel):
    """Hobby entry."""

    id: int = 0
    isHidden: bool = False  # Entry kept in the builder but omitted from the rendered resume
    name: str = ""
    where: str | None = None
    years: str = ""
    description: list[str] = Field(default_factory=list)

    @field_validator("description", mode="before")
    @classmethod
    def _normalize_description(cls, value: Any) -> list[str]:
        return _coerce_string_list(value)


class SkillCategory(BaseModel):
    """A named group of skills (e.g. 'Machine Learning')."""

    name: str = ""
    skills: list[str] = Field(default_factory=list)

    @field_validator("skills", mode="before")
    @classmethod
    def _normalize_skills(cls, value: Any) -> list[str]:
        return _coerce_string_list(value)


class AdditionalInfo(BaseModel):
    """Additional information section."""

    technicalSkills: list[str] = Field(default_factory=list)
    skillCategories: list[SkillCategory] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    certificationsTraining: list[str] = Field(default_factory=list)
    awards: list[str] = Field(default_factory=list)

    @field_validator(
        "technicalSkills",
        "languages",
        "certificationsTraining",
        "awards",
        mode="before",
    )
    @classmethod
    def _normalize_string_fields(cls, value: Any) -> list[str]:
        return _coerce_string_list(value)


# Section Metadata Models for dynamic section management
class SectionMeta(BaseModel):
    """Metadata for a resume section."""

    id: str  # Unique identifier (e.g., "summary", "custom_1")
    key: str  # Data key (matches ResumeData field or customSections key)
    displayName: str  # User-visible name
    sectionType: SectionType  # Type of section
    isDefault: bool = True  # True for built-in sections
    isVisible: bool = True  # Whether to show in resume
    order: int = 0  # Display order (0 = first after personalInfo)
    column: Literal["main", "sidebar"] | None = None  # Two-column templates; None = template default


class CustomSectionItem(BaseModel):
    """Generic item for custom item-based sections."""

    id: int = 0
    isHidden: bool = False  # Entry kept in the builder but omitted from the rendered resume
    title: str = ""  # Primary title
    subtitle: str | None = None  # Secondary info (company, institution, etc.)
    location: str | None = None
    years: str = ""
    description: list[str] = Field(default_factory=list)

    @field_validator("description", mode="before")
    @classmethod
    def _normalize_description(cls, value: Any) -> list[str]:
        return _coerce_string_list(value)


class CustomSection(BaseModel):
    """Custom section data container."""

    sectionType: SectionType
    items: list[CustomSectionItem] | None = None  # For ITEM_LIST
    strings: list[str] | None = None  # For STRING_LIST
    text: str | None = None  # For TEXT

    @field_validator("items", mode="before")
    @classmethod
    def _normalize_items(cls, value: Any) -> Any:
        if value is None:
            return None
        if not isinstance(value, list):
            return value
        result = []
        for i, item in enumerate(value):
            if isinstance(item, str):
                result.append({"id": i + 1, "title": item})
            else:
                result.append(item)
        return result

    @field_validator("strings", mode="before")
    @classmethod
    def _normalize_strings(cls, value: Any) -> list[str] | None:
        if value is None:
            return None
        return _coerce_string_list(value)

    @field_validator("text", mode="before")
    @classmethod
    def _normalize_text(cls, value: Any) -> str | None:
        return _coerce_optional_text(value)


# Default section metadata for backward compatibility
DEFAULT_SECTION_META: list[dict[str, Any]] = [
    {
        "id": "personalInfo",
        "key": "personalInfo",
        "displayName": "Personal Info",
        "sectionType": SectionType.PERSONAL_INFO,
        "isDefault": True,
        "isVisible": True,
        "order": 0,
    },
    {
        "id": "summary",
        "key": "summary",
        "displayName": "Summary",
        "sectionType": SectionType.TEXT,
        "isDefault": True,
        "isVisible": True,
        "order": 1,
    },
    {
        "id": "workExperience",
        "key": "workExperience",
        "displayName": "Experience",
        "sectionType": SectionType.ITEM_LIST,
        "isDefault": True,
        "isVisible": True,
        "order": 2,
    },
    {
        "id": "research",
        "key": "research",
        "displayName": "Research",
        "sectionType": SectionType.ITEM_LIST,
        "isDefault": True,
        "isVisible": True,
        "order": 3,
    },
    {
        "id": "education",
        "key": "education",
        "displayName": "Education",
        "sectionType": SectionType.ITEM_LIST,
        "isDefault": True,
        "isVisible": True,
        "order": 4,
    },
    {
        "id": "personalProjects",
        "key": "personalProjects",
        "displayName": "Projects",
        "sectionType": SectionType.ITEM_LIST,
        "isDefault": True,
        "isVisible": True,
        "order": 5,
    },
    {
        "id": "additional",
        "key": "additional",
        "displayName": "Skills & Awards",
        "sectionType": SectionType.STRING_LIST,
        "isDefault": True,
        "isVisible": True,
        "order": 6,
    },
]


def normalize_resume_data(data: dict[str, Any]) -> dict[str, Any]:
    """Ensure resume data has section metadata (migration helper).

    This function is used for lazy migration of existing resumes
    that don't have sectionMeta or customSections fields.
    """
    if not data.get("sectionMeta"):
        # Use deepcopy to avoid shared mutable reference bug
        # Without this, all resumes would share the same list reference
        data["sectionMeta"] = copy.deepcopy(DEFAULT_SECTION_META)
    if "customSections" not in data:
        data["customSections"] = {}
    return data


class ResumeData(BaseModel):
    """Complete structured resume data."""

    # Existing fields (kept for backward compatibility)
    personalInfo: PersonalInfo = Field(default_factory=PersonalInfo)
    summary: str = ""
    workExperience: list[Experience] = Field(default_factory=list)
    research: list[Experience] = Field(default_factory=list)
    education: list[Education] = Field(default_factory=list)
    personalProjects: list[Project] = Field(default_factory=list)
    hobbies: list[Hobby] = Field(default_factory=list)
    additional: AdditionalInfo = Field(default_factory=AdditionalInfo)

    # NEW: Section metadata and custom sections
    sectionMeta: list[SectionMeta] = Field(default_factory=list)
    customSections: dict[str, CustomSection] = Field(default_factory=dict)

    @field_validator("summary", mode="before")
    @classmethod
    def _normalize_summary(cls, value: Any) -> str:
        return _coerce_text(value)


def assign_unique_entry_ids(data: ResumeData) -> None:
    """Give every list entry a unique 1-based id (in place), per list.

    LLM-produced JSON frequently repeats the schema example's id (e.g. every
    entry comes back as id=1) since the parse/improve prompts only show one
    example item per array. Duplicate ids collide as React keys on the
    frontend, which causes rich-text editor state to bleed between list
    items (e.g. two education entries swapping/mixing description text).
    Call this after validating any freshly LLM-generated ResumeData.
    """
    for items in (
        data.workExperience,
        data.research,
        data.education,
        data.personalProjects,
        data.hobbies,
    ):
        for index, item in enumerate(items, start=1):
            item.id = index

    for section in data.customSections.values():
        if section.items:
            for index, item in enumerate(section.items, start=1):
                item.id = index


# API Response Models
class ResumeUploadResponse(BaseModel):
    """Response for resume upload."""

    message: str
    request_id: str
    resume_id: str
    processing_status: Literal["pending", "processing", "ready", "failed"] = "pending"
    is_master: bool = False


class RawResume(BaseModel):
    """Raw resume data from database."""

    id: int | None = None
    content: str
    content_type: str = "md"
    created_at: str
    processing_status: str = "pending"  # pending, processing, ready, failed


class TemplateMarginSettings(BaseModel):
    """Page margins in millimeters."""

    top: int
    bottom: int
    left: int
    right: int


class TemplateSpacingSettings(BaseModel):
    """Spacing levels (1-5) for a column's layout."""

    section: int = Field(ge=1, le=5)
    item: int = Field(ge=1, le=5)
    lineHeight: int = Field(ge=1, le=5)


class TemplateFontSizeSettings(BaseModel):
    """Font sizing for the main column."""

    base: int = Field(ge=1, le=9)
    headerScale: int = Field(ge=1, le=5)
    headerFont: Literal["serif", "sans-serif", "mono"]
    bodyFont: Literal["serif", "sans-serif", "mono"]


class TemplateColumnFontSize(BaseModel):
    """Font sizing for a sidebar column override (no font-family, inherits global)."""

    base: int = Field(ge=1, le=9)
    headerScale: int = Field(ge=1, le=5)


class TemplateColumnFormatting(BaseModel):
    """Per-column spacing/font-size override (Compact Sidebar, Modern Sidebar)."""

    spacing: TemplateSpacingSettings
    fontSize: TemplateColumnFontSize


class TemplateSettings(BaseModel):
    """Resume template selection and formatting controls.

    Mirrors apps/frontend/lib/types/template-settings.ts — keep both in sync
    when adding fields.
    """

    template: Literal[
        "swiss-single",
        "swiss-two-column",
        "modern",
        "modern-two-column",
        "compact-sidebar",
        "modern-sidebar",
        "modern-sidebar-ats",
    ]
    pageSize: Literal["A4", "LETTER"]
    margins: TemplateMarginSettings
    spacing: TemplateSpacingSettings
    fontSize: TemplateFontSizeSettings
    compactMode: bool = False
    showContactIcons: bool = False
    showPhoto: bool = True
    accentColor: Literal["blue", "green", "orange", "red"] = "blue"
    compactProjectLinks: bool = False
    sidebar: TemplateColumnFormatting


class ResumeFetchData(BaseModel):
    """Data payload for resume fetch response."""

    resume_id: str
    raw_resume: RawResume
    processed_resume: ResumeData | None = None
    cover_letter: str | None = None
    outreach_message: str | None = None
    parent_id: str | None = None  # For determining if resume is tailored
    title: str | None = None
    template_settings: TemplateSettings | None = None
    tailor_history: list["TailorHistoryEntry"] = Field(default_factory=list)


class ResumeFetchResponse(BaseModel):
    """Response for resume fetch."""

    request_id: str
    data: ResumeFetchData


class ResumeSummary(BaseModel):
    """Summary details for listing resumes."""

    resume_id: str
    filename: str | None = None
    is_master: bool = False
    parent_id: str | None = None
    processing_status: str = "pending"
    created_at: str
    updated_at: str
    title: str | None = None
    targetJobTitle: str | None = None
    targetCompany: str | None = None
    application_status: Literal["not_applied", "in_progress", "applied", "rejected", "accepted"] = "not_applied"
    applied_at: str | None = None


class ResumeListResponse(BaseModel):
    """Response for resume list."""

    request_id: str
    data: list[ResumeSummary]


# Job Description Models
class JobUploadRequest(BaseModel):
    """Request to upload job descriptions."""

    job_descriptions: list[str]
    resume_id: str | None = None


class JobUploadResponse(BaseModel):
    """Response for job upload."""

    message: str
    job_id: list[str]
    request: dict[str, Any]


# Improvement Models
class ImproveResumeRequest(BaseModel):
    """Request to improve/tailor a resume."""

    resume_id: str
    job_id: str
    prompt_id: str | None = None


class ImprovementSuggestion(BaseModel):
    """Single improvement suggestion."""

    suggestion: str
    lineNumber: int | None = None


class ResumeFieldDiff(BaseModel):
    """Single field change record."""

    field_path: str  # Example: "workExperience[0].description[2]"
    field_type: Literal[
        "skill",
        "description",
        "summary",
        "certification",
        "experience",
        "research",
        "education",
        "project",
        "language",
        "award",
    ]
    change_type: Literal["added", "removed", "modified"]
    original_value: str | None = None
    new_value: str | None = None
    confidence: Literal["low", "medium", "high"] = "medium"


class ResumeDiffSummary(BaseModel):
    """Change summary stats."""

    total_changes: int
    skills_added: int
    skills_removed: int
    descriptions_modified: int
    certifications_added: int
    high_risk_changes: int  # High-risk additions


class ChangeAdjustment(BaseModel):
    """A user's decision about one previewed change.

    Sent by the diff-preview modal at confirm time so the user can reject
    individual changes or rewrite the text a change produced. Only changes the
    user actually altered need an entry; anything omitted is accepted verbatim.

    ``index`` points into the ``detailed_changes`` list the preview returned.
    The echoed ``field_path``/``change_type``/``original_value``/``new_value``
    let the server verify the client is describing the same change it
    recomputed, so a stale modal can't silently rewrite the wrong field.
    """

    index: int = Field(ge=0, description="Position in the preview's detailed_changes")
    field_path: str
    change_type: Literal["added", "removed", "modified"]
    original_value: str | None = None
    new_value: str | None = None
    accepted: bool = True
    edited_value: str | None = Field(
        default=None,
        description="Replacement text for an accepted change; ignored when rejected.",
    )


class TailorHistoryChange(BaseModel):
    """A recorded change plus the decision currently in force for it.

    The builder's Tailor tab lets a change be un-applied or reworded long after
    the tailoring ran, so each recorded change carries its live decision state
    rather than being a write-once log line. A freshly confirmed tailoring
    records every change as ``accepted`` with no edit.
    """

    field_path: str
    field_type: Literal[
        "skill",
        "description",
        "summary",
        "certification",
        "experience",
        "research",
        "education",
        "project",
        "language",
        "award",
    ]
    change_type: Literal["added", "removed", "modified"]
    original_value: str | None = None
    new_value: str | None = None
    confidence: Literal["low", "medium", "high"] = "medium"
    accepted: bool = True
    edited_value: str | None = None


class TailorHistoryEntry(BaseModel):
    """One persisted tailoring session's diff, shown in the builder Tailor tab."""

    diff_summary: ResumeDiffSummary
    detailed_changes: list[TailorHistoryChange] = Field(default_factory=list)
    tailored_at: str


class TailorHistoryImportRequest(BaseModel):
    """Adopt a browser-local tailoring log into the resume record.

    Sessions tailored before the history moved server-side only exist in the
    builder's ``localStorage``. Importing them once gives those sessions the same
    editable controls as new ones.
    """

    entries: list[TailorHistoryEntry] = Field(default_factory=list)


class TailorHistoryImportResponse(BaseModel):
    """Result of importing a browser-local tailoring log."""

    request_id: str
    imported: bool = Field(
        description="False when the resume already had server-side history."
    )
    tailor_history: list[TailorHistoryEntry] = Field(default_factory=list)


class TailorHistoryAdjustRequest(BaseModel):
    """Revisit a past tailoring session's changes from the builder.

    ``resume_data`` is the builder's current (possibly unsaved) resume, so
    applying a decision never clobbers edits made since the page loaded.
    """

    entry_index: int = Field(ge=0, description="Which history entry to adjust")
    resume_data: ResumeData
    adjustments: list[ChangeAdjustment] = Field(default_factory=list)


class TailorHistoryAdjustResponse(BaseModel):
    """Result of re-deciding part of a past tailoring session."""

    request_id: str
    processed_resume: ResumeData
    tailor_history: list[TailorHistoryEntry] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


# ResumeFetchData references TailorHistoryEntry as a forward ref because the
# diff models it depends on are declared further down this module.
ResumeFetchData.model_rebuild()


class RefinementStats(BaseModel):
    """Statistics from the multi-pass refinement process."""

    passes_completed: int = Field(default=0, ge=0, description="Number of passes run")
    keywords_injected: int = Field(
        default=0, ge=0, description="Number of keywords injected"
    )
    ai_phrases_removed: list[str] = Field(
        default_factory=list, description="List of AI phrases that were removed"
    )
    alignment_violations_fixed: int = Field(
        default=0, ge=0, description="Number of alignment violations corrected"
    )
    initial_match_percentage: float = Field(
        default=0.0,
        ge=0.0,
        le=100.0,
        description="Keyword match before refinement",
    )
    final_match_percentage: float = Field(
        default=0.0, ge=0.0, le=100.0, description="Keyword match after refinement"
    )


class ImproveResumeData(BaseModel):
    """Data payload for improve response."""

    request_id: str
    resume_id: str | None = Field(
        default=None,
        description="Null for preview responses; populated when the tailored resume is persisted.",
    )
    job_id: str
    resume_preview: ResumeData
    improvements: list[ImprovementSuggestion]
    markdownOriginal: str | None = None
    markdownImproved: str | None = None
    cover_letter: str | None = None
    outreach_message: str | None = None

    # Diff metadata
    diff_summary: ResumeDiffSummary | None = None
    detailed_changes: list[ResumeFieldDiff] | None = None

    # Refinement metadata (multi-pass refinement stats)
    refinement_stats: "RefinementStats | None" = None

    # Warning and status fields for transparency
    warnings: list[str] = Field(default_factory=list)
    refinement_attempted: bool = False
    refinement_successful: bool = False


class ImproveResumeResponse(BaseModel):
    """Response for resume improvement."""

    request_id: str
    data: ImproveResumeData


class ImproveResumeConfirmRequest(BaseModel):
    """Request to confirm and save a tailored resume."""

    resume_id: str
    job_id: str
    improved_data: ResumeData
    improvements: list[ImprovementSuggestion]
    change_adjustments: list[ChangeAdjustment] = Field(
        default_factory=list,
        description=(
            "Per-change accept/reject/edit decisions applied on top of "
            "improved_data. Empty means 'apply the preview as-is'."
        ),
    )


# Config Models
ReasoningEffortLiteral = Literal["minimal", "low", "medium", "high"]


class LLMConfigRequest(BaseModel):
    """Request to update LLM configuration."""

    provider: str | None = None
    model: str | None = None
    api_key: str | None = None
    api_base: str | None = None
    # Optional reasoning-effort override.
    #   - A valid value ("minimal"/"low"/"medium"/"high") updates the setting.
    #   - Empty string clears the field — the server persists "" rather than
    #     removing the key, so the gpt-5 auto-migration does not re-fire.
    #   - None means "don't change this field".
    # Strictly typed so invalid values are rejected at the boundary (422)
    # rather than corrupting config.json and crashing later reads.
    reasoning_effort: Literal["minimal", "low", "medium", "high", ""] | None = None


class LLMConfigResponse(BaseModel):
    """Response for LLM configuration."""

    provider: str
    model: str
    api_key: str  # Masked
    api_base: str | None = None
    reasoning_effort: ReasoningEffortLiteral | None = None


class FeatureConfigRequest(BaseModel):
    """Request to update feature settings."""

    enable_cover_letter: bool | None = None
    enable_outreach_message: bool | None = None


class FeatureConfigResponse(BaseModel):
    """Response for feature settings."""

    enable_cover_letter: bool = False
    enable_outreach_message: bool = False


class LanguageConfigRequest(BaseModel):
    """Request to update language settings."""

    ui_language: str | None = None  # en, es, zh, ja - for interface
    content_language: str | None = None  # en, es, zh, ja - for generated content


class LanguageConfigResponse(BaseModel):
    """Response for language settings."""

    ui_language: str = "en"  # Interface language
    content_language: str = "en"  # Generated content language
    supported_languages: list[str] = ["en", "es", "zh", "ja"]


class PromptOption(BaseModel):
    """Prompt option for resume tailoring."""

    id: str
    label: str
    description: str


class PromptConfigRequest(BaseModel):
    """Request to update prompt settings."""

    default_prompt_id: str | None = None


class PromptConfigResponse(BaseModel):
    """Response for prompt settings."""

    default_prompt_id: str
    prompt_options: list[PromptOption]


class FeaturePromptsRequest(BaseModel):
    """Request to update custom feature prompts.

    ``None`` means "don't change this field". An empty string clears the
    override — the server persists ``""`` so runtime resolution falls back
    to the built-in default without the key disappearing from config.json.
    """

    cover_letter_prompt: str | None = None
    outreach_message_prompt: str | None = None


class FeaturePromptsResponse(BaseModel):
    """Response for custom feature prompts.

    The ``*_default`` fields expose the built-in prompt strings so the UI
    can render them as placeholder text without duplicating the content
    across locales.
    """

    cover_letter_prompt: str
    outreach_message_prompt: str
    cover_letter_default: str
    outreach_message_default: str


# API Key Management Models
class ApiKeyProviderStatus(BaseModel):
    """Status of a single API key provider."""

    provider: str  # openai, anthropic, google, etc.
    configured: bool
    masked_key: str | None = None  # Shows last 4 chars if configured


class ApiKeyStatusResponse(BaseModel):
    """Response for API key status check."""

    providers: list[ApiKeyProviderStatus]


class ApiKeysUpdateRequest(BaseModel):
    """Request to update API keys."""

    openai: str | None = None
    anthropic: str | None = None
    google: str | None = None
    openrouter: str | None = None
    deepseek: str | None = None
    groq: str | None = None
    # Local/self-hosted providers that may sit behind an auth proxy.
    openai_compatible: str | None = None
    ollama: str | None = None


class ApiKeysUpdateResponse(BaseModel):
    """Response after updating API keys."""

    message: str
    updated_providers: list[str]


# Update Cover Letter/Outreach Models
class UpdateCoverLetterRequest(BaseModel):
    """Request to update cover letter content."""

    content: str


class UpdateOutreachMessageRequest(BaseModel):
    """Request to update outreach message content."""

    content: str


class UpdateTitleRequest(BaseModel):
    """Request to update resume title."""

    title: str


class UpdateApplicationStatusRequest(BaseModel):
    """Request to update the application status for a resume."""

    status: Literal["not_applied", "in_progress", "applied", "rejected", "accepted"]


class UpdateTemplateSettingsRequest(BaseModel):
    """Request to update the template/formatting settings for a resume."""

    settings: TemplateSettings


class ResetDatabaseRequest(BaseModel):
    """Request to reset database with confirmation."""

    confirm: str | None = None


class GenerateContentResponse(BaseModel):
    """Response for on-demand content generation."""

    content: str
    message: str


# Health/Status Models
class HealthResponse(BaseModel):
    """Health check response."""

    status: str


class StatusResponse(BaseModel):
    """Application status response."""

    status: str
    llm_configured: bool
    llm_healthy: bool
    has_master_resume: bool
    database_stats: dict[str, Any]


# Diff-Based Improvement Models


class ResumeChange(BaseModel):
    """A single targeted change the LLM wants to make to the resume."""

    path: str = Field(
        description="Dot+bracket path, e.g. 'workExperience[0].description[1]'"
    )
    action: Literal["replace", "append", "reorder", "add_skill"]
    original: str | list[str] | None = Field(
        default=None,
        description="Current text at path — for verification. May be a list (the "
        "current items) for the reorder action; only used for text verification of "
        "replace/append, ignored otherwise.",
    )
    value: str | list[str] = Field(description="New content")
    reason: str = Field(description="Why this change helps match the JD")

    @model_validator(mode="after")
    def _list_original_only_for_reorder(self) -> "ResumeChange":
        """A list ``original`` is only meaningful for ``reorder`` (the LLM sends
        the current items). For the text actions it must stay a string/None — a
        list there would silently bypass the replace verification gate and crash
        the invented-metrics check, so reject it at parse time."""
        if isinstance(self.original, list) and self.action != "reorder":
            raise ValueError("'original' may be a list only for the reorder action")
        return self


class ImproveDiffResult(BaseModel):
    """LLM output: a list of targeted resume changes."""

    changes: list[ResumeChange] = Field(default_factory=list)
    strategy_notes: str = Field(default="")

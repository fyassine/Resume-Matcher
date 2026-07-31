"""Multi-pass resume refinement service.

This module provides functionality to refine an initially tailored resume through
multiple passes:
1. Keyword injection - add missing JD keywords where supported by master resume
2. AI phrase removal - replace AI-generated buzzwords with simpler alternatives
3. Master alignment validation - ensure no fabricated content was added
"""

import copy
import json
import logging
import re
from functools import lru_cache
from typing import Any

from app.llm import complete_json
from app.services.improver import extract_skill_source_terms
from app.prompts.refinement import (
    AI_PHRASE_BLACKLIST,
    AI_PHRASE_REPLACEMENTS,
    KEYWORD_INJECTION_PROMPT,
)
from app.schemas.refinement import (
    AlignmentReport,
    AlignmentViolation,
    KeywordGapAnalysis,
    RefinementConfig,
    RefinementResult,
)

logger = logging.getLogger(__name__)

# LLM-012: Job description truncation limits
MAX_JD_LENGTH = 2000
MIN_TRUNCATION_WARNING_LENGTH = 1500

# Top-level resume subtrees the refinement passes must never mutate. These
# mirror the blocked path prefixes in improver._BLOCKED_PATH_PREFIXES — the
# diff applier already refuses to touch them, and the refiner must too. The
# confirm endpoint compares personalInfo byte-for-byte against the original,
# so any silent rewrite here (e.g. AI phrase scrubbing inside personalInfo.title)
# causes the confirm step to fail with a generic 400.
_IMMUTABLE_TOP_LEVEL_KEYS: frozenset[str] = frozenset(
    {"personalInfo", "customSections", "sectionMeta"}
)


# Acronyms that must match exactly (no stemming). Stored lowercased; matched
# case-insensitively with word boundaries.
_ACRONYM_WHITELIST: frozenset[str] = frozenset(
    {"mri", "ct", "phd", "msc", "bsc", "ros", "rag", "nlp", "gnn", "gpu", "cnn", "lstm"}
)


def _porter_stem(word: str) -> str:
    """Minimal Porter stemmer (steps 1a, 1b, 2-suffix subset, silent-e).

    Trades full Porter fidelity for ~80 LOC of dependency-free code. Covers
    the plural/singular and -ing/-ed forms that dominate JD/resume mismatches
    ("imaging" ↔ "image", "algorithms" ↔ "algorithm").

    Kept in lockstep with `stemToken` in
    `apps/frontend/lib/utils/keyword-matcher.ts`.
    """
    w = word.lower()
    if len(w) < 3:
        return w

    # Step 1a: plurals
    if w.endswith("sses"):
        w = w[:-2]
    elif w.endswith("ies"):
        w = w[:-2]
    elif w.endswith("ss"):
        pass
    elif w.endswith("s"):
        w = w[:-1]

    # Step 1b: -ed / -ing (only if the stem contains a vowel)
    def _has_vowel(s: str) -> bool:
        return any(c in "aeiou" for c in s)

    changed = False
    if w.endswith("eed"):
        if _has_vowel(w[:-3]):
            w = w[:-1]
    elif w.endswith("ed") and _has_vowel(w[:-2]):
        w = w[:-2]
        changed = True
    elif w.endswith("ing") and _has_vowel(w[:-3]):
        w = w[:-3]
        changed = True

    if changed:
        if w.endswith(("at", "bl", "iz")):
            w = w + "e"
        elif (
            len(w) >= 2
            and w[-1] == w[-2]
            and w[-1] not in "lsz"
        ):
            w = w[:-1]
        elif (
            len(w) == 3
            and w[-1] not in "aeiou"
            and w[-2] in "aeiou"
            and w[-3] not in "aeiou"
        ):
            w = w + "e"

    # Step 2-ish: drop common derivational suffixes
    for suffix in ("ization", "ational", "tional", "ation", "ment", "ness", "ity", "ly"):
        if w.endswith(suffix) and len(w) - len(suffix) >= 3:
            w = w[: -len(suffix)]
            break

    # Drop a trailing silent "e" so "image"/"imaging"/"imaged" collapse to the
    # same stem. Skips ≤3-char words and -e after a vowel ("the", "see").
    if len(w) >= 4 and w.endswith("e") and w[-2] not in "aeiou":
        w = w[:-1]

    # Final: "y" → "i" so "frequency"/"frequencies" align
    if len(w) >= 3 and w.endswith("y") and w[-2] not in "aeiou":
        w = w[:-1] + "i"

    return w


_TOKEN_RE = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")


def _tokenize(text: str) -> list[str]:
    """Lowercase tokenizer: alphanumeric runs and hyphenated compounds."""
    return _TOKEN_RE.findall(text.lower())


def _stem_tokens(text: str) -> list[str]:
    """Tokenize + stem. Acronyms in the whitelist keep their literal form."""
    return [
        tok if tok in _ACRONYM_WHITELIST else _porter_stem(tok)
        for tok in _tokenize(text)
    ]


def _phrase_stems(phrase: str) -> list[str]:
    """Stemmed tokens of a JD keyword (may be 1+ tokens)."""
    return _stem_tokens(phrase)


def _contains_phrase(needle_stems: list[str], haystack_stems: list[str]) -> bool:
    """Sliding-window contiguous match of `needle_stems` in `haystack_stems`."""
    if not needle_stems:
        return False
    n = len(needle_stems)
    if n > len(haystack_stems):
        return False
    if n == 1:
        return needle_stems[0] in haystack_stems
    for i in range(len(haystack_stems) - n + 1):
        if haystack_stems[i : i + n] == needle_stems:
            return True
    return False


def _keyword_in_text(keyword: str, text: str) -> bool:
    """Check if a JD keyword is present in resume text.

    JDM-001:
    - Acronyms in the whitelist match case-insensitively with word boundaries
      (no stemming): avoids 'ct' matching inside 'connect'.
    - Multi-word phrases match as a contiguous sequence of stemmed tokens
      ('medical imaging' ↔ 'medical imaging analysis').
    - Single-token keywords match on the stemmed form, so 'algorithms' ↔
      'algorithm', 'frameworks' ↔ 'framework', 'imaging' ↔ 'image'.
    """
    kw = keyword.strip().lower()
    if not kw:
        return False

    if kw in _ACRONYM_WHITELIST:
        escaped = re.escape(kw)
        pattern = rf"(?<!\w){escaped}(?!\w)"
        return bool(re.search(pattern, text.lower()))

    return _contains_phrase(_phrase_stems(kw), _stem_tokens(text))


def _normalize_skill_key(skill: str) -> str:
    """Normalize a skill for case-insensitive comparisons."""
    return re.sub(r"\s+", " ", skill.strip()).casefold()


def _extract_jd_skill_keys(
    job_keywords: dict[str, Any],
    job_description: str,
) -> set[str]:
    """Extract normalized required/preferred skills present in the raw JD.

    Mirrors ``improver._extract_jd_skill_index``: a skill counts as grounded
    when either the normalized term or the posting's own wording of it appears
    in the JD. Without the alias fallback, a skill translated into the resume's
    language during extraction would be judged fabricated here and stripped by
    ``fix_alignment_violations`` right after the diff engine added it.
    """
    source_terms = extract_skill_source_terms(job_keywords)
    keys: set[str] = set()
    for field in ("required_skills", "preferred_skills"):
        values = job_keywords.get(field, [])
        if not isinstance(values, list):
            continue
        for value in values:
            if not isinstance(value, str) or not value.strip():
                continue
            source = source_terms.get(_normalize_skill_key(value))
            if _keyword_in_text(value, job_description) or (
                source and _keyword_in_text(source, job_description)
            ):
                keys.add(_normalize_skill_key(value))
    return keys


async def refine_resume(
    initial_tailored: dict[str, Any],
    master_resume: dict[str, Any],
    job_description: str,
    job_keywords: dict[str, Any],
    config: RefinementConfig | None = None,
) -> RefinementResult:
    """Multi-pass refinement of an initially tailored resume.

    Args:
        initial_tailored: Output from improve_resume() first pass
        master_resume: Original master resume data (source of truth)
        job_description: Raw job description text
        job_keywords: Extracted job keywords
        config: Refinement configuration

    Returns:
        RefinementResult with refined data and analysis
    """
    if config is None:
        config = RefinementConfig()

    current = _deep_copy(initial_tailored)
    passes = 0
    ai_phrases_found: list[str] = []
    keyword_analysis: KeywordGapAnalysis | None = None
    alignment: AlignmentReport | None = None

    # Pass 1: Keyword injection (if enabled)
    if config.enable_keyword_injection:
        keyword_analysis = analyze_keyword_gaps(job_keywords, current, master_resume)
        if keyword_analysis.injectable_keywords:
            logger.info(
                "Injecting %d keywords: %s",
                len(keyword_analysis.injectable_keywords),
                keyword_analysis.injectable_keywords,
            )
            try:
                current = await inject_keywords(
                    current,
                    keyword_analysis.injectable_keywords,
                    master_resume,
                    job_description,
                )
                passes += 1
            except Exception as e:
                logger.warning("Keyword injection failed: %s", e)

    # Pass 2: AI phrase removal and polish (local, no LLM call)
    if config.enable_ai_phrase_removal:
        current, removed = remove_ai_phrases(current, job_description)
        ai_phrases_found.extend(removed)
        if removed:
            logger.info("Removed %d AI phrases: %s", len(removed), removed)
            passes += 1

    # Pass 3: Master alignment validation
    # LLM-008: Alignment validation is MANDATORY - not optional fallback
    if config.enable_master_alignment_check:
        alignment = validate_master_alignment(
            current,
            master_resume,
            allowed_new_skills=_extract_jd_skill_keys(
                job_keywords,
                job_description,
            ),
        )
        if not alignment.is_aligned:
            # Count critical violations
            critical_violations = [
                v for v in alignment.violations if v.severity == "critical"
            ]
            logger.warning(
                "Alignment violations found: %d total, %d critical",
                len(alignment.violations),
                len(critical_violations),
            )

            if critical_violations:
                # LLM-008: Remove fabricated content before returning
                logger.error(
                    "Alignment violations found - removing fabricated content: %s",
                    [v.value for v in critical_violations],
                )
                # Fix violations before returning
                current = fix_alignment_violations(current, alignment.violations)
                passes += 1
            else:
                # Non-critical violations - fix and continue
                current = fix_alignment_violations(current, alignment.violations)
                passes += 1

    # Calculate final match percentage
    final_match = calculate_keyword_match(current, job_keywords)

    return RefinementResult(
        refined_data=current,
        passes_completed=passes,
        keyword_analysis=keyword_analysis,
        alignment_report=alignment,
        ai_phrases_removed=ai_phrases_found,
        final_match_percentage=final_match,
    )


def analyze_keyword_gaps(
    jd_keywords: dict[str, Any],
    tailored: dict[str, Any],
    master: dict[str, Any],
) -> KeywordGapAnalysis:
    """Analyze which JD keywords are missing from the tailored resume.

    Args:
        jd_keywords: Extracted job keywords with required_skills, preferred_skills, etc.
        tailored: Current tailored resume data
        master: Master resume data (source of truth)

    Returns:
        KeywordGapAnalysis with missing, injectable, and non-injectable keywords
    """
    # Extract text content from resumes
    tailored_text = _extract_all_text(tailored).lower()
    master_text = _extract_all_text(master).lower()

    # Get all keywords from JD
    all_jd_keywords: set[str] = set()
    all_jd_keywords.update(jd_keywords.get("required_skills", []))
    all_jd_keywords.update(jd_keywords.get("preferred_skills", []))
    all_jd_keywords.update(jd_keywords.get("keywords", []))

    # Find missing keywords
    missing: list[str] = []
    injectable: list[str] = []
    non_injectable: list[str] = []

    for keyword in all_jd_keywords:
        if not _keyword_in_text(keyword, tailored_text):
            missing.append(keyword)
            if _keyword_in_text(keyword, master_text):
                injectable.append(keyword)
            else:
                non_injectable.append(keyword)

    # Calculate percentages
    total = len(all_jd_keywords) if all_jd_keywords else 1
    current_match = (total - len(missing)) / total * 100
    potential_match = (total - len(non_injectable)) / total * 100

    return KeywordGapAnalysis(
        missing_keywords=missing,
        injectable_keywords=injectable,
        non_injectable_keywords=non_injectable,
        current_match_percentage=current_match,
        potential_match_percentage=potential_match,
    )


def remove_ai_phrases(
    data: dict[str, Any],
    job_description: str = "",
) -> tuple[dict[str, Any], list[str]]:
    """Remove AI-generated phrases from resume content.

    This is a local operation that doesn't require an LLM call.
    It performs case-insensitive replacement of blacklisted phrases.
    Phrases that appear in the job description are protected from removal.

    Args:
        data: Resume data dictionary
        job_description: Job description text; phrases found here are skipped

    Returns:
        Tuple of (cleaned data, list of removed phrases)
    """
    # Build set of JD-protected phrases
    jd_lower = job_description.lower()
    jd_protected: set[str] = set()
    for phrase in AI_PHRASE_BLACKLIST:
        if phrase.lower() in jd_lower:
            jd_protected.add(phrase.lower())

    if jd_protected:
        logger.info("JD-protected phrases (skipping removal): %s", jd_protected)

    # Use a set to avoid duplicate tracking
    removed: set[str] = set()

    def clean_text(text: str) -> str:
        cleaned = text
        for phrase in AI_PHRASE_BLACKLIST:
            # Skip phrases that appear in the job description
            if phrase.lower() in jd_protected:
                continue
            if phrase.lower() in cleaned.lower():
                removed.add(phrase)
                replacement = AI_PHRASE_REPLACEMENTS.get(phrase.lower(), "")
                # Case-insensitive replacement
                pattern = re.compile(re.escape(phrase), re.IGNORECASE)
                cleaned = pattern.sub(replacement, cleaned)
        return cleaned

    def clean_recursive(obj: Any, depth: int = 0) -> Any:
        if isinstance(obj, str):
            return clean_text(obj)
        elif isinstance(obj, list):
            return [clean_recursive(item, depth + 1) for item in obj]
        elif isinstance(obj, dict):
            return {
                k: (
                    copy.deepcopy(v)
                    if depth == 0 and k in _IMMUTABLE_TOP_LEVEL_KEYS
                    else clean_recursive(v, depth + 1)
                )
                for k, v in obj.items()
            }
        return obj

    cleaned_data = clean_recursive(data)
    return cleaned_data, list(removed)


def validate_master_alignment(
    tailored: dict[str, Any],
    master: dict[str, Any],
    allowed_new_skills: set[str] | None = None,
) -> AlignmentReport:
    """Verify tailored resume doesn't contain fabricated content.

    Checks that all skills, certifications, and work experience companies
    in the tailored resume exist in the master resume.

    Args:
        tailored: Tailored resume data
        master: Master resume data (source of truth)

    Returns:
        AlignmentReport with violations and confidence score
    """
    violations: list[AlignmentViolation] = []

    # Check skills - use full resume text for broader matching
    tailored_skills = set(
        s.lower()
        for s in tailored.get("additional", {}).get("technicalSkills", [])
        if isinstance(s, str)
    )
    master_skills = set(
        s.lower()
        for s in master.get("additional", {}).get("technicalSkills", [])
        if isinstance(s, str)
    )
    allowed_skills = {
        _normalize_skill_key(skill)
        for skill in (allowed_new_skills or set())
        if isinstance(skill, str) and skill.strip()
    }
    master_full_text = _extract_all_text(master).lower()

    for skill in tailored_skills - master_skills:
        if _normalize_skill_key(skill) in allowed_skills:
            continue
        # Check substring/containment: e.g. "Python" in "Python 3.x"
        has_substring_match = any(
            skill in ms or ms in skill for ms in master_skills if ms
        )
        # Check if skill appears anywhere in master resume text
        found_in_text = _keyword_in_text(skill, master_full_text)

        if has_substring_match or found_in_text:
            violations.append(
                AlignmentViolation(
                    field_path="additional.technicalSkills",
                    violation_type="skill_variant",
                    value=skill,
                    severity="info",
                )
            )
        else:
            violations.append(
                AlignmentViolation(
                    field_path="additional.technicalSkills",
                    violation_type="fabricated_skill",
                    value=skill,
                    severity="critical",
                )
            )

    # Check certifications
    tailored_certs = set(
        c.lower()
        for c in tailored.get("additional", {}).get("certificationsTraining", [])
        if isinstance(c, str)
    )
    master_certs = set(
        c.lower()
        for c in master.get("additional", {}).get("certificationsTraining", [])
        if isinstance(c, str)
    )

    for cert in tailored_certs - master_certs:
        violations.append(
            AlignmentViolation(
                field_path="additional.certificationsTraining",
                violation_type="fabricated_cert",
                value=cert,
                severity="critical",
            )
        )

    # Check work experience companies (should not add new companies)
    tailored_companies = set(
        exp.get("company", "").lower()
        for exp in tailored.get("workExperience", [])
        if isinstance(exp, dict)
    )
    master_companies = set(
        exp.get("company", "").lower()
        for exp in master.get("workExperience", [])
        if isinstance(exp, dict)
    )

    for company in tailored_companies - master_companies:
        if company:  # Skip empty strings
            violations.append(
                AlignmentViolation(
                    field_path="workExperience",
                    violation_type="fabricated_company",
                    value=company,
                    severity="critical",
                )
            )

    # Check research institutions (stored in the same "company" field; should not add new ones)
    tailored_research = set(
        item.get("company", "").lower()
        for item in tailored.get("research", [])
        if isinstance(item, dict)
    )
    master_research = set(
        item.get("company", "").lower()
        for item in master.get("research", [])
        if isinstance(item, dict)
    )

    for institution in tailored_research - master_research:
        if institution:  # Skip empty strings
            violations.append(
                AlignmentViolation(
                    field_path="research",
                    violation_type="fabricated_company",
                    value=institution,
                    severity="critical",
                )
            )

    is_aligned = len([v for v in violations if v.severity == "critical"]) == 0
    confidence = 1.0 - (len(violations) * 0.1)  # Decrease confidence per violation

    return AlignmentReport(
        is_aligned=is_aligned,
        violations=violations,
        confidence_score=max(0.0, confidence),
    )


def _prepare_job_description(job_description: str) -> tuple[str, bool]:
    """LLM-012: Prepare job description for prompt, with truncation warning.

    Returns:
        Tuple of (truncated_text, was_truncated)
    """
    was_truncated = len(job_description) > MAX_JD_LENGTH

    if was_truncated:
        logger.warning(
            "Job description truncated from %d to %d characters",
            len(job_description),
            MAX_JD_LENGTH,
        )

    return job_description[:MAX_JD_LENGTH], was_truncated


def _validate_resume_structure(data: dict[str, Any]) -> bool:
    """LLM-014: Validate resume maintains required structure after keyword injection.

    Returns:
        True if structure is valid, False otherwise.
    """
    # Check for required top-level keys
    required_keys = ["personalInfo"]
    for key in required_keys:
        if key not in data:
            logger.warning("Resume structure invalid: missing '%s'", key)
            return False

    # Check that arrays are still arrays
    array_fields = ["workExperience", "education", "personalProjects"]
    for field in array_fields:
        if field in data and not isinstance(data[field], list):
            logger.warning("Resume structure invalid: '%s' is not a list", field)
            return False

    return True


async def inject_keywords(
    tailored: dict[str, Any],
    keywords_to_inject: list[str],
    master: dict[str, Any],
    job_description: str,
) -> dict[str, Any]:
    """Use LLM to inject missing keywords into appropriate sections.

    Args:
        tailored: Current tailored resume
        keywords_to_inject: Keywords that are in master but missing from tailored
        master: Master resume (source of truth)
        job_description: Job description for context

    Returns:
        Updated resume data with keywords injected

    LLM-012: Truncates job description with warning.
    LLM-014: Validates result structure before returning.
    """
    # LLM-012: Prepare job description with truncation handling
    truncated_jd, was_truncated = _prepare_job_description(job_description)
    if was_truncated:
        logger.info(
            "Job description was truncated for keyword injection (original: %d chars)",
            len(job_description),
        )

    prompt = KEYWORD_INJECTION_PROMPT.format(
        keywords_to_inject=json.dumps(keywords_to_inject),
        current_resume=json.dumps(tailored),
        master_resume=json.dumps(master),
        job_description=truncated_jd,
    )

    try:
        result = await complete_json(
            prompt=prompt,
            system_prompt=(
                "You are a resume editor. Inject keywords naturally without adding "
                "fabricated content. Return only valid JSON matching the input schema."
            ),
            max_tokens=8192,
        )

        # LLM-014: Validate the result maintains required structure
        if not isinstance(result, dict):
            logger.warning("Keyword injection returned non-dict: %s", type(result))
            return tailored

        if not _validate_resume_structure(result):
            logger.warning(
                "Keyword injection corrupted resume structure, using original"
            )
            return tailored

        return result

    except Exception as e:
        logger.warning("Keyword injection failed: %s", e)
        return tailored


def fix_alignment_violations(
    tailored: dict[str, Any],
    violations: list[AlignmentViolation],
) -> dict[str, Any]:
    """Remove or correct alignment violations.

    This is a local operation that removes fabricated content.

    Args:
        tailored: Tailored resume data
        violations: List of alignment violations to fix

    Returns:
        Fixed resume data
    """
    fixed = _deep_copy(tailored)

    for violation in violations:
        if violation.severity != "critical":
            continue

        if violation.violation_type == "fabricated_skill":
            skills = fixed.get("additional", {}).get("technicalSkills", [])
            fixed.setdefault("additional", {})["technicalSkills"] = [
                s for s in skills if s.lower() != violation.value.lower()
            ]

        elif violation.violation_type == "fabricated_cert":
            certs = fixed.get("additional", {}).get("certificationsTraining", [])
            fixed.setdefault("additional", {})["certificationsTraining"] = [
                c for c in certs if c.lower() != violation.value.lower()
            ]

        elif violation.violation_type == "fabricated_company":
            # SVC-002: Remove the fabricated work experience entry
            logger.error("Critical: Fabricated company detected: %s", violation.value)
            if "workExperience" in fixed:
                fixed["workExperience"] = [
                    exp
                    for exp in fixed["workExperience"]
                    if exp.get("company", "").lower() != violation.value.lower()
                ]
                logger.info(
                    "Removed fabricated company '%s' from resume",
                    violation.value,
                )

    return fixed


# Weights applied when computing the keyword match score. Required skills
# dominate; "keywords" are background context.
_KEYWORD_WEIGHTS: dict[str, float] = {
    "required_skills": 2.0,
    "preferred_skills": 1.5,
    "keywords": 1.0,
}


def compute_keyword_match_detail(
    resume: dict[str, Any],
    jd_keywords: dict[str, Any],
) -> dict[str, Any]:
    """Weighted JD keyword match with matched/missing breakdown.

    JDM-001: Weighted scoring (required > preferred > keywords) over the
    LLM-extracted keyword buckets. Mirrors `calculateWeightedMatchStats` in
    the frontend so the UI and the refinement loop optimize against the same
    score.
    """
    resume_text = _extract_all_text(resume)

    matched: list[dict[str, Any]] = []
    missing: list[dict[str, Any]] = []
    matched_weight = 0.0
    total_weight = 0.0

    # Highest-priority bucket wins on duplicates across buckets.
    seen: set[str] = set()
    for bucket, weight in _KEYWORD_WEIGHTS.items():
        values = jd_keywords.get(bucket, [])
        if not isinstance(values, list):
            continue
        for raw in values:
            if not isinstance(raw, str):
                continue
            kw = raw.strip()
            if not kw:
                continue
            key = kw.lower()
            if key in seen:
                continue
            seen.add(key)

            total_weight += weight
            entry = {"keyword": kw, "bucket": bucket, "weight": weight}
            if _keyword_in_text(kw, resume_text):
                matched.append(entry)
                matched_weight += weight
            else:
                missing.append(entry)

    if total_weight <= 0:
        logger.warning("No keywords found in job description")
        score = 0.0
    else:
        score = (matched_weight / total_weight) * 100

    return {
        "score": score,
        "matched": matched,
        "missing": missing,
        "matched_weight": matched_weight,
        "total_weight": total_weight,
    }


def calculate_keyword_match(
    resume: dict[str, Any],
    jd_keywords: dict[str, Any],
) -> float:
    """Calculate weighted JD keyword match percentage (0.0–100.0).

    Backwards-compatible wrapper around :func:`compute_keyword_match_detail`,
    used by the refinement loop.
    """
    return compute_keyword_match_detail(resume, jd_keywords)["score"]


def _extract_all_text(data: dict[str, Any]) -> str:
    """Extract all text content from resume data for keyword matching.

    SVC-011: Uses caching to avoid repeated extraction on same resume data.

    Args:
        data: Resume data dictionary

    Returns:
        Concatenated text from all resume sections
    """
    # Create a cache key from the data
    data_json = json.dumps(data, sort_keys=True, default=str)
    return _extract_all_text_cached(data_json)


@lru_cache(maxsize=100)
def _extract_all_text_cached(data_json: str) -> str:
    """Cached implementation of text extraction.

    SVC-011: LRU cache avoids re-extracting text from the same resume
    multiple times during a single refinement pass.
    """
    data = json.loads(data_json)
    parts: list[str] = []

    # Summary
    if data.get("summary"):
        parts.append(str(data["summary"]))

    # Work experience
    for exp in data.get("workExperience", []):
        if isinstance(exp, dict):
            parts.append(str(exp.get("title", "")))
            parts.append(str(exp.get("company", "")))
            desc = exp.get("description", [])
            if isinstance(desc, list):
                parts.extend(str(d) for d in desc)

    # Research
    for item in data.get("research", []):
        if isinstance(item, dict):
            parts.append(str(item.get("title", "")))
            parts.append(str(item.get("company", "")))
            desc = item.get("description", [])
            if isinstance(desc, list):
                parts.extend(str(d) for d in desc)

    # Education
    for edu in data.get("education", []):
        if isinstance(edu, dict):
            parts.append(str(edu.get("degree", "")))
            parts.append(str(edu.get("institution", "")))
            if edu.get("description"):
                parts.append(str(edu["description"]))

    # Projects
    for proj in data.get("personalProjects", []):
        if isinstance(proj, dict):
            parts.append(str(proj.get("name", "")))
            parts.append(str(proj.get("role", "")))
            desc = proj.get("description", [])
            if isinstance(desc, list):
                parts.extend(str(d) for d in desc)

    # Additional
    additional = data.get("additional", {})
    if isinstance(additional, dict):
        skills = additional.get("technicalSkills", [])
        if isinstance(skills, list):
            parts.extend(str(s) for s in skills)
        certs = additional.get("certificationsTraining", [])
        if isinstance(certs, list):
            parts.extend(str(c) for c in certs)
        languages = additional.get("languages", [])
        if isinstance(languages, list):
            parts.extend(str(lang) for lang in languages)
        awards = additional.get("awards", [])
        if isinstance(awards, list):
            parts.extend(str(a) for a in awards)

    # Custom sections
    custom_sections = data.get("customSections", {})
    if isinstance(custom_sections, dict):
        for section in custom_sections.values():
            if not isinstance(section, dict):
                continue
            section_type = section.get("sectionType", "")
            if section_type == "itemList":
                for item in section.get("items", []):
                    if isinstance(item, dict):
                        parts.append(str(item.get("title", "")))
                        parts.append(str(item.get("subtitle", "")))
                        desc = item.get("description", [])
                        if isinstance(desc, list):
                            parts.extend(str(d) for d in desc)
                        elif isinstance(desc, str):
                            parts.append(desc)
            elif section_type == "text":
                text = section.get("text", "")
                if isinstance(text, str):
                    parts.append(text)
            elif section_type == "stringList":
                items = section.get("strings", [])
                if isinstance(items, list):
                    parts.extend(str(i) for i in items)

    return " ".join(p for p in parts if p)


def _deep_copy(data: dict[str, Any]) -> dict[str, Any]:
    """Create a deep copy of a dictionary.

    Uses copy.deepcopy for reliability. JSON serialization is avoided
    because it can't handle all Python types and loses type information.
    """
    return copy.deepcopy(data)

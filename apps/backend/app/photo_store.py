"""In-memory stores for transient render data used during PDF/preview rendering.

Entries are stored by UUID for the duration of a single render and deleted
immediately after to avoid unbounded memory growth.
"""

from typing import Any

# Base64 profile photos, keyed by UUID. Served via /resumes/tmp-photo/{uuid}.
temp_photos: dict[str, str] = {}

# Live (possibly unsaved) resume JSON, keyed by UUID. Lets the headless renderer
# paginate the user's current edits without persisting them to the DB. Served via
# /resumes/preview-data/{uuid}.
temp_resume_data: dict[str, dict[str, Any]] = {}

"""In-memory store for temporary profile photos used during PDF rendering.

Photos are stored by UUID for the duration of a PDF render and deleted
immediately after to avoid unbounded memory growth.
"""

temp_photos: dict[str, str] = {}

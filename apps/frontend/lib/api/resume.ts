import {
  ImprovedResult,
  type ResumeDiffSummary,
  type ResumeFieldDiff,
} from '@/components/common/resume_previewer_context';
import type { ResumeData } from '@/components/dashboard/resume-component';
import { type TemplateSettings } from '@/lib/types/template-settings';
import { type Locale } from '@/i18n/config';
import { API_BASE, DEFAULT_TIMEOUT_MS, apiPost, apiPatch, apiDelete, apiFetch } from './client';

interface ResumeResponse {
  request_id: string;
  data: {
    resume_id: string;
    raw_resume: {
      id: number | null;
      content: string;
      content_type: string;
      created_at: string;
      processing_status: 'pending' | 'processing' | 'ready' | 'failed';
    };
    processed_resume: ResumeData | null;
    cover_letter?: string | null;
    outreach_message?: string | null;
    parent_id?: string | null;
    title?: string | null;
    is_master?: boolean;
    template_settings?: TemplateSettings | null;
    tailor_history?: TailorHistoryEntry[];
  };
}

/**
 * A recorded change plus the decision currently in force for it. The builder's
 * Tailor tab can un-apply or reword a change long after tailoring ran, so this
 * is live state rather than a write-once log line.
 */
export interface TailorHistoryChange extends ResumeFieldDiff {
  accepted: boolean;
  edited_value?: string | null;
}

/** One persisted tailoring session, backing the builder's Tailor tab. */
export interface TailorHistoryEntry {
  diff_summary: ResumeDiffSummary;
  detailed_changes: TailorHistoryChange[];
  tailored_at: string;
}

export interface TailorHistoryAdjustResult {
  request_id: string;
  processed_resume: ResumeData;
  tailor_history: TailorHistoryEntry[];
  warnings: string[];
}

/**
 * A user's decision about one previewed change, echoed back at confirm time.
 *
 * The server re-derives the diff and matches these against it, so the
 * field_path/change_type/original_value/new_value fields must be copied
 * verbatim from the preview's `detailed_changes` — they are the proof that the
 * modal and the server are talking about the same change.
 */
export interface ChangeAdjustment {
  index: number;
  field_path: string;
  change_type: 'added' | 'removed' | 'modified';
  original_value?: string | null;
  new_value?: string | null;
  accepted: boolean;
  edited_value?: string | null;
}

/** Response from resume upload endpoint */
export interface ResumeUploadResponse {
  message: string;
  request_id: string;
  resume_id: string;
  processing_status: 'pending' | 'processing' | 'ready' | 'failed';
  is_master: boolean;
}

interface ImproveResumeConfirmRequest {
  resume_id: string;
  job_id: string;
  improved_data: ResumeData;
  improvements: Array<{
    suggestion: string;
    lineNumber?: number | null;
  }>;
  /** Omit or leave empty to apply the preview exactly as generated. */
  change_adjustments?: ChangeAdjustment[];
}

function normalizeResumeId(resumeId: string): string {
  const normalized = resumeId.trim();
  if (!normalized) {
    throw new Error('Resume ID is required.');
  }
  return normalized;
}

export type ApplicationStatus = 'not_applied' | 'in_progress' | 'applied' | 'rejected' | 'accepted';

export interface ResumeListItem {
  resume_id: string;
  filename: string | null;
  is_master: boolean;
  parent_id: string | null;
  processing_status: 'pending' | 'processing' | 'ready' | 'failed';
  created_at: string;
  updated_at: string;
  title?: string | null;
  targetJobTitle?: string | null;
  targetCompany?: string | null;
  application_status?: ApplicationStatus;
  applied_at?: string | null;
  // Optional lightweight snippet of associated job description (populated client-side)
  jobSnippet?: string;
}

// Errors thrown by postImprove embed the raw response body, which is usually
// FastAPI's `{"detail": "..."}`. This pulls the human-readable detail back out
// so UI layers can show the actual reason (e.g. which validation failed).
export function extractApiDetail(err: unknown): string | null {
  const message = err instanceof Error ? err.message : String(err ?? '');
  const braceIndex = message.indexOf('{');
  if (braceIndex === -1) return null;
  try {
    const parsed = JSON.parse(message.slice(braceIndex));
    if (parsed && typeof parsed === 'object' && typeof parsed.detail === 'string') {
      return parsed.detail;
    }
  } catch {
    // Not JSON — fall through.
  }
  return null;
}

async function postImprove(
  endpoint: string,
  payload: Record<string, unknown>
): Promise<ImprovedResult> {
  let response: Response;
  try {
    // Use the configurable request timeout so NEXT_PUBLIC_REQUEST_TIMEOUT_MS
    // actually applies to the long-running improve/preview/confirm calls (#776).
    response = await apiPost(endpoint, payload, DEFAULT_TIMEOUT_MS);
  } catch (networkError) {
    console.error(`Network error during ${endpoint}:`, networkError);
    throw networkError;
  }

  const text = await response.text();
  if (!response.ok) {
    console.error('Improve failed response body:', text);
    throw new Error(`Improve failed with status ${response.status}: ${text}`);
  }

  try {
    return JSON.parse(text) as ImprovedResult;
  } catch (parseError) {
    console.error('Failed to parse improve response:', parseError, 'Raw response:', text);
    throw parseError;
  }
}

/** Uploads job descriptions and returns a job_id */
export async function uploadJobDescriptions(
  descriptions: string[],
  resumeId: string
): Promise<string> {
  const res = await apiPost('/jobs/upload', {
    job_descriptions: descriptions,
    resume_id: resumeId,
  });
  if (!res.ok) throw new Error(`Upload failed with status ${res.status}`);
  const data = await res.json();
  return data.job_id[0];
}

/** Improves the resume and returns the full preview object */
export async function improveResume(
  resumeId: string,
  jobId: string,
  promptId?: string
): Promise<ImprovedResult> {
  return postImprove('/resumes/improve', {
    resume_id: resumeId,
    job_id: jobId,
    prompt_id: promptId ?? null,
  });
}

/** Previews the resume improvement without saving */
export async function previewImproveResume(
  resumeId: string,
  jobId: string,
  promptId?: string
): Promise<ImprovedResult> {
  return postImprove('/resumes/improve/preview', {
    resume_id: resumeId,
    job_id: jobId,
    prompt_id: promptId ?? null,
  });
}

/** Confirms and saves a tailored resume */
export async function confirmImproveResume(
  payload: ImproveResumeConfirmRequest
): Promise<ImprovedResult> {
  return postImprove('/resumes/improve/confirm', payload as unknown as Record<string, unknown>);
}

/** Fetches a raw resume record for previewing the original upload */
export async function fetchResume(resumeId: string): Promise<ResumeResponse['data']> {
  const res = await apiFetch(`/resumes?resume_id=${encodeURIComponent(resumeId)}`);
  if (!res.ok) {
    throw new Error(`Failed to load resume (status ${res.status}).`);
  }
  const payload = (await res.json()) as ResumeResponse;
  // Support both raw_resume content (initial) and processed_resume (if available)
  // The viewer/builder logic should prioritize processed data if present
  return payload.data;
}

export async function fetchResumeList(includeMaster = false): Promise<ResumeListItem[]> {
  const res = await apiFetch(`/resumes/list?include_master=${includeMaster ? 'true' : 'false'}`);
  if (!res.ok) {
    throw new Error(`Failed to load resumes list (status ${res.status}).`);
  }
  const payload = (await res.json()) as { data: ResumeListItem[] };
  return payload.data;
}

export async function updateResume(resumeId: string, resumeData: ResumeData): Promise<ResumeData> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}`, resumeData);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update resume (status ${res.status}): ${text}`);
  }
  const payload = (await res.json()) as ResumeResponse;
  return (payload.data.processed_resume ?? resumeData) as ResumeData;
}

export function getResumePdfUrl(
  resumeId: string,
  settings?: TemplateSettings,
  locale?: Locale
): string {
  const normalizedId = normalizeResumeId(resumeId);
  const params = new URLSearchParams();

  if (settings) {
    params.set('template', settings.template);
    params.set('pageSize', settings.pageSize);
    params.set('marginTop', String(settings.margins.top));
    params.set('marginBottom', String(settings.margins.bottom));
    params.set('marginLeft', String(settings.margins.left));
    params.set('marginRight', String(settings.margins.right));
    params.set('sectionSpacing', String(settings.spacing.section));
    params.set('itemSpacing', String(settings.spacing.item));
    params.set('lineHeight', String(settings.spacing.lineHeight));
    params.set('fontSize', String(settings.fontSize.base));
    params.set('headerScale', String(settings.fontSize.headerScale));
    params.set('headerFont', settings.fontSize.headerFont);
    params.set('bodyFont', settings.fontSize.bodyFont);
    params.set('compactMode', String(settings.compactMode));
    params.set('showContactIcons', String(settings.showContactIcons));
    params.set('showPhoto', String(settings.showPhoto));
    params.set('accentColor', settings.accentColor);
    params.set('compactProjectLinks', String(settings.compactProjectLinks));
    params.set('photoLinksGap', String(settings.photoLinksGap));
    // Sidebar (right column) overrides — Compact Sidebar template.
    params.set('sidebarSectionSpacing', String(settings.sidebar.spacing.section));
    params.set('sidebarItemSpacing', String(settings.sidebar.spacing.item));
    params.set('sidebarLineHeight', String(settings.sidebar.spacing.lineHeight));
    params.set('sidebarFontSize', String(settings.sidebar.fontSize.base));
    params.set('sidebarHeaderScale', String(settings.sidebar.fontSize.headerScale));
  } else {
    params.set('template', 'swiss-single');
    params.set('pageSize', 'A4');
  }
  if (locale) {
    params.set('lang', locale);
  }

  return `${API_BASE}/resumes/${encodeURIComponent(normalizedId)}/pdf?${params.toString()}`;
}

/**
 * Build the POST body shared by the PDF download and the server-rendered preview.
 * Including `resumeData` makes the render use the user's live (possibly unsaved)
 * content so the preview and download match exactly.
 */
function buildRenderRequestBody(
  settings?: TemplateSettings,
  locale?: Locale,
  photoUrl?: string,
  resumeData?: ResumeData
): Record<string, unknown> {
  const body: Record<string, unknown> = {
    template: settings?.template ?? 'swiss-single',
    page_size: settings?.pageSize ?? 'A4',
    margin_top: settings?.margins.top ?? 10,
    margin_bottom: settings?.margins.bottom ?? 10,
    margin_left: settings?.margins.left ?? 10,
    margin_right: settings?.margins.right ?? 10,
    section_spacing: settings?.spacing.section ?? 3,
    item_spacing: settings?.spacing.item ?? 2,
    line_height: settings?.spacing.lineHeight ?? 3,
    font_size: settings?.fontSize.base ?? 5,
    header_scale: settings?.fontSize.headerScale ?? 3,
    header_font: settings?.fontSize.headerFont ?? 'serif',
    body_font: settings?.fontSize.bodyFont ?? 'sans-serif',
    compact_mode: settings?.compactMode ?? false,
    show_contact_icons: settings?.showContactIcons ?? false,
    show_photo: settings?.showPhoto ?? true,
    accent_color: settings?.accentColor ?? 'blue',
    compact_project_links: settings?.compactProjectLinks ?? false,
    photo_links_gap: settings?.photoLinksGap ?? 0,
    // Sidebar (right column) overrides — Compact Sidebar template.
    sidebar_section_spacing: settings?.sidebar.spacing.section ?? 3,
    sidebar_item_spacing: settings?.sidebar.spacing.item ?? 2,
    sidebar_line_height: settings?.sidebar.spacing.lineHeight ?? 3,
    sidebar_font_size: settings?.sidebar.fontSize.base ?? 5,
    sidebar_header_scale: settings?.sidebar.fontSize.headerScale ?? 3,
  };
  if (locale) body.lang = locale;
  if (photoUrl) body.photo_url = photoUrl;
  if (resumeData) body.resume_data = resumeData;
  return body;
}

export async function downloadResumePdf(
  resumeId: string,
  settings?: TemplateSettings,
  locale?: Locale,
  photoUrl?: string,
  resumeData?: ResumeData
): Promise<Blob> {
  const normalizedId = normalizeResumeId(resumeId);
  const body = buildRenderRequestBody(settings, locale, photoUrl, resumeData);

  const res = await apiPost(`/resumes/${encodeURIComponent(normalizedId)}/pdf`, body);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to download resume (status ${res.status}): ${text}`);
  }
  return await res.blob();
}

export interface ResumePreviewImages {
  /** Base64-encoded PNG, one per page, in order. */
  pages: string[];
  count: number;
}

/**
 * Render the resume to one PNG per page via the backend (headless Chromium) so
 * the in-app preview matches the downloaded PDF exactly, independent of the
 * user's browser engine. Sends the live `resumeData` so unsaved edits appear.
 */
export async function fetchResumePreviewImages(
  resumeId: string,
  resumeData: ResumeData,
  settings?: TemplateSettings,
  locale?: Locale,
  photoUrl?: string
): Promise<ResumePreviewImages> {
  const normalizedId = normalizeResumeId(resumeId);
  const body = buildRenderRequestBody(settings, locale, photoUrl, resumeData);

  const res = await apiPost(`/resumes/${encodeURIComponent(normalizedId)}/preview-images`, body);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to render preview (status ${res.status}): ${text}`);
  }
  return (await res.json()) as ResumePreviewImages;
}

/** Deletes a resume by ID */
export async function deleteResume(resumeId: string): Promise<void> {
  const res = await apiDelete(`/resumes/${encodeURIComponent(resumeId)}`);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to delete resume (status ${res.status}): ${text}`);
  }
}

/** Updates the cover letter for a resume */
export async function updateCoverLetter(resumeId: string, content: string): Promise<void> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}/cover-letter`, { content });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update cover letter (status ${res.status}): ${text}`);
  }
}

/** Updates the outreach message for a resume */
export async function updateOutreachMessage(resumeId: string, content: string): Promise<void> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}/outreach-message`, {
    content,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update outreach message (status ${res.status}): ${text}`);
  }
}

/** Renames a resume by updating its title */
export async function renameResume(resumeId: string, title: string): Promise<void> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}/title`, { title });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to rename resume (status ${res.status}): ${text}`);
  }
}

/** Persists the template/formatting settings for a resume server-side. */
export async function updateTemplateSettings(
  resumeId: string,
  settings: TemplateSettings
): Promise<void> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}/template-settings`, {
    settings,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update template settings (status ${res.status}): ${text}`);
  }
}

/** Clones a resume, returning the new resume's ID. */
export async function cloneResume(resumeId: string): Promise<{ resume_id: string }> {
  const res = await apiPost(`/resumes/${encodeURIComponent(resumeId)}/clone`, {});
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to clone resume (status ${res.status}): ${text}`);
  }
  return res.json() as Promise<{ resume_id: string }>;
}

/** Updates the application status (and timestamps applied_at server-side). */
export async function updateApplicationStatus(
  resumeId: string,
  status: ApplicationStatus
): Promise<ResumeListItem> {
  const res = await apiPatch(`/resumes/${encodeURIComponent(resumeId)}/application-status`, {
    status,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update application status (status ${res.status}): ${text}`);
  }
  return (await res.json()) as ResumeListItem;
}

export interface ExportApplicationsRequest {
  remarks?: Record<string, string>;
  photoUrl?: string;
  locale?: Locale;
  save_only?: boolean;
}

/** Triggers a server-side export of all tailored resumes as a ZIP (XLSX + PDFs).
 *  When save_only is true the ZIP is written to disk silently and null is returned.
 *  When save_only is false (default) the ZIP blob is returned for browser download. */
export async function exportApplications(body: ExportApplicationsRequest): Promise<Blob | null> {
  const res = await apiPost('/resumes/export', body, 240_000);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to export applications (status ${res.status}): ${text}`);
  }
  if (body.save_only) {
    await res.json();
    return null;
  }
  return await res.blob();
}

/** Downloads cover letter as PDF */
export function getCoverLetterPdfUrl(
  resumeId: string,
  pageSize: 'A4' | 'LETTER' = 'A4',
  locale?: Locale
): string {
  const normalizedId = normalizeResumeId(resumeId);
  const params = new URLSearchParams({ pageSize });
  if (locale) {
    params.set('lang', locale);
  }
  return `${API_BASE}/resumes/${encodeURIComponent(normalizedId)}/cover-letter/pdf?${params.toString()}`;
}

export async function downloadCoverLetterPdf(
  resumeId: string,
  pageSize: 'A4' | 'LETTER' = 'A4',
  locale?: Locale
): Promise<Blob> {
  const url = getCoverLetterPdfUrl(resumeId, pageSize, locale);
  const res = await apiFetch(url);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to download cover letter (status ${res.status}): ${text}`);
  }
  return await res.blob();
}

/** Generates a cover letter on-demand for a tailored resume */
export async function generateCoverLetter(resumeId: string): Promise<string> {
  const res = await apiPost(`/resumes/${encodeURIComponent(resumeId)}/generate-cover-letter`, {});
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to generate cover letter (status ${res.status}): ${text}`);
  }
  const data = await res.json();
  return data.content;
}

/** Generates an outreach message on-demand for a tailored resume */
export async function generateOutreachMessage(resumeId: string): Promise<string> {
  const res = await apiPost(`/resumes/${encodeURIComponent(resumeId)}/generate-outreach`, {});
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to generate outreach message (status ${res.status}): ${text}`);
  }
  const data = await res.json();
  return data.content;
}

/** Retries AI processing for a failed resume */
export async function retryProcessing(resumeId: string): Promise<ResumeUploadResponse> {
  const res = await apiPost(`/resumes/${encodeURIComponent(resumeId)}/retry-processing`, {});
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to retry processing (status ${res.status}): ${text}`);
  }
  return res.json();
}

/** Cached LLM-extracted keyword buckets used by the JD-match scoring. */
export interface JobKeywordsResponse {
  required_skills: string[];
  preferred_skills: string[];
  keywords: string[];
}

export interface JobDescriptionResponse {
  job_id: string;
  content: string;
  job_keywords: JobKeywordsResponse | null;
  job_keywords_hash?: string | null;
}

/** Fetches the job description and cached extracted keywords for a tailored resume. */
export async function fetchJobDescription(resumeId: string): Promise<JobDescriptionResponse> {
  const res = await apiFetch(`/resumes/${encodeURIComponent(resumeId)}/job-description`);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to fetch job description (status ${res.status}): ${text}`);
  }
  return res.json();
}

/**
 * Re-decide changes from a past tailoring session (builder Tailor tab).
 *
 * `resumeData` is the builder's live copy, so a decision applied here never
 * clobbers edits made since the page loaded. Returns the updated resume and the
 * history with the new decision state recorded, plus any changes the server
 * declined to touch (e.g. a field hand-edited since tailoring).
 */
export async function adjustTailorHistory(
  resumeId: string,
  entryIndex: number,
  resumeData: ResumeData,
  adjustments: ChangeAdjustment[]
): Promise<TailorHistoryAdjustResult> {
  const res = await apiPost(
    `/resumes/${encodeURIComponent(normalizeResumeId(resumeId))}/tailor-history/adjust`,
    { entry_index: entryIndex, resume_data: resumeData, adjustments }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to update tailored changes (status ${res.status}): ${text}`);
  }
  return (await res.json()) as TailorHistoryAdjustResult;
}

/**
 * Adopt a browser-local tailoring log into the resume record, so sessions from
 * before the history moved server-side get the same editable controls.
 *
 * Safe to call on every load: the server refuses to overwrite history it already
 * holds (its copy carries decision state the browser log lacks) and reports
 * `imported: false` in that case.
 */
export async function importTailorHistory(
  resumeId: string,
  entries: TailorHistoryEntry[]
): Promise<{ imported: boolean; tailor_history: TailorHistoryEntry[] }> {
  const res = await apiPost(
    `/resumes/${encodeURIComponent(normalizeResumeId(resumeId))}/tailor-history/import`,
    { entries }
  );
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Failed to import tailoring history (status ${res.status}): ${text}`);
  }
  return (await res.json()) as { imported: boolean; tailor_history: TailorHistoryEntry[] };
}

import type { ResumeListItem } from '@/lib/api/resume';

/** Columns the dashboard table can be sorted by. */
export type SortKey = 'role' | 'status' | 'processing' | 'updated';

export type SortDirection = 'asc' | 'desc';

export interface SortState {
  key: SortKey;
  direction: SortDirection;
}

/**
 * Pipeline order for the application status column. Sorting alphabetically
 * would scatter the funnel ("accepted" before "in_progress"), so statuses are
 * ranked by how far along the application is instead.
 */
const STATUS_RANK: Record<string, number> = {
  not_applied: 0,
  in_progress: 1,
  applied: 2,
  accepted: 3,
  rejected: 4,
};

/** Processing lifecycle order, likewise ranked rather than alphabetised. */
const PROCESSING_RANK: Record<string, number> = {
  pending: 0,
  processing: 1,
  ready: 2,
  failed: 3,
};

/**
 * The label shown in the Role column. Sorting must use the exact string the
 * row renders, otherwise the visible order looks arbitrary.
 */
export function getRowTitle(resume: ResumeListItem, fallback: string): string {
  const composed =
    resume.targetJobTitle && resume.targetCompany
      ? `${resume.targetJobTitle} @ ${resume.targetCompany}`
      : resume.targetJobTitle || resume.targetCompany || null;
  return composed || resume.title || resume.jobSnippet || resume.filename || fallback;
}

/** Epoch ms of the row's "Last Edited" value; unparseable dates sort oldest. */
export function getEditedAt(resume: ResumeListItem): number {
  const raw = resume.updated_at || resume.created_at;
  const ms = new Date(raw ?? '').getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

function compareBy(a: ResumeListItem, b: ResumeListItem, key: SortKey, fallback: string): number {
  switch (key) {
    case 'role':
      return getRowTitle(a, fallback).localeCompare(getRowTitle(b, fallback), undefined, {
        sensitivity: 'base',
      });
    case 'status':
      return (
        (STATUS_RANK[a.application_status ?? 'not_applied'] ?? 0) -
        (STATUS_RANK[b.application_status ?? 'not_applied'] ?? 0)
      );
    case 'processing':
      return (
        (PROCESSING_RANK[a.processing_status] ?? 0) - (PROCESSING_RANK[b.processing_status] ?? 0)
      );
    case 'updated':
      return getEditedAt(a) - getEditedAt(b);
  }
}

/**
 * Sorts a copy of `resumes` by the given column. Ties break on role so the
 * order is total and stable across re-renders (two rows sharing a status must
 * not swap places when the list is refetched).
 */
export function sortResumes(
  resumes: readonly ResumeListItem[],
  sort: SortState,
  fallback: string
): ResumeListItem[] {
  const sign = sort.direction === 'asc' ? 1 : -1;
  return [...resumes].sort((a, b) => {
    const primary = compareBy(a, b, sort.key, fallback);
    if (primary !== 0) return primary * sign;
    if (sort.key === 'role') return 0;
    return compareBy(a, b, 'role', fallback);
  });
}

/**
 * Clicking the active column flips direction; clicking a new column starts at
 * its most useful direction — newest-first for dates, A→Z for everything else.
 */
export function nextSortState(current: SortState, key: SortKey): SortState {
  if (current.key === key) {
    return { key, direction: current.direction === 'asc' ? 'desc' : 'asc' };
  }
  return { key, direction: key === 'updated' ? 'desc' : 'asc' };
}

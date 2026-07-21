import { describe, it, expect } from 'vitest';
import { sortResumes, nextSortState, getRowTitle, getEditedAt } from '@/lib/utils/resume-sort';
import type { ResumeListItem } from '@/lib/api/resume';

const FALLBACK = 'Tailored Resume';

function makeResume(overrides: Partial<ResumeListItem> & { resume_id: string }): ResumeListItem {
  return {
    filename: null,
    is_master: false,
    parent_id: null,
    processing_status: 'ready',
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

const ids = (rows: ResumeListItem[]): string[] => rows.map((r) => r.resume_id);

describe('getRowTitle', () => {
  it('composes "role @ company" when both are present', () => {
    const r = makeResume({ resume_id: 'a', targetJobTitle: 'Engineer', targetCompany: 'Acme' });
    expect(getRowTitle(r, FALLBACK)).toBe('Engineer @ Acme');
  });

  it('falls back through title, snippet, filename, then the default label', () => {
    expect(getRowTitle(makeResume({ resume_id: 'a', title: 'My CV' }), FALLBACK)).toBe('My CV');
    expect(getRowTitle(makeResume({ resume_id: 'b', jobSnippet: 'Snip' }), FALLBACK)).toBe('Snip');
    expect(getRowTitle(makeResume({ resume_id: 'c', filename: 'cv.pdf' }), FALLBACK)).toBe(
      'cv.pdf'
    );
    expect(getRowTitle(makeResume({ resume_id: 'd' }), FALLBACK)).toBe(FALLBACK);
  });
});

describe('getEditedAt', () => {
  it('prefers updated_at over created_at', () => {
    const r = makeResume({
      resume_id: 'a',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-06-01T00:00:00Z',
    });
    expect(getEditedAt(r)).toBe(Date.parse('2026-06-01T00:00:00Z'));
  });

  it('falls back to created_at when updated_at is empty, and 0 when unparseable', () => {
    expect(getEditedAt(makeResume({ resume_id: 'a', updated_at: '' }))).toBe(
      Date.parse('2026-01-01T00:00:00Z')
    );
    expect(getEditedAt(makeResume({ resume_id: 'b', updated_at: 'not-a-date' }))).toBe(0);
  });
});

describe('sortResumes', () => {
  const older = makeResume({ resume_id: 'older', title: 'B', updated_at: '2026-01-01T00:00:00Z' });
  const newer = makeResume({ resume_id: 'newer', title: 'C', updated_at: '2026-05-01T00:00:00Z' });
  const newest = makeResume({
    resume_id: 'newest',
    title: 'A',
    updated_at: '2026-09-01T00:00:00Z',
  });
  const list = [older, newest, newer];

  it('sorts by last edited, newest first when descending', () => {
    expect(ids(sortResumes(list, { key: 'updated', direction: 'desc' }, FALLBACK))).toEqual([
      'newest',
      'newer',
      'older',
    ]);
  });

  it('reverses to oldest first when ascending', () => {
    expect(ids(sortResumes(list, { key: 'updated', direction: 'asc' }, FALLBACK))).toEqual([
      'older',
      'newer',
      'newest',
    ]);
  });

  it('sorts by role alphabetically, case-insensitively', () => {
    const rows = [
      makeResume({ resume_id: 'z', title: 'zebra' }),
      makeResume({ resume_id: 'a', title: 'Apple' }),
      makeResume({ resume_id: 'm', title: 'mango' }),
    ];
    expect(ids(sortResumes(rows, { key: 'role', direction: 'asc' }, FALLBACK))).toEqual([
      'a',
      'm',
      'z',
    ]);
  });

  it('sorts status by pipeline progress, not alphabetically', () => {
    const rows = [
      makeResume({ resume_id: 'rejected', application_status: 'rejected' }),
      makeResume({ resume_id: 'notapplied', application_status: 'not_applied' }),
      makeResume({ resume_id: 'accepted', application_status: 'accepted' }),
      makeResume({ resume_id: 'inprogress', application_status: 'in_progress' }),
      makeResume({ resume_id: 'applied', application_status: 'applied' }),
    ];
    expect(ids(sortResumes(rows, { key: 'status', direction: 'asc' }, FALLBACK))).toEqual([
      'notapplied',
      'inprogress',
      'applied',
      'accepted',
      'rejected',
    ]);
  });

  it('treats a missing application_status as not_applied', () => {
    const rows = [
      makeResume({ resume_id: 'applied', application_status: 'applied' }),
      makeResume({ resume_id: 'missing' }),
    ];
    expect(ids(sortResumes(rows, { key: 'status', direction: 'asc' }, FALLBACK))).toEqual([
      'missing',
      'applied',
    ]);
  });

  it('sorts processing by lifecycle order', () => {
    const rows = [
      makeResume({ resume_id: 'failed', processing_status: 'failed' }),
      makeResume({ resume_id: 'ready', processing_status: 'ready' }),
      makeResume({ resume_id: 'pending', processing_status: 'pending' }),
      makeResume({ resume_id: 'processing', processing_status: 'processing' }),
    ];
    expect(ids(sortResumes(rows, { key: 'processing', direction: 'asc' }, FALLBACK))).toEqual([
      'pending',
      'processing',
      'ready',
      'failed',
    ]);
  });

  it('breaks ties on role so equal rows have a deterministic order', () => {
    const rows = [
      makeResume({ resume_id: 'c', title: 'Charlie', application_status: 'applied' }),
      makeResume({ resume_id: 'a', title: 'Alpha', application_status: 'applied' }),
      makeResume({ resume_id: 'b', title: 'Bravo', application_status: 'applied' }),
    ];
    expect(ids(sortResumes(rows, { key: 'status', direction: 'asc' }, FALLBACK))).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('does not mutate the input array', () => {
    const original = [...list];
    sortResumes(list, { key: 'updated', direction: 'desc' }, FALLBACK);
    expect(list).toEqual(original);
  });
});

describe('nextSortState', () => {
  it('flips direction when the active column is clicked again', () => {
    expect(nextSortState({ key: 'role', direction: 'asc' }, 'role')).toEqual({
      key: 'role',
      direction: 'desc',
    });
    expect(nextSortState({ key: 'role', direction: 'desc' }, 'role')).toEqual({
      key: 'role',
      direction: 'asc',
    });
  });

  it('starts a new date column descending and other columns ascending', () => {
    expect(nextSortState({ key: 'role', direction: 'asc' }, 'updated')).toEqual({
      key: 'updated',
      direction: 'desc',
    });
    expect(nextSortState({ key: 'updated', direction: 'desc' }, 'status')).toEqual({
      key: 'status',
      direction: 'asc',
    });
  });
});

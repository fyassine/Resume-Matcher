import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { arrayToHtml, htmlToArray } from '@/components/builder/forms/additional-form';
import { ResumeSingleColumn } from '@/components/resume/resume-single-column';
import type { ResumeData } from '@/components/dashboard/resume-component';

// Components call useTranslations(); return the key so we can match deterministically.
vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({
    t: (key: string) => key,
  }),
}));

/**
 * Issue #763 (original): a plain <textarea> + newline-split array meant every
 * keystroke round-tripped through `onChange`, so a blank line typed via Enter
 * was filtered out before the next render, and the newline never "stuck".
 *
 * The Tiptap-based RichTextEditor replaced that architecture: it owns its own
 * document state internally and only emits parsed content on change, so a
 * blank paragraph mid-edit is never destructively erased by a parent re-render.
 * These tests cover the parsing functions that now sit at that boundary.
 */
describe('AdditionalForm HTML <-> array conversion (issue #763)', () => {
  it('round-trips items through arrayToHtml/htmlToArray', () => {
    const html = arrayToHtml(['React', 'TypeScript']);
    expect(htmlToArray(html)).toEqual(['React', 'TypeScript']);
  });

  it('drops blank paragraphs when parsing emitted HTML', () => {
    // A blank line typed via Enter becomes an empty <p></p>; it must not
    // surface as a stray empty entry once the editor's content is persisted.
    expect(htmlToArray('<p>React</p><p></p><p>TypeScript</p>')).toEqual(['React', 'TypeScript']);
  });

  it('parses list items alongside paragraphs', () => {
    expect(htmlToArray('<ul><li>React</li><li>TypeScript</li></ul>')).toEqual([
      'React',
      'TypeScript',
    ]);
  });
});

describe('ResumeSingleColumn filters blank entries (issue #763)', () => {
  it('does not render empty/whitespace-only additional entries', () => {
    const data: ResumeData = {
      personalInfo: { name: 'Jane Doe' },
      additional: {
        technicalSkills: ['React', '', '   ', 'TypeScript'],
      },
    } as ResumeData;

    render(<ResumeSingleColumn data={data} />);

    // Blank entries must not produce stray separators in the joined output.
    expect(screen.getByText('React, TypeScript')).toBeInTheDocument();
    expect(screen.queryByText(/React, , /)).not.toBeInTheDocument();
  });
});

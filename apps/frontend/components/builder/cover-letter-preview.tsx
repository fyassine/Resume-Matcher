'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';
import { useTranslations } from '@/lib/i18n';

export interface CoverLetterPersonalInfo {
  name?: string;
  title?: string | null;
  email?: string;
  phone?: string;
  location?: string;
  website?: string;
  linkedin?: string;
  github?: string;
}

export interface CoverLetterPreviewProps {
  /** Cover letter content */
  content: string;
  /** Personal info for header */
  personalInfo: CoverLetterPersonalInfo;
  /** Page size for styling */
  pageSize?: 'A4' | 'LETTER';
  /** Additional class names */
  className?: string;
}

/**
 * Pure presentational cover letter layout — no hooks, no context dependency.
 * Shared by the builder preview (via CoverLetterPreview below) and the PDF
 * print page, so the download is rendered from the exact same markup the
 * user sees in the builder.
 */
export interface CoverLetterPreviewContentProps extends CoverLetterPreviewProps {
  /** Pre-formatted date string (already localized) */
  todayLabel: string;
  /** Fallback shown when personalInfo.name is empty */
  defaultNameLabel: string;
  /** Shown when content has no paragraphs */
  emptyTitleLabel: string;
  /** Secondary empty-state line; omitted (e.g. in the PDF) when not provided */
  emptyDescriptionLabel?: string;
  /**
   * Force the letter box to fill a full page height, so the builder preview
   * panel reads as a page even with short content. The PDF print page must
   * NOT set this — Playwright's page format + margins already define the
   * page height, and stacking a 297mm-tall box on top of that pushes a
   * sliver of content onto a spurious second page.
   */
  fillPage?: boolean;
  /**
   * Draw the outer border + hard-shadow "framed card" chrome used to make
   * the builder preview panel read as a floating page. The PDF print page
   * must set this to false — `shadow-sw-default` is a solid 4px offset
   * box-shadow, and tailwind-merge doesn't know it conflicts with
   * `shadow-none` (it's a custom theme utility, not a built-in Tailwind
   * class), so passing an override via `className` alone can't reliably
   * remove it. Rendered, that shadow shows up as a stray black bar in the
   * PDF, so the border/shadow classes must be omitted at the source instead.
   */
  framed?: boolean;
}

export function CoverLetterPreviewContent({
  content,
  personalInfo,
  pageSize = 'A4',
  className,
  todayLabel,
  defaultNameLabel,
  emptyTitleLabel,
  emptyDescriptionLabel,
  fillPage = true,
  framed = true,
}: CoverLetterPreviewContentProps) {
  // Parse content into paragraphs
  const paragraphs = content.split('\n\n').filter((p) => p.trim().length > 0);

  return (
    <div
      className={cn(
        'bg-white overflow-hidden',
        framed && 'border-2 border-black shadow-sw-default',
        className
      )}
    >
      {/* Letter Content */}
      <div
        className={cn(
          'p-8 md:p-12',
          fillPage && (pageSize === 'A4' ? 'min-h-[297mm]' : 'min-h-[11in]')
        )}
        style={{
          maxWidth: pageSize === 'A4' ? '210mm' : '8.5in',
        }}
      >
        {/* Header - Personal Info */}
        <header className="mb-8 border-b-2 border-black pb-4">
          <h1 className="font-serif text-2xl font-bold tracking-tight">
            {personalInfo.name || defaultNameLabel}
          </h1>
          <div className="mt-2 font-mono text-xs text-ink-soft flex flex-wrap gap-x-4 gap-y-1">
            {personalInfo.email && <span>{personalInfo.email}</span>}
            {personalInfo.phone && <span>{personalInfo.phone}</span>}
            {personalInfo.location && <span>{personalInfo.location}</span>}
            {personalInfo.linkedin && <span>{personalInfo.linkedin}</span>}
          </div>
        </header>

        {/* Date */}
        <div className="mb-8">
          <p className="font-mono text-sm text-ink-soft">{todayLabel}</p>
        </div>

        {/* Body */}
        <div className="space-y-4">
          {paragraphs.length > 0 ? (
            paragraphs.map((para, idx) => (
              <p key={idx} className="font-serif text-base leading-relaxed text-ink-soft">
                {para}
              </p>
            ))
          ) : (
            <div className="text-center py-12 text-steel-grey">
              <p className="font-mono text-sm">{emptyTitleLabel}</p>
              {emptyDescriptionLabel && (
                <p className="font-mono text-xs mt-2">{emptyDescriptionLabel}</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function CoverLetterPreview({
  content,
  personalInfo,
  pageSize = 'A4',
  className,
}: CoverLetterPreviewProps) {
  const { t, locale } = useTranslations();
  const today = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

  return (
    <CoverLetterPreviewContent
      content={content}
      personalInfo={personalInfo}
      pageSize={pageSize}
      className={className}
      todayLabel={today}
      defaultNameLabel={t('coverLetter.preview.defaultName')}
      emptyTitleLabel={t('coverLetter.preview.emptyTitle')}
      emptyDescriptionLabel={t('coverLetter.preview.emptyDescription')}
    />
  );
}

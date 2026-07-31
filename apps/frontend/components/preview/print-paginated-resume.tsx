'use client';

import React, { useEffect, useRef, useState } from 'react';
import Resume, {
  type ResumeData,
  type AdditionalSectionLabels,
  type ResumeSectionHeadings,
  type ResumeFallbackLabels,
} from '@/components/dashboard/resume-component';
import { type TemplateSettings } from '@/lib/types/template-settings';
import { PageContainer } from './page-container';
import { usePagination } from './use-pagination';
import { getContentAreaPx } from '@/lib/constants/page-dimensions';

interface PrintPaginatedResumeProps {
  resumeData: ResumeData;
  settings: TemplateSettings;
  additionalSectionLabels?: Partial<AdditionalSectionLabels>;
  sectionHeadings?: Partial<ResumeSectionHeadings>;
  fallbackLabels?: Partial<ResumeFallbackLabels>;
}

/**
 * PrintPaginatedResume renders the resume using the exact same pagination
 * (usePagination + PageContainer) as the in-app preview, so the PDF produced
 * from this page has identical page breaks and content per page. Margins are
 * baked into each page via PageContainer's inset (Playwright applies zero
 * PDF margins for resumes), and each page is forced onto its own PDF page via
 * `break-after: page`.
 */
export function PrintPaginatedResume({
  resumeData,
  settings,
  additionalSectionLabels,
  sectionHeadings,
  fallbackLabels,
}: PrintPaginatedResumeProps) {
  const measurementRef = useRef<HTMLDivElement>(null);

  // Resume itself renders with zero margins - PageContainer applies the
  // real margins as an inset around the content on each page.
  const resumeSettings: TemplateSettings = {
    ...settings,
    margins: { top: 0, bottom: 0, left: 0, right: 0 },
  };

  const { pages, isCalculating } = usePagination({
    pageSize: settings.pageSize,
    margins: settings.margins,
    measurementRef,
  });

  // Signal to the headless renderer (render_resume_page_images / render_resume_pdf)
  // that pagination has finished and the page elements are committed to the DOM.
  // We flip `ready` true only on the falling edge of a real calculation cycle so
  // the renderer never screenshots the initial single-page placeholder.
  const [ready, setReady] = useState(false);
  const wasCalculating = useRef(false);
  useEffect(() => {
    if (isCalculating) {
      wasCalculating.current = true;
      setReady(false);
    } else if (wasCalculating.current) {
      setReady(true);
    }
  }, [isCalculating]);

  const contentArea = getContentAreaPx(settings.pageSize, settings.margins);

  return (
    <div className="flex flex-col items-center" data-pagination-ready={ready ? 'true' : 'false'}>
      {/* Hidden measurement container - renders content at actual size.
          Removed from layout entirely under print so it can't affect the
          printed page's content box. */}
      <div
        ref={measurementRef}
        className="absolute opacity-0 pointer-events-none print:hidden"
        style={{
          width: contentArea.width,
          left: -9999,
          top: 0,
        }}
        aria-hidden="true"
      >
        <Resume
          resumeData={resumeData}
          template={settings.template}
          settings={resumeSettings}
          additionalSectionLabels={additionalSectionLabels}
          sectionHeadings={sectionHeadings}
          fallbackLabels={fallbackLabels}
        />
      </div>

      {pages.map((page, index) => (
        <div
          key={page.pageNumber}
          data-resume-page={page.pageNumber}
          style={
            index < pages.length - 1 ? { breakAfter: 'page', pageBreakAfter: 'always' } : undefined
          }
        >
          <PageContainer
            pageSize={settings.pageSize}
            margins={settings.margins}
            pageNumber={page.pageNumber}
            totalPages={pages.length}
            scale={1}
            showMarginGuides={false}
            printMode
            contentOffset={page.contentOffset}
            contentEnd={page.contentEnd}
          >
            <Resume
              resumeData={resumeData}
              template={settings.template}
              settings={resumeSettings}
              additionalSectionLabels={additionalSectionLabels}
              sectionHeadings={sectionHeadings}
              fallbackLabels={fallbackLabels}
            />
          </PageContainer>
        </div>
      ))}
    </div>
  );
}

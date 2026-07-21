import { ResumeData } from '@/components/dashboard/resume-component';
import { PrintPaginatedResume } from '@/components/preview';
import { API_BASE } from '@/lib/api/client';
import { preparePrintProps, type PrintSearchParams } from '@/lib/print/print-page-helpers';

type PreviewSearchParams = PrintSearchParams & { dataId?: string };

type PageProps = {
  searchParams?: Promise<PreviewSearchParams>;
};

/**
 * Transient print route used by the server-rendered preview (and the live-data
 * download). Resume content comes from the backend's in-memory store keyed by
 * `dataId` (set just before the render) rather than the DB, so it reflects the
 * user's unsaved edits. Renders the same <PrintPaginatedResume> as the
 * DB-backed [id] route, guaranteeing identical Chromium pagination.
 */
async function fetchPreviewData(dataId: string): Promise<ResumeData> {
  const res = await fetch(`${API_BASE}/resumes/preview-data/${encodeURIComponent(dataId)}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to load preview data (status ${res.status}).`);
  }
  return (await res.json()) as ResumeData;
}

export default async function PrintResumePreviewPage({ searchParams }: PageProps) {
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const dataId = resolvedSearchParams?.dataId;
  if (!dataId) {
    throw new Error('Missing dataId for preview render.');
  }
  const rawResumeData = await fetchPreviewData(dataId);
  const { resumeData, settings, additionalSectionLabels, sectionHeadings, fallbackLabels } =
    preparePrintProps(rawResumeData, resolvedSearchParams);

  return (
    <div className="resume-print bg-white">
      <PrintPaginatedResume
        resumeData={resumeData}
        settings={settings}
        additionalSectionLabels={additionalSectionLabels}
        sectionHeadings={sectionHeadings}
        fallbackLabels={fallbackLabels}
      />
    </div>
  );
}

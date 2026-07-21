import { ResumeData } from '@/components/dashboard/resume-component';
import { PrintPaginatedResume } from '@/components/preview';
import { API_BASE } from '@/lib/api/client';
import { preparePrintProps, type PrintSearchParams } from '@/lib/print/print-page-helpers';

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<PrintSearchParams>;
};

async function fetchResumeData(id: string): Promise<ResumeData> {
  const res = await fetch(`${API_BASE}/resumes?resume_id=${encodeURIComponent(id)}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to load resume (status ${res.status}).`);
  }
  const payload = (await res.json()) as {
    data: { processed_resume?: ResumeData; raw_resume?: { content?: string } };
  };
  if (payload.data.processed_resume) {
    return payload.data.processed_resume;
  }
  if (payload.data.raw_resume?.content) {
    try {
      return JSON.parse(payload.data.raw_resume.content) as ResumeData;
    } catch (error) {
      // Log error for debugging instead of silently failing
      // Note: Avoid logging content preview to prevent PII exposure
      console.error('Failed to parse resume JSON:', {
        resumeId: id,
        error: error instanceof Error ? error.message : 'Unknown error',
        contentLength: payload.data.raw_resume.content.length,
      });
      throw new Error('Failed to parse resume data. The resume content may be corrupted.');
    }
  }
  return {} as ResumeData;
}

export default async function PrintResumePage({ params, searchParams }: PageProps) {
  const resolvedParams = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const rawResumeData = await fetchResumeData(resolvedParams.id);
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

/**
 * Cover Letter Print Page
 *
 * Renders a cover letter for PDF generation using the same presentational
 * component as the builder preview (CoverLetterPreviewContent), so the
 * downloaded PDF matches the in-app preview one-to-one.
 */

import { CoverLetterPreviewContent } from '@/components/builder/cover-letter-preview';
import { API_BASE } from '@/lib/api/client';
import { translate } from '@/lib/i18n/server';
import { resolveLocale } from '@/lib/i18n/locale';

type PageSize = 'A4' | 'LETTER';

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams?: Promise<{
    pageSize?: string;
    lang?: string;
  }>;
};

interface PersonalInfo {
  name?: string;
  email?: string;
  phone?: string;
  location?: string;
  linkedin?: string;
}

interface CoverLetterData {
  coverLetter: string;
  personalInfo: PersonalInfo;
}

async function fetchCoverLetterData(resumeId: string): Promise<CoverLetterData> {
  const res = await fetch(`${API_BASE}/resumes?resume_id=${encodeURIComponent(resumeId)}`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Failed to load resume (status ${res.status}).`);
  }
  const payload = (await res.json()) as {
    data: {
      cover_letter?: string;
      processed_resume?: {
        personalInfo?: PersonalInfo;
      };
    };
  };

  return {
    coverLetter: payload.data.cover_letter || '',
    personalInfo: payload.data.processed_resume?.personalInfo || {},
  };
}

function parsePageSize(value: string | undefined): PageSize {
  if (value === 'A4' || value === 'LETTER') {
    return value;
  }
  return 'A4';
}

export default async function PrintCoverLetterPage({ params, searchParams }: PageProps) {
  const resolvedParams = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;

  const pageSize = parsePageSize(resolvedSearchParams?.pageSize);
  const locale = resolveLocale(resolvedSearchParams?.lang);

  const { coverLetter, personalInfo } = await fetchCoverLetterData(resolvedParams.id);

  const today = new Intl.DateTimeFormat(locale, {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  }).format(new Date());

  return (
    <div className="cover-letter-print bg-white">
      <CoverLetterPreviewContent
        content={coverLetter}
        personalInfo={personalInfo}
        pageSize={pageSize}
        todayLabel={today}
        defaultNameLabel={translate(locale, 'coverLetter.preview.defaultName')}
        emptyTitleLabel={translate(locale, 'coverLetter.print.emptyContent')}
        fillPage={false}
        framed={false}
      />
    </div>
  );
}

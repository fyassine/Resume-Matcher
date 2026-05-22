'use client';

import { useMemo } from 'react';
import { type ResumeData } from '@/components/dashboard/resume-component';
import {
  extractKeywords,
  calculateMatchStats,
  calculateWeightedMatchStats,
  type JobKeywords,
  type MatchedKeyword,
} from '@/lib/utils/keyword-matcher';
import { type JobKeywordsResponse } from '@/lib/api/resume';
import { JDDisplay } from './jd-display';
import { HighlightedResumeView } from './highlighted-resume-view';
import { CheckCircle, Target, AlertCircle } from 'lucide-react';
import { useTranslations } from '@/lib/i18n';

interface JDComparisonViewProps {
  jobDescription: string;
  resumeData: ResumeData;
  jobKeywords?: JobKeywordsResponse | null;
}

/**
 * Split view comparing job description with resume.
 *
 * Layout: [Missing Keywords | JD | Highlighted Resume]
 *
 * When the backend has cached LLM-extracted keywords (`jobKeywords` prop),
 * we use weighted scoring and surface a "missing important keywords" panel
 * on the left. Otherwise we fall back to local unigram extraction over the
 * raw JD text and hide the left panel.
 */
export function JDComparisonView({
  jobDescription,
  resumeData,
  jobKeywords,
}: JDComparisonViewProps) {
  const { t } = useTranslations();

  // Build full resume text once — used by both scoring paths and highlighting.
  const resumeText = useMemo(() => {
    const parts: string[] = [];

    if (resumeData.summary) parts.push(resumeData.summary);

    resumeData.workExperience?.forEach((exp) => {
      if (exp.title) parts.push(exp.title);
      if (exp.company) parts.push(exp.company);
      exp.description?.forEach((d) => parts.push(d));
    });

    resumeData.education?.forEach((edu) => {
      if (edu.degree) parts.push(edu.degree);
      if (edu.institution) parts.push(edu.institution);
    });

    resumeData.personalProjects?.forEach((proj) => {
      if (proj.name) parts.push(proj.name);
      if (proj.role) parts.push(proj.role);
      proj.description?.forEach((d) => parts.push(d));
    });

    if (resumeData.additional) {
      resumeData.additional.technicalSkills?.forEach((s) => parts.push(s));
      resumeData.additional.languages?.forEach((l) => parts.push(l));
      resumeData.additional.certificationsTraining?.forEach((c) => parts.push(c));
    }

    return parts.join(' ');
  }, [resumeData]);

  // Choose scoring path: weighted (LLM keywords) when available, fallback
  // (raw-JD extraction) otherwise. Both produce the same shape for the
  // downstream UI.
  const matchView = useMemo(() => {
    if (jobKeywords) {
      const weighted = calculateWeightedMatchStats(resumeText, jobKeywords as JobKeywords);
      return {
        mode: 'weighted' as const,
        matchPercentage: weighted.matchPercentage,
        matchCount: weighted.matchCount,
        totalKeywords: weighted.totalKeywords,
        stemKeywords: weighted.stemKeywords,
        phraseSet: weighted.phraseSet,
        missing: weighted.missing,
      };
    }
    const stems = extractKeywords(jobDescription);
    const fallback = calculateMatchStats(resumeText, stems);
    return {
      mode: 'fallback' as const,
      matchPercentage: fallback.matchPercentage,
      matchCount: fallback.matchCount,
      totalKeywords: fallback.totalKeywords,
      stemKeywords: stems,
      phraseSet: new Set<string>(),
      missing: [] as MatchedKeyword[],
    };
  }, [jobKeywords, jobDescription, resumeText]);

  // Top missing keywords for the side panel (required & preferred first,
  // capped at 10).
  const topMissing = useMemo(() => {
    if (matchView.mode !== 'weighted') return [];
    const order = { required_skills: 0, preferred_skills: 1, keywords: 2 } as const;
    return [...matchView.missing].sort((a, b) => order[a.bucket] - order[b.bucket]).slice(0, 10);
  }, [matchView]);

  const showMissingPanel = matchView.mode === 'weighted';

  return (
    <div className="h-full flex flex-col">
      {/* Stats Bar */}
      <div className="flex items-center justify-between px-4 py-3 bg-white border-b border-paper-tint">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <Target className="w-4 h-4 text-blue-600" />
            <span className="text-sm font-mono">
              {t('builder.jdMatch.stats.keywordsExtracted', {
                count: matchView.totalKeywords,
              })}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <CheckCircle className="w-4 h-4 text-green-600" />
            <span className="text-sm font-mono">
              {t('builder.jdMatch.stats.matchesFound', { count: matchView.matchCount })}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-sm font-mono text-ink-soft">
            {t('builder.jdMatch.stats.matchRateLabel')}
          </span>
          <span
            className={`text-lg font-bold ${
              matchView.matchPercentage >= 50
                ? 'text-green-600'
                : matchView.matchPercentage >= 30
                  ? 'text-yellow-600'
                  : 'text-red-600'
            }`}
          >
            {matchView.matchPercentage}%
          </span>
        </div>
      </div>

      {/* Three-column body */}
      <div
        className={`flex-1 grid min-h-0 ${
          showMissingPanel ? 'grid-cols-[260px_1fr_1fr]' : 'grid-cols-2'
        }`}
      >
        {/* Left: Missing-keywords panel (weighted mode only) */}
        {showMissingPanel && (
          <aside className="border-r border-paper-tint overflow-y-auto bg-background p-4">
            <div className="flex items-center gap-2 mb-2">
              <AlertCircle className="w-4 h-4 text-alert-orange" />
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                {t('builder.jdMatch.stats.missingKeywordsTitle')}
              </h3>
            </div>
            {topMissing.length === 0 ? (
              <p className="text-xs font-mono text-ink-soft">
                {t('builder.jdMatch.stats.noMissingKeywords')}
              </p>
            ) : (
              <>
                <p className="text-xs text-ink-soft mb-3">
                  {t('builder.jdMatch.stats.missingKeywordsHint')}
                </p>
                <ul className="space-y-1.5">
                  {topMissing.map((kw, i) => (
                    <li
                      key={`${kw.keyword}-${i}`}
                      className="border border-ink bg-white px-2 py-1 text-xs font-mono flex items-center justify-between"
                      title={kw.bucket.replace('_', ' ')}
                    >
                      <span>{kw.keyword}</span>
                      {kw.bucket === 'required_skills' && (
                        <span className="text-[10px] text-alert-red uppercase">req</span>
                      )}
                      {kw.bucket === 'preferred_skills' && (
                        <span className="text-[10px] text-ink-soft uppercase">pref</span>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>
        )}

        {/* Middle: JD */}
        <div className="border-r border-paper-tint overflow-hidden">
          <JDDisplay content={jobDescription} />
        </div>

        {/* Right: Resume with highlights */}
        <div className="overflow-hidden">
          <HighlightedResumeView
            resumeData={resumeData}
            keywords={matchView.stemKeywords}
            phraseSet={matchView.phraseSet}
          />
        </div>
      </div>
    </div>
  );
}

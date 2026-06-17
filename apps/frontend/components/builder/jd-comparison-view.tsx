'use client';

import { useMemo, useState } from 'react';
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
import { CheckCircle, Target, AlertCircle, ArrowLeft } from 'lucide-react';
import { useTranslations } from '@/lib/i18n';

interface JDComparisonViewProps {
  jobDescription: string;
  resumeData: ResumeData;
  jobKeywords?: JobKeywordsResponse | null;
}

type LeftPanelMode = 'missing' | 'extracted' | 'matched';

interface TaggedKeyword extends MatchedKeyword {
  isMatched: boolean;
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
  const [leftPanelMode, setLeftPanelMode] = useState<LeftPanelMode>('missing');

  // Build full resume text once — used by both scoring paths and highlighting.
  const resumeText = useMemo(() => {
    const parts: string[] = [];

    if (resumeData.summary) parts.push(resumeData.summary);

    resumeData.workExperience?.forEach((exp) => {
      if (exp.title) parts.push(exp.title);
      if (exp.company) parts.push(exp.company);
      exp.description?.forEach((d) => parts.push(d));
    });

    resumeData.research?.forEach((item) => {
      if (item.title) parts.push(item.title);
      if (item.company) parts.push(item.company);
      item.description?.forEach((d) => parts.push(d));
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
        matched: weighted.matched,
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
      matched: [] as MatchedKeyword[],
    };
  }, [jobKeywords, jobDescription, resumeText]);

  // Top missing keywords for the side panel (required & preferred first,
  // capped at 10).
  const topMissing = useMemo(() => {
    if (matchView.mode !== 'weighted') return [];
    const order = { required_skills: 0, preferred_skills: 1, keywords: 2 } as const;
    return [...matchView.missing].sort((a, b) => order[a.bucket] - order[b.bucket]).slice(0, 10);
  }, [matchView]);

  // All extracted keywords tagged with match status for the 'extracted' panel view.
  const allExtracted = useMemo((): TaggedKeyword[] => {
    if (matchView.mode !== 'weighted') return [];
    return [
      ...matchView.matched.map((kw) => ({ ...kw, isMatched: true })),
      ...matchView.missing.map((kw) => ({ ...kw, isMatched: false })),
    ];
  }, [matchView]);

  const showMissingPanel = matchView.mode === 'weighted';

  const toggleMode = (mode: LeftPanelMode) => {
    setLeftPanelMode((prev) => (prev === mode ? 'missing' : mode));
  };

  const panelTitle = () => {
    if (leftPanelMode === 'extracted') return `All Keywords (${matchView.totalKeywords})`;
    if (leftPanelMode === 'matched') return `Matched Keywords (${matchView.matchCount})`;
    return t('builder.jdMatch.stats.missingKeywordsTitle');
  };

  return (
    <div className="h-full flex flex-col">
      {/* Stats Bar */}
      <div className="flex items-center justify-between px-4 py-3 bg-white border-b border-paper-tint">
        <div className="flex items-center gap-4">
          <button
            className={`flex items-center gap-2 rounded-none border-b-2 transition-colors ${
              showMissingPanel ? 'cursor-pointer' : 'cursor-default'
            } ${
              leftPanelMode === 'extracted'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent hover:border-blue-300'
            }`}
            onClick={() => showMissingPanel && toggleMode('extracted')}
            disabled={!showMissingPanel}
            title={showMissingPanel ? 'Click to see all extracted keywords' : undefined}
          >
            <Target className="w-4 h-4 text-blue-600" />
            <span className="text-sm font-mono">
              {t('builder.jdMatch.stats.keywordsExtracted', {
                count: matchView.totalKeywords,
              })}
            </span>
          </button>
          <button
            className={`flex items-center gap-2 rounded-none border-b-2 transition-colors ${
              showMissingPanel ? 'cursor-pointer' : 'cursor-default'
            } ${
              leftPanelMode === 'matched'
                ? 'border-green-600 text-green-700'
                : 'border-transparent hover:border-green-300'
            }`}
            onClick={() => showMissingPanel && toggleMode('matched')}
            disabled={!showMissingPanel}
            title={showMissingPanel ? 'Click to see matched keywords' : undefined}
          >
            <CheckCircle className="w-4 h-4 text-green-600" />
            <span className="text-sm font-mono">
              {t('builder.jdMatch.stats.matchesFound', { count: matchView.matchCount })}
            </span>
          </button>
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
        {/* Left: Keywords panel (weighted mode only) */}
        {showMissingPanel && (
          <aside className="border-r border-paper-tint overflow-y-auto bg-background p-4">
            <div className="flex items-center gap-2 mb-2">
              {leftPanelMode !== 'missing' ? (
                <button
                  onClick={() => setLeftPanelMode('missing')}
                  className="flex items-center gap-1 text-ink-soft hover:text-ink transition-colors"
                  title="Back to missing keywords"
                >
                  <ArrowLeft className="w-3 h-3" />
                </button>
              ) : (
                <AlertCircle className="w-4 h-4 text-alert-orange" />
              )}
              <h3 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                {panelTitle()}
              </h3>
            </div>

            {leftPanelMode === 'missing' && (
              <>
                {topMissing.length === 0 ? (
                  <p className="text-xs font-mono text-ink-soft">
                    {t('builder.jdMatch.stats.noMissingKeywords')}
                  </p>
                ) : (
                  <>
                    <p className="text-xs text-ink-soft mb-3">
                      {t('builder.jdMatch.stats.missingKeywordsHint')}
                    </p>
                    <KeywordList keywords={topMissing.map((kw) => ({ ...kw, isMatched: false }))} />
                  </>
                )}
              </>
            )}

            {leftPanelMode === 'extracted' && (
              <>
                <p className="text-xs text-ink-soft mb-3">
                  All keywords extracted from the job description.
                </p>
                <KeywordList keywords={allExtracted} showMatchStatus />
              </>
            )}

            {leftPanelMode === 'matched' && (
              <>
                {matchView.matched.length === 0 ? (
                  <p className="text-xs font-mono text-ink-soft">No matched keywords yet.</p>
                ) : (
                  <>
                    <p className="text-xs text-ink-soft mb-3">
                      Keywords from the JD found in your resume.
                    </p>
                    <KeywordList
                      keywords={matchView.matched.map((kw) => ({ ...kw, isMatched: true }))}
                    />
                  </>
                )}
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

function KeywordList({
  keywords,
  showMatchStatus,
}: {
  keywords: TaggedKeyword[];
  showMatchStatus?: boolean;
}) {
  return (
    <ul className="space-y-1.5">
      {keywords.map((kw, i) => (
        <li
          key={`${kw.keyword}-${i}`}
          className={`border px-2 py-1 text-xs font-mono flex items-center justify-between ${
            showMatchStatus && kw.isMatched
              ? 'border-green-400 bg-green-50 text-green-800'
              : 'border-ink bg-white'
          }`}
          title={kw.bucket.replace(/_/g, ' ')}
        >
          <span>{kw.keyword}</span>
          <div className="flex items-center gap-1">
            {kw.bucket === 'required_skills' && (
              <span className="text-[10px] text-alert-red uppercase">req</span>
            )}
            {kw.bucket === 'preferred_skills' && (
              <span className="text-[10px] text-ink-soft uppercase">pref</span>
            )}
            {showMatchStatus && (
              <span
                className={`text-[10px] uppercase ${kw.isMatched ? 'text-green-600' : 'text-steel-grey'}`}
              >
                {kw.isMatched ? '✓' : '–'}
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

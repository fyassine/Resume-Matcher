'use client';

import { useMemo } from 'react';
import { type ResumeData } from '@/components/dashboard/resume-component';
import { segmentTextByKeywords, phraseStems } from '@/lib/utils/keyword-matcher';
import {
  FileUser,
  Briefcase,
  FlaskConical,
  GraduationCap,
  FolderKanban,
  Wrench,
} from 'lucide-react';
import { useTranslations } from '@/lib/i18n';

interface HighlightedResumeViewProps {
  resumeData: ResumeData;
  /** Set of stemmed JD tokens — drives bullet / paragraph highlighting. */
  keywords: Set<string>;
  /**
   * Set of stemmed JD phrases (joined by single space) — drives whole-phrase
   * matching on skill chips. A chip highlights iff its full stemmed phrase
   * matches one of these. Optional so the fallback (no LLM keywords) path
   * still works.
   */
  phraseSet?: Set<string>;
}

/**
 * Display resume content with matching keywords highlighted.
 * Shows all resume sections with visual highlighting of JD matches.
 */
export function HighlightedResumeView({
  resumeData,
  keywords,
  phraseSet,
}: HighlightedResumeViewProps) {
  const { t } = useTranslations();

  // Drop blank/whitespace-only entries so empty lines (e.g. from editing in the
  // builder) never render in the preview (issue #763).
  const visibleTechnicalSkills =
    resumeData.additional?.technicalSkills?.filter(
      (item): item is string => typeof item === 'string' && item.trim() !== ''
    ) ?? [];
  const visibleLanguages =
    resumeData.additional?.languages?.filter(
      (item): item is string => typeof item === 'string' && item.trim() !== ''
    ) ?? [];
  const visibleCertificationsTraining =
    resumeData.additional?.certificationsTraining?.filter(
      (item): item is string => typeof item === 'string' && item.trim() !== ''
    ) ?? [];

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-paper-tint bg-paper-tint">
        <FileUser className="w-4 h-4 text-ink-soft shrink-0" />
        <div className="flex flex-col">
          <h3 className="font-mono text-xs font-bold uppercase text-ink-soft">
            {t('builder.jdMatch.yourResume')}
          </h3>
          <span className="text-[10px] text-steel-grey font-mono leading-tight">
            {t('builder.jdMatch.matchingKeywordsHighlighted')}
          </span>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4 space-y-6">
        {/* Summary */}
        {resumeData.summary && (
          <Section title={t('resume.sections.summary')} icon={<FileUser className="w-4 h-4" />}>
            <p className="text-xs leading-relaxed text-ink-soft">
              <HighlightedText text={resumeData.summary} keywords={keywords} />
            </p>
          </Section>
        )}

        {/* Work Experience */}
        {resumeData.workExperience && resumeData.workExperience.length > 0 && (
          <Section title={t('resume.sections.experience')} icon={<Briefcase className="w-4 h-4" />}>
            {resumeData.workExperience.map((exp) => (
              <div key={exp.id} className="mb-4 last:mb-0">
                <div className="font-semibold text-ink-soft">
                  <HighlightedText text={exp.title || ''} keywords={keywords} />
                  {exp.company && (
                    <span className="text-ink-soft">
                      {t('builder.jdMatch.atSeparator')}
                      <HighlightedText text={exp.company} keywords={keywords} />
                    </span>
                  )}
                </div>
                {exp.years && <div className="text-xs text-steel-grey mb-1">{exp.years}</div>}
                {exp.description && (
                  <ul className="list-disc list-inside space-y-1 text-xs">
                    {exp.description.map((bullet, i) => (
                      <li key={i} className="text-ink-soft">
                        <HighlightedText text={bullet} keywords={keywords} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </Section>
        )}

        {/* Research */}
        {resumeData.research && resumeData.research.length > 0 && (
          <Section
            title={t('resume.sections.research')}
            icon={<FlaskConical className="w-4 h-4" />}
          >
            {resumeData.research.map((exp) => (
              <div key={exp.id} className="mb-4 last:mb-0">
                <div className="font-semibold text-ink-soft">
                  <HighlightedText text={exp.title || ''} keywords={keywords} />
                  {exp.company && (
                    <span className="text-ink-soft">
                      {t('builder.jdMatch.atSeparator')}
                      <HighlightedText text={exp.company} keywords={keywords} />
                    </span>
                  )}
                </div>
                {exp.years && <div className="text-xs text-steel-grey mb-1">{exp.years}</div>}
                {exp.description && (
                  <ul className="list-disc list-inside space-y-1 text-xs">
                    {exp.description.map((bullet, i) => (
                      <li key={i} className="text-ink-soft">
                        <HighlightedText text={bullet} keywords={keywords} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </Section>
        )}

        {/* Education */}
        {resumeData.education && resumeData.education.length > 0 && (
          <Section
            title={t('resume.sections.education')}
            icon={<GraduationCap className="w-4 h-4" />}
          >
            {resumeData.education.map((edu) => (
              <div key={edu.id} className="mb-3 last:mb-0">
                <div className="font-semibold text-ink-soft">
                  <HighlightedText text={edu.degree || ''} keywords={keywords} />
                </div>
                {edu.institution && (
                  <div className="text-sm text-ink-soft">
                    <HighlightedText text={edu.institution} keywords={keywords} />
                  </div>
                )}
                {edu.years && <div className="text-xs text-steel-grey">{edu.years}</div>}
              </div>
            ))}
          </Section>
        )}

        {/* Projects */}
        {resumeData.personalProjects && resumeData.personalProjects.length > 0 && (
          <Section
            title={t('resume.sections.projects')}
            icon={<FolderKanban className="w-4 h-4" />}
          >
            {resumeData.personalProjects.map((proj) => (
              <div key={proj.id} className="mb-4 last:mb-0">
                <div className="font-semibold text-ink-soft">
                  <HighlightedText text={proj.name || ''} keywords={keywords} />
                  {proj.role && (
                    <span className="text-ink-soft font-normal">
                      {' '}
                      {t('builder.jdMatch.roleSeparator')}{' '}
                      <HighlightedText text={proj.role} keywords={keywords} />
                    </span>
                  )}
                </div>
                {proj.years && <div className="text-xs text-steel-grey mb-1">{proj.years}</div>}
                {proj.description && (
                  <ul className="list-disc list-inside space-y-1 text-xs">
                    {proj.description.map((bullet, i) => (
                      <li key={i} className="text-ink-soft">
                        <HighlightedText text={bullet} keywords={keywords} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </Section>
        )}

        {/* Skills */}
        {resumeData.additional && (
          <Section title={t('resume.sections.skills')} icon={<Wrench className="w-4 h-4" />}>
            {visibleTechnicalSkills.length > 0 && (
              <div className="mb-3">
                <div className="text-xs font-mono uppercase text-steel-grey mb-1">
                  {t('resume.additional.technicalSkills')}
                </div>
                <div className="flex flex-wrap gap-1">
                  {visibleTechnicalSkills.map((skill, i) => (
                    <SkillTag key={i} text={skill} phraseSet={phraseSet} />
                  ))}
                </div>
              </div>
            )}

            {visibleLanguages.length > 0 && (
              <div className="mb-3">
                <div className="text-xs font-mono uppercase text-steel-grey mb-1">
                  {t('resume.sections.languages')}
                </div>
                <div className="flex flex-wrap gap-1">
                  {visibleLanguages.map((lang, i) => (
                    <SkillTag key={i} text={lang} phraseSet={phraseSet} />
                  ))}
                </div>
              </div>
            )}

            {visibleCertificationsTraining.length > 0 && (
              <div className="mb-3">
                <div className="text-xs font-mono uppercase text-steel-grey mb-1">
                  {t('resume.sections.certifications')}
                </div>
                <ul className="list-disc list-inside space-y-1 text-sm">
                  {visibleCertificationsTraining.map((cert, i) => (
                    <li key={i} className="text-ink-soft">
                      <HighlightedText text={cert} keywords={keywords} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Section>
        )}
      </div>
    </div>
  );
}

/**
 * Section wrapper component
 */
function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="border border-paper-tint bg-white rounded-none">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-paper-tint bg-paper-tint">
        {icon}
        <span className="font-mono text-xs font-bold uppercase text-ink-soft">{title}</span>
      </div>
      <div className="p-3">{children}</div>
    </div>
  );
}

/**
 * Component to render text with highlighted keywords.
 */
function HighlightedText({ text, keywords }: { text: string; keywords: Set<string> }) {
  const segments = useMemo(() => segmentTextByKeywords(text, keywords), [text, keywords]);

  return (
    <span>
      {segments.map((segment, i) =>
        segment.isMatch ? (
          <mark key={i} className="bg-yellow-300 text-black px-0.5">
            {segment.text}
          </mark>
        ) : (
          <span key={i}>{segment.text}</span>
        )
      )}
    </span>
  );
}

/**
 * Skill tag with whole-phrase stem matching.
 *
 * A chip highlights iff the stemmed form of its label appears as a whole
 * phrase in the JD's stemmed-phrase set. "Graph Neural Networks" only
 * highlights when the JD contains the contiguous sequence
 * `graph neural network` — not when only one of those tokens appears.
 */
function SkillTag({ text, phraseSet }: { text: string; phraseSet?: Set<string> }) {
  const isMatch = phraseSet ? phraseSet.has(phraseStems(text).join(' ')) : false;

  return (
    <span
      className={`inline-block px-2 py-0.5 text-xs ${
        isMatch ? 'bg-yellow-300 text-black font-medium' : 'bg-background text-ink-soft'
      }`}
    >
      {text}
    </span>
  );
}

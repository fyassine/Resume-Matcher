import React from 'react';
import { Mail, Phone, MapPin, Globe, Linkedin, Github, ExternalLink } from 'lucide-react';
import type {
  ResumeData,
  ResumeSectionHeadings,
  SectionMeta,
} from '@/components/dashboard/resume-component';
import type { TemplateType } from '@/lib/types/template-settings';
import {
  getSortedSections,
  getColumnSections,
  resolveSectionColumn,
} from '@/lib/utils/section-helpers';
import { formatDateRange } from '@/lib/utils';
import { DynamicResumeSection } from './dynamic-resume-section';
import { SafeHtml } from './safe-html';
import baseStyles from './styles/_base.module.css';
import styles from './styles/swiss-two-column.module.css';

interface ResumeTwoColumnProps {
  data: ResumeData;
  showContactIcons?: boolean;
  sectionHeadings?: Partial<ResumeSectionHeadings>;
  template?: TemplateType;
  compactProjectLinks?: boolean;
}

/**
 * Swiss Two-Column Resume Template
 *
 * Two-column layout with experience-focused main column (left) and
 * supporting information sidebar (right).
 *
 * Sections render in `sectionMeta` order within whichever column they are
 * assigned to (see TEMPLATE_DEFAULT_COLUMNS in section-helpers). Defaults —
 * Main Column (62%): Summary, Experience, Research, Projects, Hobbies, Custom
 * Sidebar (38%): Education, Skills & Awards. Users can move any section between
 * columns; the Links block is identity-derived and always anchored in the sidebar.
 *
 * Best for technical roles with many projects, optimized for one-page resumes.
 */
export const ResumeTwoColumn: React.FC<ResumeTwoColumnProps> = ({
  data,
  showContactIcons = false,
  sectionHeadings,
  template = 'swiss-two-column',
  compactProjectLinks = false,
}) => {
  const {
    personalInfo,
    summary,
    workExperience,
    research,
    education,
    personalProjects,
    hobbies,
    additional,
  } = data;

  // Drop blank/whitespace-only entries so empty lines (e.g. from editing in the
  // builder) never render in the resume or PDF (issue #763).
  const languages =
    additional?.languages?.filter(
      (item): item is string => typeof item === 'string' && item.trim() !== ''
    ) ?? [];
  const certificationsTraining =
    additional?.certificationsTraining?.filter(
      (item): item is string => typeof item === 'string' && item.trim() !== ''
    ) ?? [];
  const awards =
    additional?.awards?.filter(
      (item): item is string => typeof item === 'string' && item.trim() !== ''
    ) ?? [];

  // Get sorted visible sections
  const sortedSections = getSortedSections(data);

  const headingFallbacks: ResumeSectionHeadings = {
    summary: sectionHeadings?.summary ?? 'Summary',
    experience: sectionHeadings?.experience ?? 'Experience',
    research: sectionHeadings?.research ?? 'Research',
    education: sectionHeadings?.education ?? 'Education',
    projects: sectionHeadings?.projects ?? 'Projects',
    certifications: sectionHeadings?.certifications ?? 'Training & Certifications',
    skills: sectionHeadings?.skills ?? 'Skills',
    languages: sectionHeadings?.languages ?? 'Languages',
    awards: sectionHeadings?.awards ?? 'Awards',
    links: sectionHeadings?.links ?? 'Links',
  };

  // Get section display name from metadata
  const getSectionDisplayName = (sectionKey: string, fallback: string): string => {
    const section = sortedSections.find((s) => s.key === sectionKey);
    return section?.displayName || fallback;
  };

  // Check if a section is visible (sortedSections already excludes hidden ones)
  const isSectionVisible = (sectionKey: string): boolean =>
    sortedSections.some((s) => s.key === sectionKey);

  // Icon mapping for contact types
  const contactIcons: Record<string, React.ReactNode> = {
    Email: <Mail size={12} />,
    Phone: <Phone size={12} />,
    Location: <MapPin size={12} />,
    Website: <Globe size={12} />,
    LinkedIn: <Linkedin size={12} />,
    GitHub: <Github size={12} />,
  };

  // Helper function to render contact details
  const renderContactDetail = (label: string, value?: string, hrefPrefix: string = '') => {
    if (!value) return null;

    let finalHrefPrefix = hrefPrefix;
    if (
      ['Website', 'LinkedIn', 'GitHub'].includes(label) &&
      !value.startsWith('http') &&
      !value.startsWith('//')
    ) {
      finalHrefPrefix = 'https://';
    }

    const href = finalHrefPrefix + value;
    const isLink =
      finalHrefPrefix.startsWith('http') ||
      finalHrefPrefix.startsWith('mailto:') ||
      finalHrefPrefix.startsWith('tel:');

    let displayText = value;
    if (isLink && (label === 'LinkedIn' || label === 'GitHub' || label === 'Website')) {
      displayText = value.replace(/^https?:\/\//, '').replace(/^www\./, '');
    }

    return (
      <span className="inline-flex items-center gap-1">
        {showContactIcons && contactIcons[label]}
        {isLink ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={`${baseStyles['resume-link']} hover:underline`}
          >
            {displayText}
          </a>
        ) : (
          <span>{displayText}</span>
        )}
      </span>
    );
  };

  // Experience and research entries share identical item markup.
  const renderExperienceItem = (exp: NonNullable<typeof workExperience>[number]) => (
    <div key={exp.id} className={baseStyles['resume-item']}>
      <div className={`flex justify-between items-baseline ${baseStyles['resume-row-tight']}`}>
        <div className="flex items-start gap-2 min-w-0">
          <h4 className={`${baseStyles['resume-item-title-sm']} min-w-0`}>{exp.title}</h4>
          {(exp.github || exp.website) && (
            <span className="flex gap-1.5 shrink-0">
              {exp.github && (
                <a
                  href={exp.github.startsWith('http') ? exp.github : `https://${exp.github}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={baseStyles['resume-link-pill']}
                >
                  <Github size={9} />
                  {exp.github
                    .replace(/^https?:\/\//, '')
                    .replace(/^www\./, '')
                    .replace(/\/$/, '')}
                </a>
              )}
              {exp.website && (
                <a
                  href={exp.website.startsWith('http') ? exp.website : `https://${exp.website}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={baseStyles['resume-link-pill']}
                >
                  <ExternalLink size={9} />
                  {exp.website
                    .replace(/^https?:\/\//, '')
                    .replace(/^www\./, '')
                    .replace(/\/$/, '')}
                </a>
              )}
            </span>
          )}
        </div>
        {exp.years && (
          <span className={`${baseStyles['resume-date']} ml-2 shrink-0`}>
            {formatDateRange(exp.years)}
          </span>
        )}
      </div>

      <div
        className={`flex justify-between items-center ${baseStyles['resume-row-tight']} ${baseStyles['resume-item-subtitle-sm']}`}
      >
        <span>
          {exp.company}
          {exp.location && <> • {exp.location}</>}
        </span>
      </div>

      {exp.description && exp.description.length > 0 && (
        <ul className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-xs']}`}>
          {exp.description.map((desc, index) => (
            <li key={index} className="flex">
              <span className="mr-1.5 flex-shrink-0">•&nbsp;</span>
              <span>
                <SafeHtml html={desc} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  // Render a single section's content. Title size adapts to the column the
  // section is assigned to (regular in the main column, compact in the sidebar).
  const renderSection = (section: SectionMeta): React.ReactNode => {
    const col = resolveSectionColumn(section, template);
    const titleClass =
      col === 'sidebar'
        ? baseStyles['resume-section-title-sm']
        : baseStyles['resume-section-title'];

    if (!section.isDefault) {
      return <DynamicResumeSection key={section.id} sectionMeta={section} resumeData={data} />;
    }

    switch (section.key) {
      case 'summary': {
        const hasMotivation =
          personalInfo?.targetJobTitle && personalInfo?.targetCompany && personalInfo?.motivation;
        if (!summary && !hasMotivation) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={titleClass}>
              {getSectionDisplayName('summary', headingFallbacks.summary)}
            </h3>
            {summary && <p className={`text-justify ${baseStyles['resume-text-sm']}`}>{summary}</p>}
            {hasMotivation && (
              <p
                className={`text-justify ${baseStyles['resume-text-sm']} ${summary ? 'mt-1' : ''}`}
              >
                Seeking a {personalInfo.targetJobTitle} role at {personalInfo.targetCompany} to{' '}
                {personalInfo.motivation}.
              </p>
            )}
          </div>
        );
      }

      case 'workExperience':
        if (!workExperience || workExperience.length === 0) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={titleClass}>
              {getSectionDisplayName('workExperience', headingFallbacks.experience)}
            </h3>
            <div className={baseStyles['resume-items']}>
              {workExperience.map((exp) => renderExperienceItem(exp))}
            </div>
          </div>
        );

      case 'research':
        if (!research || research.length === 0) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={titleClass}>
              {getSectionDisplayName('research', headingFallbacks.research)}
            </h3>
            <div className={baseStyles['resume-items']}>
              {research.map((exp) => renderExperienceItem(exp))}
            </div>
          </div>
        );

      case 'personalProjects':
        if (!personalProjects || personalProjects.length === 0) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={titleClass}>
              {getSectionDisplayName('personalProjects', headingFallbacks.projects)}
            </h3>
            <div className={baseStyles['resume-items']}>
              {personalProjects.map((project) => {
                // The project name is always the hyperlink — GitHub takes
                // priority (GitHub icon), else the website (globe).
                const githubHref = project.github
                  ? project.github.startsWith('http')
                    ? project.github
                    : `https://${project.github}`
                  : null;
                const websiteHref = project.website
                  ? project.website.startsWith('http')
                    ? project.website
                    : `https://${project.website}`
                  : null;
                const projectHref = githubHref ?? websiteHref;
                const LinkIcon = githubHref ? Github : Globe;
                const title = projectHref ? (
                  <a
                    href={projectHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={baseStyles['resume-link']}
                  >
                    <LinkIcon size={9} className="inline-block align-[-0.125em] mr-1 shrink-0" />
                    {project.name}
                  </a>
                ) : (
                  project.name
                );

                // Compact mode: show only the hyperlinked title.
                if (compactProjectLinks) {
                  return (
                    <div key={project.id} className={baseStyles['resume-item']}>
                      <h4 className={baseStyles['resume-item-title-sm']}>{title}</h4>
                    </div>
                  );
                }

                // Default: hyperlinked title with the date range on the right,
                // plus role and description, mirroring experience entries.
                return (
                  <div key={project.id} className={baseStyles['resume-item']}>
                    <div
                      className={`flex justify-between items-baseline ${baseStyles['resume-row-tight']}`}
                    >
                      <h4 className={baseStyles['resume-item-title-sm']}>{title}</h4>
                      {project.years && (
                        <span className={`${baseStyles['resume-date']} ml-2`}>
                          {formatDateRange(project.years)}
                        </span>
                      )}
                    </div>
                    {project.role && (
                      <div
                        className={`${baseStyles['resume-row-tight']} ${baseStyles['resume-item-subtitle-sm']}`}
                      >
                        <span>{project.role}</span>
                      </div>
                    )}
                    {project.description && project.description.length > 0 && (
                      <ul
                        className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-xs']}`}
                      >
                        {project.description.map((desc, index) => (
                          <li key={index} className="flex">
                            <span className="mr-1.5 flex-shrink-0">•&nbsp;</span>
                            <span>
                              <SafeHtml html={desc} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );

      case 'education':
        if (!education || education.length === 0) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={titleClass}>
              {getSectionDisplayName('education', headingFallbacks.education)}
            </h3>
            <div className={baseStyles['resume-stack']}>
              {education.map((edu) => (
                <div key={edu.id}>
                  <h4
                    className={`${baseStyles['resume-item-title-sm']} ${baseStyles['sidebar-text-wrap']}`}
                  >
                    {edu.institution}
                    {edu.years && (
                      <span
                        className={`font-normal ${baseStyles['resume-date']} ${baseStyles['text-muted']}`}
                      >
                        {' '}
                        | {formatDateRange(edu.years)}
                      </span>
                    )}
                  </h4>
                  <p className={baseStyles['resume-item-subtitle-sm']}>{edu.degree}</p>
                  {edu.description && (
                    <SafeHtml
                      as="div"
                      html={edu.description}
                      className={`${baseStyles['resume-text-xs']} ${baseStyles['resume-meta']}`}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        );

      case 'additional': {
        const hasSkills = !!additional?.technicalSkills?.length;
        if (!hasSkills) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={titleClass}>{headingFallbacks.skills}</h3>
            <div className="flex flex-wrap gap-1">
              {additional!.technicalSkills!.map((skill, index) => (
                <span key={index} className={baseStyles['resume-skill-pill']}>
                  <SafeHtml html={skill} />
                </span>
              ))}
            </div>
          </div>
        );
      }

      case 'hobbies':
        if (!hobbies || hobbies.length === 0) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={titleClass}>{getSectionDisplayName('hobbies', 'Hobbies')}</h3>
            <div className={baseStyles['resume-items']}>
              {hobbies.map((hobby) => (
                <div key={hobby.id} className={baseStyles['resume-item']}>
                  <div className={`flex items-baseline gap-2 ${baseStyles['resume-row-tight']}`}>
                    <h4 className={baseStyles['resume-item-title-sm']}>{hobby.name}</h4>
                    {hobby.years && (
                      <span className={baseStyles['resume-date']}>
                        · {formatDateRange(hobby.years)}
                      </span>
                    )}
                  </div>
                  {hobby.where && (
                    <div
                      className={`${baseStyles['resume-row-tight']} ${baseStyles['resume-item-subtitle-sm']}`}
                    >
                      <span>{hobby.where}</span>
                    </div>
                  )}
                  {hobby.description && hobby.description.length > 0 && (
                    <ul
                      className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-xs']}`}
                    >
                      {hobby.description.map((desc, index) => (
                        <li key={index} className="flex">
                          <span className="mr-1.5 flex-shrink-0">•&nbsp;</span>
                          <span>
                            <SafeHtml html={desc} />
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <>
      {/* Header Section */}
      {personalInfo && (
        <header
          className={`${baseStyles['resume-header']} border-b`}
          style={{
            borderColor: 'var(--resume-border-primary)',
            display: 'flex',
            alignItems: 'center',
            gap: '32px',
          }}
        >
          {/* Profile Photo */}
          {personalInfo.photoUrl && (
            <div
              style={{
                flexShrink: 0,
                padding: '2px',
                background: '#FFFFFF',
                border: '1px solid var(--resume-border-primary)',
                boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                borderRadius: '2px',
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={personalInfo.photoUrl}
                alt="Profile"
                width={110}
                height={110}
                style={{
                  display: 'block',
                  width: '110px',
                  height: '110px',
                  objectFit: 'cover',
                  objectPosition: 'center top',
                  borderRadius: '1px',
                }}
              />
            </div>
          )}

          {/* Text block */}
          <div style={{ flex: 1, textAlign: personalInfo.photoUrl ? 'left' : 'center' }}>
            {/* Name */}
            {personalInfo.name && (
              <h1 className={`${baseStyles['resume-name']} tracking-tight uppercase mb-1`}>
                {personalInfo.name}
              </h1>
            )}

            {/* Title */}
            {personalInfo.targetJobTitle && (
              <h2
                className={`${baseStyles['resume-title']} ${baseStyles['resume-meta']} tracking-wide uppercase mb-3`}
              >
                {personalInfo.targetJobTitle}
              </h2>
            )}

            {/* Contact */}
            <div
              className={`flex flex-wrap gap-x-1 gap-y-1 ${baseStyles['resume-meta']}`}
              style={{ justifyContent: personalInfo.photoUrl ? 'flex-start' : 'center' }}
            >
              {personalInfo.email && renderContactDetail('Email', personalInfo.email, 'mailto:')}
              {personalInfo.phone && (
                <>
                  <span className={baseStyles['text-muted']}>,</span>
                  {renderContactDetail('Phone', personalInfo.phone, 'tel:')}
                </>
              )}
              {personalInfo.location && (
                <>
                  <span className={baseStyles['text-muted']}>,</span>
                  {renderContactDetail('Location', personalInfo.location)}
                </>
              )}
              {personalInfo.website && (
                <>
                  <span className={baseStyles['text-muted']}>,</span>
                  {renderContactDetail('Website', personalInfo.website)}
                </>
              )}
              {personalInfo.linkedin && (
                <>
                  <span className={baseStyles['text-muted']}>,</span>
                  {renderContactDetail('LinkedIn', personalInfo.linkedin)}
                </>
              )}
              {personalInfo.github && (
                <>
                  <span className={baseStyles['text-muted']}>,</span>
                  {renderContactDetail('GitHub', personalInfo.github)}
                </>
              )}
            </div>
          </div>
        </header>
      )}

      {/* Two Column Layout - sections render in order within their assigned column */}
      <div className={styles.grid}>
        {/* Main Column - Left */}
        <div className={styles.mainColumn}>
          {getColumnSections(data, template, 'main').map(renderSection)}

          {/* Certifications/Training */}
          {isSectionVisible('additional') && certificationsTraining.length > 0 && (
            <div className={baseStyles['resume-section']}>
              <h3 className={baseStyles['resume-section-title']}>
                {headingFallbacks.certifications}
              </h3>
              <ul className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-xs']}`}>
                {certificationsTraining.map((cert, index) => (
                  <li key={index} className="flex">
                    <span className="mr-1.5 flex-shrink-0">•&nbsp;</span>
                    <span>{cert}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Sidebar Column - Right */}
        <div className={styles.sidebarColumn}>
          {getColumnSections(data, template, 'sidebar').map(renderSection)}

          {/* Languages Section */}
          {isSectionVisible('additional') && languages.length > 0 && (
            <div className={baseStyles['resume-section']}>
              <h3 className={baseStyles['resume-section-title-sm']}>
                {headingFallbacks.languages}
              </h3>
              <p className={baseStyles['resume-text-xs']}>{languages.join(' • ')}</p>
            </div>
          )}

          {/* Awards Section */}
          {isSectionVisible('additional') && awards.length > 0 && (
            <div className={baseStyles['resume-section']}>
              <h3 className={baseStyles['resume-section-title-sm']}>{headingFallbacks.awards}</h3>
              <ul className={baseStyles['resume-list']}>
                {awards.map((award, index) => (
                  <li key={index} className={baseStyles['resume-text-xs']}>
                    {award}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Links - identity-derived, always anchored in the sidebar */}
          {personalInfo &&
            (personalInfo.website || personalInfo.linkedin || personalInfo.github) && (
              <div className={baseStyles['resume-section']}>
                <h3 className={baseStyles['resume-section-title-sm']}>{headingFallbacks.links}</h3>
                <div
                  className={`${baseStyles['resume-stack-tight']} ${baseStyles['resume-meta-sm']}`}
                >
                  {personalInfo.linkedin && (
                    <div>{renderContactDetail('LinkedIn', personalInfo.linkedin)}</div>
                  )}
                  {personalInfo.github && (
                    <div>{renderContactDetail('GitHub', personalInfo.github)}</div>
                  )}
                  {personalInfo.website && (
                    <div>{renderContactDetail('Website', personalInfo.website)}</div>
                  )}
                </div>
              </div>
            )}
        </div>
      </div>
    </>
  );
};

export default ResumeTwoColumn;

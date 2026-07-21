import React from 'react';
import { Mail, Phone, MapPin, Globe, Linkedin, Github, ExternalLink } from 'lucide-react';
import type {
  ResumeData,
  ResumeSectionHeadings,
  SectionMeta,
} from '@/components/dashboard/resume-component';
import {
  getSortedSections,
  getColumnSections,
  resolveSectionColumn,
} from '@/lib/utils/section-helpers';
import { formatDateRange } from '@/lib/utils';
import { parseLanguage } from '@/lib/utils/languages';
import { DynamicResumeSection } from './dynamic-resume-section';
import { SafeHtml } from './safe-html';
import baseStyles from './styles/_base.module.css';
import styles from './styles/modern-sidebar.module.css';
import {
  columnCssVars,
  type ColumnFormatting,
  type TemplateType,
} from '@/lib/types/template-settings';

interface ResumeModernSidebarProps {
  data: ResumeData;
  showContactIcons?: boolean;
  /** Show the profile photo. Hide for stronger ATS / US-market compatibility. */
  showPhoto?: boolean;
  sectionHeadings?: Partial<ResumeSectionHeadings>;
  compactProjectLinks?: boolean;
  /** Sidebar (right column) spacing/font overrides. */
  sidebar?: ColumnFormatting;
  /** Compact mode multiplier flag (shared with the main column). */
  compactMode?: boolean;
  /**
   * ATS variant: render the identity sidebar first in source order (so the
   * tagged PDF's logical reading order leads with name/title/contact), render
   * skills as comma-separated text instead of pills, and flatten dividers. The
   * visual two-column layout is preserved via explicit grid placement.
   */
  atsMode?: boolean;
  template?: TemplateType;
}

/**
 * Modern Sidebar Resume Template
 *
 * Two-column layout adapted from the Compact Sidebar template, but with the
 * candidate's identity relocated into the right sidebar (no top header).
 *
 * Sections render in `sectionMeta` order within their assigned column (see
 * TEMPLATE_DEFAULT_COLUMNS in section-helpers). Defaults — Main Column (60%):
 * Summary, Experience, Research, Education, Projects, Custom; Sidebar (40%):
 * identity profile block (always first) followed by Skills & Awards, Hobbies.
 * Users can move any section between columns.
 *
 * ATS-friendly: every section renders as plain, extractable text.
 */
export const ResumeModernSidebar: React.FC<ResumeModernSidebarProps> = ({
  data,
  showContactIcons = false,
  showPhoto = true,
  sectionHeadings,
  compactProjectLinks = false,
  sidebar,
  compactMode = false,
  atsMode = false,
  template = 'modern-sidebar',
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

  const sortedSections = getSortedSections(data);

  // Sidebar column overrides cascade onto the right column only; the main column
  // keeps inheriting the body-level vars. Absent overrides → no scoped style.
  const sidebarStyle = sidebar
    ? columnCssVars(
        sidebar.spacing,
        sidebar.fontSize.base,
        sidebar.fontSize.headerScale,
        compactMode
      )
    : undefined;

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

  const getSectionDisplayName = (sectionKey: string, fallback: string): string => {
    const section = sortedSections.find((s) => s.key === sectionKey);
    return section?.displayName || fallback;
  };

  // Categorized skills (rendered as inline labels); fall back to the flat list.
  const skillCategories = (additional?.skillCategories ?? []).filter((c) => c.skills.length > 0);
  const hasSkillCategories = skillCategories.length > 0;

  const contactIcons: Record<string, React.ReactNode> = {
    Email: <Mail size={12} />,
    Phone: <Phone size={12} />,
    Location: <MapPin size={12} />,
    Website: <Globe size={12} />,
    LinkedIn: <Linkedin size={12} />,
    GitHub: <Github size={12} />,
  };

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

  // Experience and research entries share identical full-detail item markup.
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
              <span className="mr-1.5 flex-shrink-0">• </span>
              <span>
                <SafeHtml html={desc} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  // Render a single section. Title size adapts to the assigned column
  // (regular in the main column, compact in the sidebar).
  const renderSection = (section: SectionMeta): React.ReactNode => {
    const col = resolveSectionColumn(section, template);
    const titleClass =
      col === 'sidebar'
        ? baseStyles['resume-section-title-sm']
        : baseStyles['resume-section-title'];

    if (!section.isDefault) {
      const textClass =
        col === 'sidebar' ? baseStyles['resume-text-xs'] : baseStyles['resume-text-sm'];
      return (
        <DynamicResumeSection
          key={section.id}
          sectionMeta={section}
          resumeData={data}
          titleClass={titleClass}
          textClass={textClass}
        />
      );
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

      case 'education':
        if (!education || education.length === 0) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={titleClass}>
              {getSectionDisplayName('education', headingFallbacks.education)}
            </h3>
            <div className={baseStyles['resume-items']}>
              {education.map((edu) => (
                <div key={edu.id} className={baseStyles['resume-item']}>
                  <div
                    className={`flex justify-between items-baseline ${baseStyles['resume-row-tight']}`}
                  >
                    <h4 className={`${baseStyles['resume-item-title-sm']} min-w-0`}>
                      {edu.institution}
                    </h4>
                    {edu.years && (
                      <span className={`${baseStyles['resume-date']} ml-2 shrink-0`}>
                        {formatDateRange(edu.years)}
                      </span>
                    )}
                  </div>
                  {edu.degree && (
                    <div
                      className={`${baseStyles['resume-row-tight']} ${baseStyles['resume-item-subtitle-sm']}`}
                    >
                      <span>{edu.degree}</span>
                    </div>
                  )}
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
                    <LinkIcon size={10} className="inline-block align-[-0.125em] mr-1 shrink-0" />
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
                      <h4 className={`${baseStyles['resume-item-title-sm']} min-w-0`}>{title}</h4>
                      {project.years && (
                        <span className={`${baseStyles['resume-date']} ml-2 shrink-0`}>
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
                            <span className="mr-1.5 flex-shrink-0">• </span>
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

      case 'additional': {
        const hasSkills = hasSkillCategories || !!additional?.technicalSkills?.length;
        const hasLanguages = !!additional?.languages?.length;
        const hasCerts = !!additional?.certificationsTraining?.length;
        const hasAwards = !!additional?.awards?.length;
        if (!hasSkills && !hasLanguages && !hasCerts && !hasAwards) return null;
        return (
          <React.Fragment key={section.id}>
            {/* Skills - categorized inline labels (flat fallback) */}
            {hasSkills &&
              (hasSkillCategories ? (
                <div className={baseStyles['resume-section']}>
                  <h3 className={titleClass}>{headingFallbacks.skills}</h3>
                  <div className={baseStyles['resume-stack-tight']}>
                    {skillCategories.map((category, index) => (
                      <p key={index} className={baseStyles['resume-text-xs']}>
                        {category.name && (
                          <span className={styles.skillCategoryLabel}>
                            <SafeHtml html={category.name} />:{' '}
                          </span>
                        )}
                        <SafeHtml html={category.skills.join(', ')} />
                      </p>
                    ))}
                  </div>
                </div>
              ) : (
                <div className={baseStyles['resume-section']}>
                  <h3 className={titleClass}>{headingFallbacks.skills}</h3>
                  {atsMode ? (
                    <p className={baseStyles['resume-text-xs']}>
                      <SafeHtml html={additional!.technicalSkills!.join(', ')} />
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1">
                      {additional!.technicalSkills!.map((skill, index) => (
                        <span key={index} className={baseStyles['resume-skill-pill']}>
                          <SafeHtml html={skill} />
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}

            {/* Languages - name + proficiency */}
            {hasLanguages && (
              <div className={baseStyles['resume-section']}>
                <h3 className={titleClass}>{headingFallbacks.languages}</h3>
                <div className={baseStyles['resume-stack-tight']}>
                  {additional!.languages!.map((entry, index) => {
                    const { name, proficiency } = parseLanguage(entry);
                    return (
                      <div key={index} className={baseStyles['resume-text-xs']}>
                        <SafeHtml html={name} as="span" />
                        {proficiency && (
                          <>
                            {': '}
                            <SafeHtml html={proficiency} as="span" />
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Certifications / Training */}
            {hasCerts && (
              <div className={baseStyles['resume-section']}>
                <h3 className={titleClass}>{headingFallbacks.certifications}</h3>
                <ul className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-xs']}`}>
                  {additional!.certificationsTraining!.map((cert, index) => (
                    <li key={index} className="flex">
                      <span className="mr-1.5 flex-shrink-0">• </span>
                      <SafeHtml html={cert} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Awards */}
            {hasAwards && (
              <div className={baseStyles['resume-section']}>
                <h3 className={titleClass}>{headingFallbacks.awards}</h3>
                <ul className={baseStyles['resume-list']}>
                  {additional!.awards!.map((award, index) => (
                    <li key={index} className={baseStyles['resume-text-xs']}>
                      <SafeHtml html={award} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </React.Fragment>
        );
      }

      case 'hobbies':
        if (!hobbies || hobbies.length === 0) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={titleClass}>{getSectionDisplayName('hobbies', 'Hobbies')}</h3>
            <div className={baseStyles['resume-stack']}>
              {hobbies.map((hobby) => (
                <div key={hobby.id}>
                  <h4
                    className={`${baseStyles['resume-item-title-sm']} ${baseStyles['sidebar-text-wrap']}`}
                  >
                    {hobby.name}
                    {hobby.years && (
                      <span
                        className={`font-normal ${baseStyles['resume-date']} ${baseStyles['text-muted']}`}
                      >
                        {' '}
                        | {formatDateRange(hobby.years)}
                      </span>
                    )}
                  </h4>
                  {hobby.where && (
                    <p className={baseStyles['resume-item-subtitle-sm']}>{hobby.where}</p>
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

  // Main Column - Left
  const mainColumn = (
    <div className={styles.mainColumn}>
      {getColumnSections(data, template, 'main').map(renderSection)}
    </div>
  );

  // Sidebar Column - Right (identity profile block + assigned sections)
  const sidebarColumn = (
    <div className={styles.sidebarColumn} style={sidebarStyle}>
      {/* Profile block — name, title, photo, contacts */}
      {personalInfo && (
        <div className={styles.profileBlock}>
          {personalInfo.name && (
            <h1 className={`${baseStyles['resume-name']} tracking-tight uppercase`}>
              {personalInfo.name}
            </h1>
          )}

          {personalInfo.targetJobTitle && (
            <h2
              className={`${baseStyles['resume-title']} ${baseStyles['resume-meta']} tracking-wide uppercase`}
            >
              {personalInfo.targetJobTitle}
            </h2>
          )}

          {/* Profile Photo - 80% of sidebar width, portrait 3:4 */}
          {showPhoto && personalInfo.photoUrl && (
            <div
              style={{
                width: '80%',
                margin: '0 auto',
                marginBottom: '4px',
                padding: '2px',
                background: '#FFFFFF',
                border: '1px solid var(--resume-border-primary)',
                boxShadow: '0 1px 2px rgba(0,0,0,0.08)',
                borderRadius: '2px',
                boxSizing: 'border-box',
              }}
            >
              {/* Render at the photo's natural aspect ratio (no forced crop).
                      `object-fit`/`aspect-ratio` on a replaced <img> are
                      unreliable in WebKit (Safari / macOS Preview) and in
                      Chromium's print/PDF path — both zoom into a cropped strip.
                      A plain width:100% / height:auto image renders identically
                      everywhere. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={personalInfo.photoUrl}
                alt="Profile"
                style={{
                  display: 'block',
                  width: '100%',
                  height: 'auto',
                  borderRadius: '1px',
                }}
              />
            </div>
          )}

          {/* Contact details - stacked vertical list */}
          <div className={`${styles.contactList} ${baseStyles['resume-meta']}`}>
            {personalInfo.email && renderContactDetail('Email', personalInfo.email, 'mailto:')}
            {personalInfo.phone && renderContactDetail('Phone', personalInfo.phone, 'tel:')}
            {personalInfo.location && renderContactDetail('Location', personalInfo.location)}
            {personalInfo.website && renderContactDetail('Website', personalInfo.website)}
            {personalInfo.linkedin && renderContactDetail('LinkedIn', personalInfo.linkedin)}
            {personalInfo.github && renderContactDetail('GitHub', personalInfo.github)}
          </div>
        </div>
      )}

      {getColumnSections(data, template, 'sidebar').map(renderSection)}
    </div>
  );

  // The tagged PDF's logical reading order follows source order, so the ATS
  // variant emits the identity sidebar first; `.gridAts` pins each column to its
  // visual cell so the two-column layout looks identical to the default grid.
  return (
    <>
      <div className={atsMode ? styles.gridAts : styles.grid}>
        {atsMode ? (
          <>
            {sidebarColumn}
            {mainColumn}
          </>
        ) : (
          <>
            {mainColumn}
            {sidebarColumn}
          </>
        )}
      </div>
    </>
  );
};

export default ResumeModernSidebar;

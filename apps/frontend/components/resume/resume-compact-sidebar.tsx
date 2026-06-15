import React from 'react';
import { Mail, Phone, MapPin, Globe, Linkedin, Github, ExternalLink } from 'lucide-react';
import type { ResumeData, ResumeSectionHeadings } from '@/components/dashboard/resume-component';
import { getSortedSections, getSectionMeta } from '@/lib/utils/section-helpers';
import { formatDateRange } from '@/lib/utils';
import { parseLanguage } from '@/lib/utils/languages';
import { DynamicResumeSection } from './dynamic-resume-section';
import { SafeHtml } from './safe-html';
import baseStyles from './styles/_base.module.css';
import styles from './styles/compact-sidebar.module.css';

interface ResumeCompactSidebarProps {
  data: ResumeData;
  showContactIcons?: boolean;
  sectionHeadings?: Partial<ResumeSectionHeadings>;
}

/**
 * Compact Sidebar Resume Template
 *
 * Two-column layout adapted from the Swiss two-column template.
 *
 * Main Column (60%): Summary, Experience, Education, Certifications/Training, Custom Sections
 * Sidebar (40%): Skills (categorized), Languages (stacked), Projects (compact), Awards, Hobbies, Links
 *
 * ATS-friendly: every section renders as plain, extractable text.
 */
export const ResumeCompactSidebar: React.FC<ResumeCompactSidebarProps> = ({
  data,
  showContactIcons = false,
  sectionHeadings,
}) => {
  const {
    personalInfo,
    summary,
    workExperience,
    education,
    personalProjects,
    hobbies,
    additional,
  } = data;

  const sortedSections = getSortedSections(data);
  const allSections = getSectionMeta(data);

  const headingFallbacks: ResumeSectionHeadings = {
    summary: sectionHeadings?.summary ?? 'Summary',
    experience: sectionHeadings?.experience ?? 'Experience',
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

  const isSectionVisible = (sectionKey: string): boolean => {
    const section = allSections.find((s) => s.key === sectionKey);
    return section?.isVisible ?? true;
  };

  const customSections = sortedSections.filter((s) => !s.isDefault);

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
            {personalInfo.name && (
              <h1 className={`${baseStyles['resume-name']} tracking-tight uppercase mb-1`}>
                {personalInfo.name}
              </h1>
            )}

            {personalInfo.targetJobTitle && (
              <h2
                className={`${baseStyles['resume-title']} ${baseStyles['resume-meta']} tracking-wide uppercase mb-3`}
              >
                {personalInfo.targetJobTitle}
              </h2>
            )}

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

      {/* Two Column Layout */}
      <div className={styles.grid}>
        {/* Main Column - Left */}
        <div className={styles.mainColumn}>
          {/* Summary Section */}
          {isSectionVisible('summary') &&
            (() => {
              const hasMotivation =
                personalInfo?.targetJobTitle &&
                personalInfo?.targetCompany &&
                personalInfo?.motivation;
              if (!summary && !hasMotivation) return null;
              return (
                <div className={baseStyles['resume-section']}>
                  <h3 className={baseStyles['resume-section-title']}>
                    {getSectionDisplayName('summary', headingFallbacks.summary)}
                  </h3>
                  {summary && (
                    <p className={`text-justify ${baseStyles['resume-text-sm']}`}>{summary}</p>
                  )}
                  {hasMotivation && (
                    <p
                      className={`text-justify ${baseStyles['resume-text-sm']} ${summary ? 'mt-1' : ''}`}
                    >
                      Seeking a {personalInfo.targetJobTitle} role at {personalInfo.targetCompany}{' '}
                      to {personalInfo.motivation}.
                    </p>
                  )}
                </div>
              );
            })()}

          {/* Experience Section */}
          {isSectionVisible('workExperience') && workExperience && workExperience.length > 0 && (
            <div className={baseStyles['resume-section']}>
              <h3 className={baseStyles['resume-section-title']}>
                {getSectionDisplayName('workExperience', headingFallbacks.experience)}
              </h3>
              <div className={baseStyles['resume-items']}>
                {workExperience.map((exp) => (
                  <div key={exp.id} className={baseStyles['resume-item']}>
                    <div
                      className={`flex justify-between items-baseline ${baseStyles['resume-row-tight']}`}
                    >
                      <div className="flex items-start gap-2 min-w-0">
                        <h4 className={`${baseStyles['resume-item-title-sm']} min-w-0`}>
                          {exp.title}
                        </h4>
                        {(exp.github || exp.website) && (
                          <span className="flex gap-1.5 shrink-0">
                            {exp.github && (
                              <a
                                href={
                                  exp.github.startsWith('http')
                                    ? exp.github
                                    : `https://${exp.github}`
                                }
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
                                href={
                                  exp.website.startsWith('http')
                                    ? exp.website
                                    : `https://${exp.website}`
                                }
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
                      <ul
                        className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-xs']}`}
                      >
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
                ))}
              </div>
            </div>
          )}

          {/* Education Section - main column, full detail */}
          {isSectionVisible('education') && education && education.length > 0 && (
            <div className={baseStyles['resume-section']}>
              <h3 className={baseStyles['resume-section-title']}>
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
                      <p className={`${baseStyles['resume-text-xs']} ${baseStyles['resume-meta']}`}>
                        {edu.description}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Certifications/Training - Main column */}
          {isSectionVisible('additional') &&
            additional?.certificationsTraining &&
            additional.certificationsTraining.length > 0 && (
              <div className={baseStyles['resume-section']}>
                <h3 className={baseStyles['resume-section-title']}>
                  {headingFallbacks.certifications}
                </h3>
                <ul className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-xs']}`}>
                  {additional.certificationsTraining.map((cert, index) => (
                    <li key={index} className="flex">
                      <span className="mr-1.5 flex-shrink-0">•&nbsp;</span>
                      <SafeHtml html={cert} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

          {/* Custom Sections - Main column */}
          {customSections.map((section) => (
            <DynamicResumeSection key={section.id} sectionMeta={section} resumeData={data} />
          ))}
        </div>

        {/* Sidebar Column - Right */}
        <div className={styles.sidebarColumn}>
          {/* Skills Section - categorized inline labels (flat fallback) */}
          {isSectionVisible('additional') &&
            (hasSkillCategories ? (
              <div className={baseStyles['resume-section']}>
                <h3 className={baseStyles['resume-section-title-sm']}>{headingFallbacks.skills}</h3>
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
              additional?.technicalSkills &&
              additional.technicalSkills.length > 0 && (
                <div className={baseStyles['resume-section']}>
                  <h3 className={baseStyles['resume-section-title-sm']}>
                    {headingFallbacks.skills}
                  </h3>
                  <div className="flex flex-wrap gap-1">
                    {additional.technicalSkills.map((skill, index) => (
                      <span key={index} className={baseStyles['resume-skill-pill']}>
                        <SafeHtml html={skill} />
                      </span>
                    ))}
                  </div>
                </div>
              )
            ))}

          {/* Languages Section - stacked name + proficiency */}
          {isSectionVisible('additional') &&
            additional?.languages &&
            additional.languages.length > 0 && (
              <div className={baseStyles['resume-section']}>
                <h3 className={baseStyles['resume-section-title-sm']}>
                  {headingFallbacks.languages}
                </h3>
                <div className={baseStyles['resume-stack-tight']}>
                  {additional.languages.map((entry, index) => {
                    const { name, proficiency } = parseLanguage(entry);
                    return (
                      <div
                        key={index}
                        className={`${styles.languageRow} ${baseStyles['resume-text-xs']}`}
                      >
                        <span className={styles.languageName}>{name}</span>
                        {proficiency && (
                          <span
                            className={`${styles.languageProficiency} ${baseStyles['text-muted']}`}
                          >
                            {proficiency}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

          {/* Projects Section - compact: name + link only */}
          {isSectionVisible('personalProjects') &&
            personalProjects &&
            personalProjects.length > 0 && (
              <div className={baseStyles['resume-section']}>
                <h3 className={baseStyles['resume-section-title-sm']}>
                  {getSectionDisplayName('personalProjects', headingFallbacks.projects)}
                </h3>
                <div className={baseStyles['resume-stack']}>
                  {personalProjects.map((project) => (
                    <div key={project.id}>
                      <h4
                        className={`${baseStyles['resume-item-title-sm']} ${baseStyles['sidebar-text-wrap']}`}
                      >
                        {project.name}
                      </h4>
                      {(project.github || project.website) && (
                        <div className="flex flex-wrap gap-1 mt-0.5">
                          {project.github && (
                            <a
                              href={
                                project.github.startsWith('http')
                                  ? project.github
                                  : `https://${project.github}`
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className={baseStyles['resume-link-pill']}
                            >
                              <Github size={9} />
                              {project.github
                                .replace(/^https?:\/\//, '')
                                .replace(/^www\./, '')
                                .replace(/\/$/, '')}
                            </a>
                          )}
                          {project.website && (
                            <a
                              href={
                                project.website.startsWith('http')
                                  ? project.website
                                  : `https://${project.website}`
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className={baseStyles['resume-link-pill']}
                            >
                              <ExternalLink size={9} />
                              {project.website
                                .replace(/^https?:\/\//, '')
                                .replace(/^www\./, '')
                                .replace(/\/$/, '')}
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}

          {/* Awards Section */}
          {isSectionVisible('additional') && additional?.awards && additional.awards.length > 0 && (
            <div className={baseStyles['resume-section']}>
              <h3 className={baseStyles['resume-section-title-sm']}>{headingFallbacks.awards}</h3>
              <ul className={baseStyles['resume-list']}>
                {additional.awards.map((award, index) => (
                  <li key={index} className={baseStyles['resume-text-xs']}>
                    <SafeHtml html={award} />
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Hobbies Section - compact: name + years, location beneath */}
          {isSectionVisible('hobbies') && hobbies && hobbies.length > 0 && (
            <div className={baseStyles['resume-section']}>
              <h3 className={baseStyles['resume-section-title-sm']}>
                {getSectionDisplayName('hobbies', 'Hobbies')}
              </h3>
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
          )}

          {/* Links already appear in the header contact line — no sidebar Links section. */}
        </div>
      </div>
    </>
  );
};

export default ResumeCompactSidebar;

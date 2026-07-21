import React from 'react';
import { Mail, Phone, MapPin, Globe, Linkedin, Github, ExternalLink } from 'lucide-react';
import type {
  ResumeData,
  SectionMeta,
  AdditionalSectionLabels,
} from '@/components/dashboard/resume-component';
import { getSortedSections } from '@/lib/utils/section-helpers';
import { formatDateRange } from '@/lib/utils';
import { DynamicResumeSection } from './dynamic-resume-section';
import { SafeHtml } from './safe-html';
import baseStyles from './styles/_base.module.css';
import styles from './styles/swiss-single.module.css';

interface ResumeSingleColumnProps {
  data: ResumeData;
  showContactIcons?: boolean;
  additionalSectionLabels?: Partial<AdditionalSectionLabels>;
  compactProjectLinks?: boolean;
}

/**
 * Swiss Single-Column Resume Template
 *
 * Traditional full-width layout with sections stacked vertically.
 * Best for detailed experience descriptions and maximum content density.
 *
 * Section order: Determined by sectionMeta ordering
 */
export const ResumeSingleColumn: React.FC<ResumeSingleColumnProps> = ({
  data,
  showContactIcons = false,
  additionalSectionLabels,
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

  // Get sorted visible sections
  const sortedSections = getSortedSections(data);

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
          <span style={{ color: 'var(--resume-text-primary)' }}>{displayText}</span>
        )}
      </span>
    );
  };

  // Render a section based on its key
  const renderSection = (section: SectionMeta) => {
    switch (section.key) {
      case 'personalInfo':
        // Personal info is the header - handled separately
        return null;

      case 'summary': {
        const hasMotivation =
          personalInfo?.targetJobTitle && personalInfo?.targetCompany && personalInfo?.motivation;
        if (!summary && !hasMotivation) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={baseStyles['resume-section-title']}>{section.displayName}</h3>
            {summary && <p className={`text-justify ${baseStyles['resume-text']}`}>{summary}</p>}
            {hasMotivation && (
              <p className={`text-justify ${baseStyles['resume-text']} ${summary ? 'mt-1' : ''}`}>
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
            <h3 className={baseStyles['resume-section-title']}>{section.displayName}</h3>
            <div className={baseStyles['resume-items']}>
              {workExperience.map((exp) => (
                <div key={exp.id} className={baseStyles['resume-item']}>
                  <div
                    className={`flex justify-between items-baseline ${baseStyles['resume-row-tight']}`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <h4 className={`${baseStyles['resume-item-title']} min-w-0`}>{exp.title}</h4>
                      {(exp.github || exp.website) && (
                        <span className="flex gap-1.5 shrink-0">
                          {exp.github && (
                            <a
                              href={
                                exp.github.startsWith('http') ? exp.github : `https://${exp.github}`
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className={baseStyles['resume-link-pill']}
                            >
                              <Github size={10} />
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
                              <ExternalLink size={10} />
                              {exp.website
                                .replace(/^https?:\/\//, '')
                                .replace(/^www\./, '')
                                .replace(/\/$/, '')}
                            </a>
                          )}
                        </span>
                      )}
                    </div>
                    <span className={`${baseStyles['resume-date']} ml-4 shrink-0`}>
                      {formatDateRange(exp.years)}
                    </span>
                  </div>
                  <div
                    className={`flex justify-between items-center ${baseStyles['resume-row']} ${baseStyles['resume-item-subtitle']}`}
                  >
                    <span>{exp.company}</span>
                    {exp.location && <span>{exp.location}</span>}
                  </div>
                  {exp.description && exp.description.length > 0 && (
                    <ul
                      className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-sm']}`}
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
        );

      case 'research':
        if (!research || research.length === 0) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={baseStyles['resume-section-title']}>{section.displayName}</h3>
            <div className={baseStyles['resume-items']}>
              {research.map((exp) => (
                <div key={exp.id} className={baseStyles['resume-item']}>
                  <div
                    className={`flex justify-between items-baseline ${baseStyles['resume-row-tight']}`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      <h4 className={`${baseStyles['resume-item-title']} min-w-0`}>{exp.title}</h4>
                      {(exp.github || exp.website) && (
                        <span className="flex gap-1.5 shrink-0">
                          {exp.github && (
                            <a
                              href={
                                exp.github.startsWith('http') ? exp.github : `https://${exp.github}`
                              }
                              target="_blank"
                              rel="noopener noreferrer"
                              className={baseStyles['resume-link-pill']}
                            >
                              <Github size={10} />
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
                              <ExternalLink size={10} />
                              {exp.website
                                .replace(/^https?:\/\//, '')
                                .replace(/^www\./, '')
                                .replace(/\/$/, '')}
                            </a>
                          )}
                        </span>
                      )}
                    </div>
                    <span className={`${baseStyles['resume-date']} ml-4 shrink-0`}>
                      {formatDateRange(exp.years)}
                    </span>
                  </div>
                  <div
                    className={`flex justify-between items-center ${baseStyles['resume-row']} ${baseStyles['resume-item-subtitle']}`}
                  >
                    <span>{exp.company}</span>
                    {exp.location && <span>{exp.location}</span>}
                  </div>
                  {exp.description && exp.description.length > 0 && (
                    <ul
                      className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-sm']}`}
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
        );

      case 'personalProjects':
        if (!personalProjects || personalProjects.length === 0) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={baseStyles['resume-section-title']}>{section.displayName}</h3>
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
                      <h4 className={baseStyles['resume-item-title']}>{title}</h4>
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
                      <h4 className={baseStyles['resume-item-title']}>{title}</h4>
                      {project.years && (
                        <span className={`${baseStyles['resume-date']} ml-4`}>
                          {formatDateRange(project.years)}
                        </span>
                      )}
                    </div>
                    {project.role && (
                      <div
                        className={`${baseStyles['resume-row']} ${baseStyles['resume-item-subtitle']}`}
                      >
                        <span>{project.role}</span>
                      </div>
                    )}
                    {project.description && project.description.length > 0 && (
                      <ul
                        className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-sm']}`}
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
            <h3 className={baseStyles['resume-section-title']}>{section.displayName}</h3>
            <div className={baseStyles['resume-items']}>
              {education.map((edu) => (
                <div key={edu.id} className={baseStyles['resume-item']}>
                  <div
                    className={`flex justify-between items-baseline ${baseStyles['resume-row-tight']}`}
                  >
                    <h4 className={baseStyles['resume-item-title']}>{edu.institution}</h4>
                    <span className={`${baseStyles['resume-date']} ml-4`}>
                      {formatDateRange(edu.years)}
                    </span>
                  </div>
                  <div
                    className={`flex justify-between ${baseStyles['resume-item-subtitle']} ${baseStyles['resume-row-tight']}`}
                  >
                    <span>{edu.degree}</span>
                  </div>
                  {edu.description && (
                    <SafeHtml
                      as="div"
                      html={edu.description}
                      className={baseStyles['resume-text-sm']}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        );

      case 'additional':
        if (!additional) return null;
        return (
          <AdditionalSection
            key={section.id}
            additional={additional}
            displayName={section.displayName}
            labels={additionalSectionLabels}
          />
        );

      case 'hobbies':
        if (!hobbies || hobbies.length === 0) return null;
        return (
          <div key={section.id} className={baseStyles['resume-section']}>
            <h3 className={baseStyles['resume-section-title']}>{section.displayName}</h3>
            <div className={baseStyles['resume-items']}>
              {hobbies.map((hobby) => (
                <div key={hobby.id} className={baseStyles['resume-item']}>
                  <div className={`flex items-baseline gap-2 ${baseStyles['resume-row-tight']}`}>
                    <h4 className={baseStyles['resume-item-title']}>{hobby.name}</h4>
                    {hobby.years && (
                      <span className={baseStyles['resume-date']}>
                        · {formatDateRange(hobby.years)}
                      </span>
                    )}
                  </div>
                  {hobby.where && (
                    <div
                      className={`${baseStyles['resume-row']} ${baseStyles['resume-item-subtitle']}`}
                    >
                      <span>{hobby.where}</span>
                    </div>
                  )}
                  {hobby.description && hobby.description.length > 0 && (
                    <ul
                      className={`ml-4 ${baseStyles['resume-list']} ${baseStyles['resume-text-sm']}`}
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
        // Custom section - render using DynamicResumeSection
        if (!section.isDefault) {
          return <DynamicResumeSection key={section.id} sectionMeta={section} resumeData={data} />;
        }
        return null;
    }
  };

  return (
    <div className={styles.container}>
      {/* Header Section (always first) */}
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
              {renderContactDetail('Email', personalInfo.email, 'mailto:')}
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

      {/* Render sections in order based on sectionMeta */}
      {sortedSections
        .filter((section) => section.key !== 'personalInfo')
        .map((section) => renderSection(section))}
    </div>
  );
};

/**
 * Additional info section (skills, languages, certifications, awards)
 */
const AdditionalSection: React.FC<{
  additional: ResumeData['additional'];
  displayName?: string;
  labels?: Partial<AdditionalSectionLabels>;
}> = ({ additional, displayName = 'Skills & Awards', labels }) => {
  if (!additional) return null;

  const {
    technicalSkills: rawTechnicalSkills = [],
    languages: rawLanguages = [],
    certificationsTraining: rawCertificationsTraining = [],
    awards: rawAwards = [],
  } = additional;

  // Drop blank/whitespace-only entries so empty lines (e.g. from editing in the
  // builder) never render in the resume or PDF (issue #763).
  const technicalSkills = rawTechnicalSkills.filter(
    (item): item is string => typeof item === 'string' && item.trim() !== ''
  );
  const languages = rawLanguages.filter(
    (item): item is string => typeof item === 'string' && item.trim() !== ''
  );
  const certificationsTraining = rawCertificationsTraining.filter(
    (item): item is string => typeof item === 'string' && item.trim() !== ''
  );
  const awards = rawAwards.filter(
    (item): item is string => typeof item === 'string' && item.trim() !== ''
  );

  const mergedLabels: AdditionalSectionLabels = {
    technicalSkills: labels?.technicalSkills ?? 'Technical Skills:',
    languages: labels?.languages ?? 'Languages:',
    certifications: labels?.certifications ?? 'Certifications:',
    awards: labels?.awards ?? 'Awards:',
  };

  const hasContent =
    technicalSkills.length > 0 ||
    languages.length > 0 ||
    certificationsTraining.length > 0 ||
    awards.length > 0;

  if (!hasContent) return null;

  return (
    <div className={baseStyles['resume-section']}>
      <h3 className={baseStyles['resume-section-title']}>{displayName}</h3>
      <div className={`${baseStyles['resume-stack']} ${baseStyles['resume-text-sm']}`}>
        {technicalSkills.length > 0 && (
          <div className="flex">
            <span className="font-bold w-32 shrink-0">{mergedLabels.technicalSkills}</span>
            <SafeHtml html={technicalSkills.join(', ')} />
          </div>
        )}
        {languages.length > 0 && (
          <div className="flex">
            <span className="font-bold w-32 shrink-0">{mergedLabels.languages}</span>
            <SafeHtml html={languages.join(', ')} />
          </div>
        )}
        {certificationsTraining.length > 0 && (
          <div className="flex">
            <span className="font-bold w-32 shrink-0">{mergedLabels.certifications}</span>
            <SafeHtml html={certificationsTraining.join(', ')} />
          </div>
        )}
        {awards.length > 0 && (
          <div className="flex">
            <span className="font-bold w-32 shrink-0">{mergedLabels.awards}</span>
            <SafeHtml html={awards.join(', ')} />
          </div>
        )}
      </div>
    </div>
  );
};

export default ResumeSingleColumn;

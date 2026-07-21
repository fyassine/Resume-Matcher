import React from 'react';
import type {
  ResumeData,
  SectionMeta,
  CustomSection,
  CustomSectionItem,
} from '@/components/dashboard/resume-component';
import { formatDateRange } from '@/lib/utils';
import { SafeHtml } from './safe-html';
import baseStyles from './styles/_base.module.css';

interface DynamicResumeSectionProps {
  sectionMeta: SectionMeta;
  resumeData: ResumeData;
  titleClass?: string;
  /** CSS class for body text. Defaults to resume-text (base size). Pass
   * resume-text-sm or resume-text-xs to match surrounding column content. */
  textClass?: string;
}

/**
 * DynamicResumeSection Component
 *
 * Renders custom sections in resume templates based on section type.
 * Uses the same CSS classes as built-in sections for consistent styling.
 */
export const DynamicResumeSection: React.FC<DynamicResumeSectionProps> = ({
  sectionMeta,
  resumeData,
  titleClass,
  textClass,
}) => {
  // Get the custom section data
  const customSection = resumeData.customSections?.[sectionMeta.key];

  if (!customSection) return null;

  // Check if section has content
  const hasContent = (() => {
    switch (sectionMeta.sectionType) {
      case 'text':
        return Boolean(customSection.text?.trim());
      case 'itemList':
        return Boolean(customSection.items?.length);
      case 'stringList':
        return Boolean(customSection.strings?.length);
      default:
        return false;
    }
  })();

  if (!hasContent) return null;

  return (
    <div className={baseStyles['resume-section']}>
      <h3 className={titleClass ?? baseStyles['resume-section-title']}>
        {sectionMeta.displayName}
      </h3>
      {renderContent(sectionMeta.sectionType, customSection, textClass)}
    </div>
  );
};

/**
 * Render section content based on type
 */
function renderContent(
  sectionType: SectionMeta['sectionType'],
  customSection: CustomSection,
  textClass?: string
) {
  switch (sectionType) {
    case 'text':
      return <TextSectionContent text={customSection.text || ''} textClass={textClass} />;
    case 'itemList':
      return <ItemListSectionContent items={customSection.items || []} textClass={textClass} />;
    case 'stringList':
      return (
        <StringListSectionContent strings={customSection.strings || []} textClass={textClass} />
      );
    default:
      return null;
  }
}

/**
 * Text Section Content (like Summary)
 */
const TextSectionContent: React.FC<{ text: string; textClass?: string }> = ({
  text,
  textClass,
}) => {
  if (!text.trim()) return null;

  return (
    <div className={`${baseStyles['sidebar-text-wrap']} ${textClass ?? baseStyles['resume-text']}`}>
      <SafeHtml html={text} />
    </div>
  );
};

/**
 * Item List Section Content (like Experience)
 */
const ItemListSectionContent: React.FC<{ items: CustomSectionItem[]; textClass?: string }> = ({
  items,
  textClass,
}) => {
  if (items.length === 0) return null;

  // Item title: one step smaller than the text class for a compact feel
  const itemTitleClass =
    textClass === baseStyles['resume-text-xs']
      ? baseStyles['resume-item-title-sm']
      : baseStyles['resume-item-title'];
  const itemSubtitleClass =
    textClass === baseStyles['resume-text-xs']
      ? baseStyles['resume-item-subtitle-sm']
      : baseStyles['resume-item-subtitle'];
  const descClass = textClass ?? baseStyles['resume-text-sm'];

  return (
    <div className={baseStyles['resume-items']}>
      {items.map((item) => (
        <div key={item.id} className={baseStyles['resume-item']}>
          {/* Title and Years Row */}
          <div className={`flex justify-between items-baseline ${baseStyles['resume-row-tight']}`}>
            <h4 className={itemTitleClass}>{item.title}</h4>
            {item.years && (
              <span className={`${baseStyles['resume-meta-sm']} shrink-0 ml-4`}>
                {formatDateRange(item.years)}
              </span>
            )}
          </div>

          {/* Subtitle and Location Row */}
          {(item.subtitle || item.location) && (
            <div
              className={`flex justify-between items-center ${baseStyles['resume-row']} ${itemSubtitleClass}`}
            >
              {item.subtitle && <span>{item.subtitle}</span>}
              {item.location && <span>{item.location}</span>}
            </div>
          )}

          {/* Description Points */}
          {item.description && item.description.length > 0 && (
            <ul className={`ml-4 ${baseStyles['resume-list']} ${descClass}`}>
              {item.description.map((desc, index) => (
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
  );
};

/**
 * String List Section Content (like Skills)
 */
const StringListSectionContent: React.FC<{ strings: string[]; textClass?: string }> = ({
  strings,
  textClass,
}) => {
  if (strings.length === 0) return null;

  return <div className={textClass ?? baseStyles['resume-text-sm']}>{strings.join(', ')}</div>;
};

export default DynamicResumeSection;

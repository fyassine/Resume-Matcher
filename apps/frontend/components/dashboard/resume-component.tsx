import React from 'react';
import {
  ResumeSingleColumn,
  ResumeTwoColumn,
  ResumeModern,
  ResumeModernTwoColumn,
  ResumeLatex,
  ResumeClean,
  ResumeVivid,
  ResumeCompactSidebar,
  ResumeModernSidebar,
  ResumeModernSidebarAts,
} from '@/components/resume';
import {
  type TemplateSettings,
  type TemplateType,
  DEFAULT_TEMPLATE_SETTINGS,
  settingsToCssVars,
} from '@/lib/types/template-settings';
import baseStyles from '@/components/resume/styles/_base.module.css';
import { stripHiddenItems } from '@/lib/utils/section-helpers';

export interface PersonalInfo {
  name?: string;
  title?: string | null;
  email?: string;
  phone?: string;
  location?: string;
  website?: string;
  linkedin?: string;
  github?: string;
  targetJobTitle?: string;
  targetCompany?: string;
  motivation?: string;
  applicationFormLink?: string;
  photoUrl?: string;
}

/**
 * Per-entry visibility.
 *
 * Mirrors SectionMeta.isVisible but at the individual-entry level, so a single
 * job or project can be kept in the builder yet omitted from the rendered
 * resume. Absent/false means visible — existing resumes need no migration.
 */
export interface HideableItem {
  isHidden?: boolean;
}

export interface Experience extends HideableItem {
  id: number;
  title?: string;
  company?: string;
  location?: string;
  years?: string;
  github?: string;
  website?: string;
  description?: string[];
}

export interface Education extends HideableItem {
  id: number;
  institution?: string;
  degree?: string;
  years?: string;
  description?: string;
}

export interface Project extends HideableItem {
  id: number;
  name?: string;
  role?: string;
  years?: string;
  github?: string;
  website?: string;
  description?: string[];
}

export interface Hobby extends HideableItem {
  id: number;
  name?: string;
  where?: string;
  years?: string;
  description?: string[];
}

export interface SkillCategory {
  name: string;
  skills: string[];
}

export interface AdditionalInfo {
  technicalSkills?: string[];
  skillCategories?: SkillCategory[];
  languages?: string[];
  certificationsTraining?: string[];
  awards?: string[];
}

export interface AdditionalSectionLabels {
  technicalSkills: string;
  languages: string;
  certifications: string;
  awards: string;
}

export interface ResumeSectionHeadings {
  summary: string;
  experience: string;
  research: string;
  education: string;
  projects: string;
  certifications: string;
  skills: string;
  languages: string;
  awards: string;
  links: string;
}

export interface ResumeFallbackLabels {
  name: string;
}

// Section Type for dynamic sections
export type SectionType = 'personalInfo' | 'text' | 'itemList' | 'stringList';

// Section Metadata for dynamic section management
export interface SectionMeta {
  id: string; // Unique identifier (e.g., "summary", "custom_1")
  key: string; // Data key (matches ResumeData field or customSections key)
  displayName: string; // User-visible name
  sectionType: SectionType; // Type of section
  isDefault: boolean; // True for built-in sections
  isVisible: boolean; // Whether to show in resume
  order: number; // Display order (0 = first after personalInfo)
  column?: 'main' | 'sidebar'; // Two-column templates only; undefined = use template default
}

// Generic item for custom item-based sections
export interface CustomSectionItem extends HideableItem {
  id: number;
  title?: string; // Primary title
  subtitle?: string; // Secondary info (company, institution, etc.)
  location?: string;
  years?: string;
  description?: string[];
}

// Custom section data container
export interface CustomSection {
  sectionType: SectionType;
  items?: CustomSectionItem[]; // For itemList type
  strings?: string[]; // For stringList type
  text?: string; // For text type
}

export interface ResumeData {
  personalInfo?: PersonalInfo;
  summary?: string;
  workExperience?: Experience[];
  research?: Experience[];
  education?: Education[];
  personalProjects?: Project[];
  hobbies?: Hobby[];
  additional?: AdditionalInfo;
  // NEW: Section metadata and custom sections
  sectionMeta?: SectionMeta[];
  customSections?: Record<string, CustomSection>;
}

interface ResumeProps {
  resumeData: ResumeData;
  template?: TemplateType;
  settings?: TemplateSettings;
  additionalSectionLabels?: Partial<AdditionalSectionLabels>;
  sectionHeadings?: Partial<ResumeSectionHeadings>;
  fallbackLabels?: Partial<ResumeFallbackLabels>;
}

/**
 * Resume Component
 *
 * Main wrapper component that delegates rendering to template-specific components.
 * Applies CSS custom properties from settings for consistent styling.
 *
 * Templates:
 * - swiss-single: Traditional single-column layout (default)
 * - swiss-two-column: Two-column layout with experience sidebar
 * - modern: Single-column with user-selectable accent colors
 * - modern-two-column: Two-column layout with modern colorful accents
 * - compact-sidebar: Experience + education main column; skills, languages,
 *   projects and hobbies in a compact sidebar
 * - modern-sidebar: Like compact-sidebar, but identity (name, title, photo,
 *   contacts) lives at the top of the right sidebar instead of a top header
 */
const Resume: React.FC<ResumeProps> = ({
  resumeData: rawResumeData,
  template = 'swiss-single',
  settings,
  additionalSectionLabels,
  sectionHeadings,
  fallbackLabels,
}) => {
  // Individually hidden entries are dropped here, at the single point every
  // template (and the PDF renderer) funnels through, so no template needs to
  // know about per-entry visibility.
  const resumeData = React.useMemo(() => stripHiddenItems(rawResumeData), [rawResumeData]);

  // Merge provided settings with defaults
  const mergedSettings: TemplateSettings = {
    ...DEFAULT_TEMPLATE_SETTINGS,
    ...settings,
    margins: { ...DEFAULT_TEMPLATE_SETTINGS.margins, ...settings?.margins },
    spacing: { ...DEFAULT_TEMPLATE_SETTINGS.spacing, ...settings?.spacing },
    fontSize: { ...DEFAULT_TEMPLATE_SETTINGS.fontSize, ...settings?.fontSize },
    sidebar: {
      spacing: { ...DEFAULT_TEMPLATE_SETTINGS.sidebar.spacing, ...settings?.sidebar?.spacing },
      fontSize: { ...DEFAULT_TEMPLATE_SETTINGS.sidebar.fontSize, ...settings?.sidebar?.fontSize },
    },
  };

  // If template is provided as prop but not in settings, use the prop
  if (template && !settings?.template) {
    mergedSettings.template = template;
  }

  // Convert settings to CSS variables
  const cssVars = settingsToCssVars(mergedSettings);

  return (
    <div
      className={`${baseStyles['resume-body']} bg-white text-black w-full mx-auto resume-template-${mergedSettings.template}`}
      style={cssVars}
    >
      {mergedSettings.template === 'swiss-single' && (
        <ResumeSingleColumn
          data={resumeData}
          showContactIcons={mergedSettings.showContactIcons}
          additionalSectionLabels={additionalSectionLabels}
          compactProjectLinks={mergedSettings.compactProjectLinks}
        />
      )}
      {mergedSettings.template === 'swiss-two-column' && (
        <ResumeTwoColumn
          data={resumeData}
          showContactIcons={mergedSettings.showContactIcons}
          sectionHeadings={sectionHeadings}
          template={mergedSettings.template}
          compactProjectLinks={mergedSettings.compactProjectLinks}
        />
      )}
      {mergedSettings.template === 'modern' && (
        <ResumeModern
          data={resumeData}
          showContactIcons={mergedSettings.showContactIcons}
          additionalSectionLabels={additionalSectionLabels}
          compactProjectLinks={mergedSettings.compactProjectLinks}
        />
      )}
      {mergedSettings.template === 'modern-two-column' && (
        <ResumeModernTwoColumn
          data={resumeData}
          showContactIcons={mergedSettings.showContactIcons}
          sectionHeadings={sectionHeadings}
          fallbackLabels={fallbackLabels}
          template={mergedSettings.template}
          compactProjectLinks={mergedSettings.compactProjectLinks}
        />
      )}
      {mergedSettings.template === 'compact-sidebar' && (
        <ResumeCompactSidebar
          data={resumeData}
          showContactIcons={mergedSettings.showContactIcons}
          sectionHeadings={sectionHeadings}
          compactProjectLinks={mergedSettings.compactProjectLinks}
          sidebar={mergedSettings.sidebar}
          compactMode={mergedSettings.compactMode}
          template={mergedSettings.template}
        />
      )}
      {mergedSettings.template === 'modern-sidebar' && (
        <ResumeModernSidebar
          data={resumeData}
          showContactIcons={mergedSettings.showContactIcons}
          showPhoto={mergedSettings.showPhoto}
          sectionHeadings={sectionHeadings}
          compactProjectLinks={mergedSettings.compactProjectLinks}
          sidebar={mergedSettings.sidebar}
          compactMode={mergedSettings.compactMode}
          template={mergedSettings.template}
        />
      )}
      {mergedSettings.template === 'modern-sidebar-ats' && (
        <ResumeModernSidebarAts
          data={resumeData}
          showContactIcons={mergedSettings.showContactIcons}
          showPhoto={mergedSettings.showPhoto}
          sectionHeadings={sectionHeadings}
          compactProjectLinks={mergedSettings.compactProjectLinks}
          sidebar={mergedSettings.sidebar}
          compactMode={mergedSettings.compactMode}
          template={mergedSettings.template}
        />
      )}
      {mergedSettings.template === 'latex' && (
        <ResumeLatex
          data={resumeData}
          showContactIcons={mergedSettings.showContactIcons}
          additionalSectionLabels={additionalSectionLabels}
        />
      )}
      {mergedSettings.template === 'clean' && (
        <ResumeClean
          data={resumeData}
          showContactIcons={mergedSettings.showContactIcons}
          additionalSectionLabels={additionalSectionLabels}
        />
      )}
      {mergedSettings.template === 'vivid' && (
        <ResumeVivid
          data={resumeData}
          showContactIcons={mergedSettings.showContactIcons}
          sectionHeadings={sectionHeadings}
          fallbackLabels={fallbackLabels}
        />
      )}
    </div>
  );
};

export default Resume;

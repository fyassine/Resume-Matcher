import { type ResumeData } from '@/components/dashboard/resume-component';
import {
  type TemplateType,
  type PageSize,
  type TemplateSettings,
  type SpacingLevel,
  type FontSizeLevel,
  type HeaderFontFamily,
  type BodyFontFamily,
  type AccentColor,
  DEFAULT_TEMPLATE_SETTINGS,
} from '@/lib/types/template-settings';
import { translate } from '@/lib/i18n/server';
import { resolveLocale } from '@/lib/i18n/locale';
import { withLocalizedDefaultSections } from '@/lib/utils/section-helpers';

/**
 * Query params consumed by the print routes. Shared by the DB-backed
 * `/print/resumes/[id]` route and the transient `/print/resumes/preview` route
 * so both parse template settings identically (and therefore paginate
 * identically in headless Chromium).
 */
export type PrintSearchParams = {
  template?: string;
  pageSize?: string;
  marginTop?: string;
  marginBottom?: string;
  marginLeft?: string;
  marginRight?: string;
  sectionSpacing?: string;
  itemSpacing?: string;
  lineHeight?: string;
  fontSize?: string;
  headerScale?: string;
  headerFont?: string;
  bodyFont?: string;
  compactMode?: string;
  showContactIcons?: string;
  showPhoto?: string;
  accentColor?: string;
  compactProjectLinks?: string;
  photoLinksGap?: string;
  sidebarSectionSpacing?: string;
  sidebarItemSpacing?: string;
  sidebarLineHeight?: string;
  sidebarFontSize?: string;
  sidebarHeaderScale?: string;
  lang?: string;
  photoUrl?: string;
};

function parseHeaderFont(value: string | undefined): HeaderFontFamily {
  if (value === 'serif' || value === 'sans-serif' || value === 'mono') {
    return value;
  }
  return DEFAULT_TEMPLATE_SETTINGS.fontSize.headerFont;
}

function parseBodyFont(value: string | undefined): BodyFontFamily {
  if (value === 'serif' || value === 'sans-serif' || value === 'mono') {
    return value;
  }
  return DEFAULT_TEMPLATE_SETTINGS.fontSize.bodyFont;
}

function parseAccentColor(value: string | undefined): AccentColor {
  if (value === 'blue' || value === 'green' || value === 'orange' || value === 'red') {
    return value;
  }
  return DEFAULT_TEMPLATE_SETTINGS.accentColor;
}

function parseBoolean(value: string | undefined, defaultValue: boolean): boolean {
  if (value === 'true') return true;
  if (value === 'false') return false;
  return defaultValue;
}

function parseSpacingLevel(value: string | undefined, defaultValue: SpacingLevel): SpacingLevel {
  if (!value) return defaultValue;
  const num = parseInt(value, 10);
  if (isNaN(num) || num < 1 || num > 5) return defaultValue;
  return num as SpacingLevel;
}

function parseFontSizeLevel(value: string | undefined, defaultValue: FontSizeLevel): FontSizeLevel {
  if (!value) return defaultValue;
  const num = parseInt(value, 10);
  if (isNaN(num) || num < 1 || num > 9) return defaultValue;
  return num as FontSizeLevel;
}

function parseMargin(value: string | undefined, defaultValue: number): number {
  if (!value) return defaultValue;
  const num = parseInt(value, 10);
  if (isNaN(num)) return defaultValue;
  return Math.max(5, Math.min(25, num));
}

function parsePhotoLinksGap(value: string | undefined, defaultValue: number): number {
  if (!value) return defaultValue;
  const num = parseInt(value, 10);
  if (isNaN(num)) return defaultValue;
  return Math.max(0, Math.min(40, num));
}

function parseTemplate(value: string | undefined): TemplateType {
  // Allow-list mirrors TEMPLATE_OPTIONS in lib/types/template-settings.ts — keep in sync.
  if (
    value === 'swiss-single' ||
    value === 'swiss-two-column' ||
    value === 'modern' ||
    value === 'modern-two-column' ||
    value === 'latex' ||
    value === 'clean' ||
    value === 'vivid' ||
    value === 'compact-sidebar' ||
    value === 'modern-sidebar' ||
    value === 'modern-sidebar-ats'
  ) {
    return value;
  }
  return 'swiss-single';
}

function parsePageSize(value: string | undefined): PageSize {
  if (value === 'A4' || value === 'LETTER') {
    return value;
  }
  return 'A4';
}

/** Build the full TemplateSettings object from print query params. */
export function parsePrintSettings(sp: PrintSearchParams | undefined): TemplateSettings {
  return {
    template: parseTemplate(sp?.template),
    pageSize: parsePageSize(sp?.pageSize),
    margins: {
      top: parseMargin(sp?.marginTop, DEFAULT_TEMPLATE_SETTINGS.margins.top),
      bottom: parseMargin(sp?.marginBottom, DEFAULT_TEMPLATE_SETTINGS.margins.bottom),
      left: parseMargin(sp?.marginLeft, DEFAULT_TEMPLATE_SETTINGS.margins.left),
      right: parseMargin(sp?.marginRight, DEFAULT_TEMPLATE_SETTINGS.margins.right),
    },
    spacing: {
      section: parseSpacingLevel(sp?.sectionSpacing, DEFAULT_TEMPLATE_SETTINGS.spacing.section),
      item: parseSpacingLevel(sp?.itemSpacing, DEFAULT_TEMPLATE_SETTINGS.spacing.item),
      lineHeight: parseSpacingLevel(sp?.lineHeight, DEFAULT_TEMPLATE_SETTINGS.spacing.lineHeight),
    },
    fontSize: {
      base: parseFontSizeLevel(sp?.fontSize, DEFAULT_TEMPLATE_SETTINGS.fontSize.base),
      headerScale: parseSpacingLevel(
        sp?.headerScale,
        DEFAULT_TEMPLATE_SETTINGS.fontSize.headerScale
      ),
      headerFont: parseHeaderFont(sp?.headerFont),
      bodyFont: parseBodyFont(sp?.bodyFont),
    },
    compactMode: parseBoolean(sp?.compactMode, DEFAULT_TEMPLATE_SETTINGS.compactMode),
    showContactIcons: parseBoolean(
      sp?.showContactIcons,
      DEFAULT_TEMPLATE_SETTINGS.showContactIcons
    ),
    showPhoto: parseBoolean(sp?.showPhoto, DEFAULT_TEMPLATE_SETTINGS.showPhoto),
    accentColor: parseAccentColor(sp?.accentColor),
    compactProjectLinks: parseBoolean(
      sp?.compactProjectLinks,
      DEFAULT_TEMPLATE_SETTINGS.compactProjectLinks
    ),
    photoLinksGap: parsePhotoLinksGap(sp?.photoLinksGap, DEFAULT_TEMPLATE_SETTINGS.photoLinksGap),
    sidebar: {
      spacing: {
        section: parseSpacingLevel(
          sp?.sidebarSectionSpacing,
          DEFAULT_TEMPLATE_SETTINGS.sidebar.spacing.section
        ),
        item: parseSpacingLevel(
          sp?.sidebarItemSpacing,
          DEFAULT_TEMPLATE_SETTINGS.sidebar.spacing.item
        ),
        lineHeight: parseSpacingLevel(
          sp?.sidebarLineHeight,
          DEFAULT_TEMPLATE_SETTINGS.sidebar.spacing.lineHeight
        ),
      },
      fontSize: {
        base: parseFontSizeLevel(
          sp?.sidebarFontSize,
          DEFAULT_TEMPLATE_SETTINGS.sidebar.fontSize.base
        ),
        headerScale: parseSpacingLevel(
          sp?.sidebarHeaderScale,
          DEFAULT_TEMPLATE_SETTINGS.sidebar.fontSize.headerScale
        ),
      },
    },
  };
}

export interface PreparedPrintProps {
  resumeData: ResumeData;
  settings: TemplateSettings;
  additionalSectionLabels: Record<string, string>;
  sectionHeadings: Record<string, string>;
  fallbackLabels: { name: string };
}

/**
 * Assemble all props the `<PrintPaginatedResume>` needs from raw resume data and
 * print query params: photo injection, locale resolution, localized section
 * labels, and parsed template settings. Shared by both print routes so they
 * produce byte-identical renders for the same inputs.
 */
export function preparePrintProps(
  rawResumeData: ResumeData,
  sp: PrintSearchParams | undefined
): PreparedPrintProps {
  const photoUrl = sp?.photoUrl;
  const resumeData: ResumeData = photoUrl
    ? {
        ...rawResumeData,
        personalInfo: { ...rawResumeData.personalInfo, photoUrl },
      }
    : rawResumeData;

  const locale = resolveLocale(sp?.lang);
  const t = (key: string, params?: Record<string, string | number>) =>
    translate(locale, key, params);
  const localizedResumeData = withLocalizedDefaultSections(resumeData, t);

  const additionalSectionLabels = {
    technicalSkills: t('resume.additionalLabels.technicalSkills'),
    languages: t('resume.additionalLabels.languages'),
    certifications: t('resume.additionalLabels.certifications'),
    awards: t('resume.additionalLabels.awards'),
  };
  const sectionHeadings = {
    summary: t('resume.sections.summary'),
    experience: t('resume.sections.experience'),
    research: t('resume.sections.research'),
    education: t('resume.sections.education'),
    projects: t('resume.sections.projects'),
    certifications: t('resume.sections.certifications'),
    skills: t('resume.sections.skillsOnly'),
    languages: t('resume.sections.languages'),
    awards: t('resume.sections.awards'),
    links: t('resume.sections.links'),
  };
  const fallbackLabels = {
    name: t('resume.defaults.name'),
  };

  return {
    resumeData: localizedResumeData,
    settings: parsePrintSettings(sp),
    additionalSectionLabels,
    sectionHeadings,
    fallbackLabels,
  };
}

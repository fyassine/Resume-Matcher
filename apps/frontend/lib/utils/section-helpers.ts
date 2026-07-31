/**
 * Section helpers for dynamic resume section management.
 *
 * These utilities handle section metadata operations including
 * getting default sections, sorting, and managing custom sections.
 */

import type {
  CustomSection,
  ResumeData,
  SectionMeta,
  SectionType,
} from '@/components/dashboard/resume-component';
import type { TemplateType } from '@/lib/types/template-settings';

export type TranslationFunction = (key: string, params?: Record<string, string | number>) => string;

export type SectionColumn = 'main' | 'sidebar';

/**
 * Default column assignment per two-column/sidebar template.
 *
 * Mirrors the layout each template historically hardcoded, so resumes saved
 * before per-section column assignment existed keep their original look.
 * Any section key not listed (and any custom section) defaults to 'main'.
 * Single-column templates are absent here and ignore column assignment entirely.
 */
export const TEMPLATE_DEFAULT_COLUMNS: Partial<
  Record<TemplateType, Record<string, SectionColumn>>
> = {
  'swiss-two-column': {
    summary: 'main',
    workExperience: 'main',
    research: 'main',
    personalProjects: 'main',
    hobbies: 'main',
    education: 'sidebar',
    additional: 'sidebar',
  },
  'modern-two-column': {
    summary: 'main',
    workExperience: 'main',
    research: 'main',
    personalProjects: 'main',
    hobbies: 'main',
    education: 'sidebar',
    additional: 'sidebar',
  },
  'compact-sidebar': {
    summary: 'main',
    workExperience: 'main',
    research: 'main',
    education: 'main',
    personalProjects: 'sidebar',
    additional: 'sidebar',
    hobbies: 'sidebar',
  },
  'modern-sidebar': {
    summary: 'main',
    workExperience: 'main',
    research: 'main',
    education: 'main',
    personalProjects: 'main',
    additional: 'sidebar',
    hobbies: 'sidebar',
  },
  'modern-sidebar-ats': {
    summary: 'main',
    workExperience: 'main',
    research: 'main',
    education: 'main',
    personalProjects: 'main',
    additional: 'sidebar',
    hobbies: 'sidebar',
  },
};

/**
 * Whether a template uses a two-column / sidebar layout (and therefore
 * honours per-section column assignment).
 */
export function isTwoColumnTemplate(template?: TemplateType): boolean {
  return !!template && template in TEMPLATE_DEFAULT_COLUMNS;
}

/**
 * Resolve which column a section renders in for a given template.
 * Falls back to the template default, then to 'main'.
 */
export function resolveSectionColumn(section: SectionMeta, template?: TemplateType): SectionColumn {
  if (section.column) return section.column;
  if (template && TEMPLATE_DEFAULT_COLUMNS[template]?.[section.key]) {
    return TEMPLATE_DEFAULT_COLUMNS[template]![section.key];
  }
  return 'main';
}

/**
 * Default section metadata for backward compatibility.
 * Used when a resume doesn't have sectionMeta defined.
 */
export const DEFAULT_SECTION_META: SectionMeta[] = [
  {
    id: 'personalInfo',
    key: 'personalInfo',
    displayName: 'Personal Info',
    sectionType: 'personalInfo',
    isDefault: true,
    isVisible: true,
    order: 0,
  },
  {
    id: 'summary',
    key: 'summary',
    displayName: 'Summary',
    sectionType: 'text',
    isDefault: true,
    isVisible: true,
    order: 1,
  },
  {
    id: 'workExperience',
    key: 'workExperience',
    displayName: 'Experience',
    sectionType: 'itemList',
    isDefault: true,
    isVisible: true,
    order: 2,
  },
  {
    id: 'research',
    key: 'research',
    displayName: 'Research',
    sectionType: 'itemList',
    isDefault: true,
    isVisible: true,
    order: 3,
  },
  {
    id: 'education',
    key: 'education',
    displayName: 'Education',
    sectionType: 'itemList',
    isDefault: true,
    isVisible: true,
    order: 4,
  },
  {
    id: 'personalProjects',
    key: 'personalProjects',
    displayName: 'Projects',
    sectionType: 'itemList',
    isDefault: true,
    isVisible: true,
    order: 5,
  },
  {
    id: 'additional',
    key: 'additional',
    displayName: 'Skills & Awards',
    sectionType: 'stringList',
    isDefault: true,
    isVisible: true,
    order: 6,
  },
  {
    id: 'hobbies',
    key: 'hobbies',
    displayName: 'Hobbies',
    sectionType: 'itemList',
    isDefault: true,
    isVisible: true,
    order: 7,
  },
];

const DEFAULT_SECTION_DISPLAY_NAME_BY_ID: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(DEFAULT_SECTION_META.map((section) => [section.id, section.displayName]))
);

const DEFAULT_SECTION_I18N_KEY_BY_ID: Readonly<Record<string, string>> = Object.freeze({
  personalInfo: 'resume.sections.personalInfo',
  summary: 'resume.sections.summary',
  workExperience: 'resume.sections.experience',
  research: 'resume.sections.research',
  education: 'resume.sections.education',
  personalProjects: 'resume.sections.projects',
  additional: 'resume.sections.skills',
  hobbies: 'resume.sections.hobbies',
});

/**
 * Localize default section display names without overwriting user customizations.
 *
 * Rules:
 * - Only affects built-in sections (isDefault === true)
 * - Only overwrites when the displayName still equals the original English default
 */
export function localizeDefaultSectionMeta(
  sections: SectionMeta[],
  t: TranslationFunction
): SectionMeta[] {
  return sections.map((section) => {
    if (!section.isDefault) return section;

    const i18nKey = DEFAULT_SECTION_I18N_KEY_BY_ID[section.id];
    if (!i18nKey) return section;

    const defaultDisplayName = DEFAULT_SECTION_DISPLAY_NAME_BY_ID[section.id];
    if (!defaultDisplayName) return section;

    if (section.displayName !== defaultDisplayName) return section;

    return { ...section, displayName: t(i18nKey) };
  });
}

/**
 * Return a ResumeData object with localized default sectionMeta.
 *
 * - If resumeData.sectionMeta is missing, it generates it from DEFAULT_SECTION_META.
 * - If sectionMeta exists, it only localizes untouched default English section names.
 */
export function withLocalizedDefaultSections(
  resumeData: ResumeData,
  t: TranslationFunction
): ResumeData {
  const baseMeta = resumeData.sectionMeta?.length ? resumeData.sectionMeta : DEFAULT_SECTION_META;
  const localizedMeta = localizeDefaultSectionMeta(baseMeta, t);
  return { ...resumeData, sectionMeta: localizedMeta };
}

/**
 * Get section metadata from resume data, falling back to defaults.
 * Merges any default sections that are missing from saved metadata (e.g. newly added sections).
 */
export function getSectionMeta(resumeData: ResumeData): SectionMeta[] {
  if (!resumeData.sectionMeta?.length) return DEFAULT_SECTION_META;

  const saved = resumeData.sectionMeta;
  const savedIds = new Set(saved.map((s) => s.id));
  const maxOrder = Math.max(...saved.map((s) => s.order), 0);

  const missing = DEFAULT_SECTION_META.filter((s) => !savedIds.has(s.id)).map((s, i) => ({
    ...s,
    order: maxOrder + 1 + i,
  }));

  return missing.length ? [...saved, ...missing] : saved;
}

/**
 * Get sorted sections (visible only) for rendering.
 */
export function getSortedSections(resumeData: ResumeData): SectionMeta[] {
  return [...getSectionMeta(resumeData)]
    .filter((s) => s.isVisible)
    .sort((a, b) => a.order - b.order);
}

/**
 * Get sorted visible sections assigned to a given column for a two-column
 * template. Order is preserved from getSortedSections (global section order).
 */
export function getColumnSections(
  resumeData: ResumeData,
  template: TemplateType | undefined,
  column: SectionColumn
): SectionMeta[] {
  return getSortedSections(resumeData).filter((s) => resolveSectionColumn(s, template) === column);
}

/**
 * Get all sections (including hidden) for management UI.
 */
export function getAllSections(resumeData: ResumeData): SectionMeta[] {
  return [...getSectionMeta(resumeData)].sort((a, b) => a.order - b.order);
}

/** Item-list fields on ResumeData whose entries can be hidden individually. */
const HIDEABLE_ITEM_KEYS = [
  'workExperience',
  'research',
  'education',
  'personalProjects',
  'hobbies',
] as const;

function isVisibleItem(item: { isHidden?: boolean }): boolean {
  return !item.isHidden;
}

/**
 * Drop individually hidden entries (a single job, project, degree, …) from
 * resume data before rendering.
 *
 * The builder forms keep working on the unfiltered data so hidden entries
 * stay editable; only the rendered resume (preview + PDF) sees the filtered
 * copy. Sections left with no visible entries render as empty arrays, which
 * every template already treats as "omit the section".
 *
 * Returns the original object when nothing is hidden, so React can skip
 * re-rendering the templates in the common case.
 */
export function stripHiddenItems(resumeData: ResumeData): ResumeData {
  let changed = false;
  const next: ResumeData = { ...resumeData };

  for (const key of HIDEABLE_ITEM_KEYS) {
    const items = resumeData[key];
    if (!items?.length) continue;
    const visible = items.filter(isVisibleItem);
    if (visible.length === items.length) continue;
    // Each key is a distinct item type; the filter preserves the element type.
    (next as Record<string, unknown>)[key] = visible;
    changed = true;
  }

  if (resumeData.customSections) {
    const nextCustom: Record<string, CustomSection> = {};
    let customChanged = false;

    for (const [key, section] of Object.entries(resumeData.customSections)) {
      const items = section.items;
      if (!items?.length) {
        nextCustom[key] = section;
        continue;
      }
      const visible = items.filter(isVisibleItem);
      if (visible.length === items.length) {
        nextCustom[key] = section;
        continue;
      }
      nextCustom[key] = { ...section, items: visible };
      customChanged = true;
    }

    if (customChanged) {
      next.customSections = nextCustom;
      changed = true;
    }
  }

  return changed ? next : resumeData;
}

/**
 * Generate a unique ID for a new custom section.
 */
export function generateCustomSectionId(existingSections: SectionMeta[]): string {
  const customSections = existingSections.filter((s) => s.id.startsWith('custom_'));
  const maxId = customSections.reduce((max, s) => {
    const num = parseInt(s.id.replace('custom_', ''), 10);
    return isNaN(num) ? max : Math.max(max, num);
  }, 0);
  return `custom_${maxId + 1}`;
}

/**
 * Create a new custom section with metadata.
 */
export function createCustomSection(
  existingSections: SectionMeta[],
  displayName: string,
  sectionType: SectionType
): SectionMeta {
  const id = generateCustomSectionId(existingSections);
  const maxOrder = Math.max(...existingSections.map((s) => s.order), 0);

  return {
    id,
    key: id,
    displayName,
    sectionType,
    isDefault: false,
    isVisible: true,
    order: maxOrder + 1,
  };
}

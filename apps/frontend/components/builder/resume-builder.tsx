'use client';

import React, { useState, useEffect, Suspense, useCallback, useMemo } from 'react';
import Image from 'next/image';
import { useSearchParams, useRouter } from 'next/navigation';
import { type ResumeData } from '@/components/dashboard/resume-component';
import { ResumeForm } from './resume-form';
import { FormattingControls } from './formatting-controls';
import { CoverLetterEditor } from './cover-letter-editor';
import { OutreachEditor } from './outreach-editor';
import { CoverLetterPreview } from './cover-letter-preview';
import { OutreachPreview } from './outreach-preview';
import { GeneratePrompt } from './generate-prompt';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { RetroTabs } from '@/components/ui/retro-tabs';
import { ConfirmDialog, type ConfirmDialogProps } from '@/components/ui/confirm-dialog';
import {
  Download,
  Save,
  AlertTriangle,
  ArrowLeft,
  RotateCcw,
  Copy,
  Check,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { useResumePreview } from '@/components/common/resume_previewer_context';
import { ServerRenderedPreview } from '@/components/preview';
import {
  downloadResumePdf,
  downloadCoverLetterPdf,
  getResumePdfUrl,
  getCoverLetterPdfUrl,
  fetchResume,
  updateResume,
  updateCoverLetter,
  updateOutreachMessage,
  updateTemplateSettings,
  generateCoverLetter,
  generateOutreachMessage,
  fetchJobDescription,
  adjustTailorHistory,
  importTailorHistory,
  type ChangeAdjustment,
  type JobKeywordsResponse,
} from '@/lib/api/resume';
import { JDComparisonView } from './jd-comparison-view';
import { ChecklistPanel } from './checklist-panel';
import { RegenerateWizard } from './regenerate-wizard';
import { useRegenerateWizard } from '@/hooks/use-regenerate-wizard';
import { TailorDiffPanel, type TailorDiffEntry } from './tailor-diff-panel';
import { useTranslations } from '@/lib/i18n';
import { type TemplateSettings, DEFAULT_TEMPLATE_SETTINGS } from '@/lib/types/template-settings';
import { useLanguage } from '@/lib/context/language-context';
import { buildResumeFilename, downloadBlobAsFile, openUrlInNewTab } from '@/lib/utils/download';
import type { RegenerateItemInput } from '@/lib/api/enrichment';
import {
  LEGACY_RESUME_DRAFT_KEY,
  checklistKey,
  coverLetterDraftKey,
  outreachDraftKey,
  remarksKey,
  resumeDraftKey,
  tailorDiffKey,
} from '@/lib/builder/storage-keys';

type TabId =
  | 'checklist'
  | 'resume'
  | 'cover-letter'
  | 'outreach'
  | 'jd-match'
  | 'remarks'
  | 'tailor';

// Returns the per-resume draft key when we have a resumeId, otherwise falls
// back to the legacy global key so the "no resumeId yet" flow (e.g. dashboard
// preview before save) still works.
const draftKeyFor = (resumeId: string | null): string =>
  resumeId ? resumeDraftKey(resumeId) : LEGACY_RESUME_DRAFT_KEY;

/** How long edits settle before an autosave fires, in ms. */
const AUTOSAVE_DELAY_MS = 1200;

const SETTINGS_STORAGE_KEY = 'resume_builder_settings';
const MASTER_SETTINGS_KEY = 'master_resume_settings';
const USER_DEFAULTS_KEY = 'resume_builder_user_defaults';

type Translate = (key: string, params?: Record<string, string | number>) => string;

const buildInitialData = (t: Translate): ResumeData => ({
  personalInfo: {
    name: t('builder.personalInfoForm.placeholders.name'),
    email: t('builder.personalInfoForm.placeholders.email'),
    phone: t('builder.personalInfoForm.placeholders.phone'),
    location: t('builder.personalInfoForm.placeholders.location'),
    website: t('builder.personalInfoForm.placeholders.website'),
    linkedin: t('builder.personalInfoForm.placeholders.linkedin'),
    github: t('builder.personalInfoForm.placeholders.github'),
  },
  summary: t('builder.placeholders.summary'),
  workExperience: [],
  research: [],
  education: [],
  personalProjects: [],
  additional: {
    technicalSkills: [],
    languages: [],
    certificationsTraining: [],
    awards: [],
  },
});

/** Deep-merges partial/legacy template settings (localStorage or API) onto the current defaults. */
const mergeTemplateSettings = (partial: Partial<TemplateSettings>): TemplateSettings => ({
  ...DEFAULT_TEMPLATE_SETTINGS,
  ...partial,
  margins: { ...DEFAULT_TEMPLATE_SETTINGS.margins, ...partial.margins },
  spacing: { ...DEFAULT_TEMPLATE_SETTINGS.spacing, ...partial.spacing },
  fontSize: { ...DEFAULT_TEMPLATE_SETTINGS.fontSize, ...partial.fontSize },
  sidebar: {
    spacing: { ...DEFAULT_TEMPLATE_SETTINGS.sidebar.spacing, ...partial.sidebar?.spacing },
    fontSize: { ...DEFAULT_TEMPLATE_SETTINGS.sidebar.fontSize, ...partial.sidebar?.fontSize },
  },
});

const ResumeBuilderContent = () => {
  const { t } = useTranslations();
  const { uiLanguage, contentLanguage } = useLanguage();
  const [notificationDialog, setNotificationDialog] = useState<{
    title: string;
    description: string;
    variant: NonNullable<ConfirmDialogProps['variant']>;
  } | null>(null);

  const showNotification = useCallback(
    (
      description: string,
      variant: NonNullable<ConfirmDialogProps['variant']> = 'default',
      title?: string
    ) => {
      const fallbackTitle = variant === 'success' ? t('common.success') : t('common.error');
      setNotificationDialog({
        title: title ?? fallbackTitle,
        description,
        variant,
      });
    },
    [t]
  );

  const initialData = useMemo(() => buildInitialData(t), [t]);
  const [resumeData, setResumeData] = useState<ResumeData>(() => initialData);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSavedData, setLastSavedData] = useState<ResumeData>(() => initialData);
  const [isSaving, setIsSaving] = useState(false);
  const [autosaveError, setAutosaveError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [, setLoadingState] = useState<'idle' | 'loading' | 'loaded' | 'error'>('idle');
  const [templateSettings, setTemplateSettings] =
    useState<TemplateSettings>(DEFAULT_TEMPLATE_SETTINGS);
  const [lastSavedTemplateSettings, setLastSavedTemplateSettings] =
    useState<TemplateSettings>(DEFAULT_TEMPLATE_SETTINGS);
  const { improvedData } = useResumePreview();
  const improvedPreview = improvedData?.data?.resume_preview;
  const improvedCoverLetter = improvedData?.data?.cover_letter;
  const improvedOutreach = improvedData?.data?.outreach_message;
  const searchParams = useSearchParams();
  const router = useRouter();
  const resumeId = searchParams.get('id');

  useEffect(() => {
    if (resumeId || hasUnsavedChanges || improvedPreview) {
      return;
    }
    const savedDraft = localStorage.getItem(LEGACY_RESUME_DRAFT_KEY);
    if (savedDraft) {
      return;
    }
    setResumeData(initialData);
    setLastSavedData(initialData);
  }, [initialData, resumeId, hasUnsavedChanges, improvedPreview]);

  // One-time migration: copy the legacy global draft key into the new
  // per-resume key the first time we load any resume that has an ID.
  // This ensures users who had an in-progress draft under the global key
  // don't lose it after the rollout, while preventing future overwrites
  // when switching between resumes.
  useEffect(() => {
    if (!resumeId || typeof window === 'undefined') return;
    const perResumeKey = resumeDraftKey(resumeId);
    if (window.localStorage.getItem(perResumeKey)) return;
    const legacy = window.localStorage.getItem(LEGACY_RESUME_DRAFT_KEY);
    if (!legacy) return;
    try {
      window.localStorage.setItem(perResumeKey, legacy);
      window.localStorage.removeItem(LEGACY_RESUME_DRAFT_KEY);
    } catch {
      // ignore
    }
  }, [resumeId]);

  // Tab state
  const [activeTab, setActiveTab] = useState<TabId>('checklist');

  // Remarks (client-side only)
  const [remarks, setRemarks] = useState<string>('');
  const [remarksEnabled, setRemarksEnabled] = useState<boolean>(false);
  const [checklistDone, setChecklistDone] = useState(false);

  // Cover letter & outreach state
  const [coverLetter, setCoverLetter] = useState('');
  const [outreachMessage, setOutreachMessage] = useState('');
  const [isCoverLetterSaving, setIsCoverLetterSaving] = useState(false);
  const [isOutreachSaving, setIsOutreachSaving] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [resumeTitle, setResumeTitle] = useState<string | null>(null);

  // On-demand generation state
  const [isTailoredResume, setIsTailoredResume] = useState(false);
  const [isGeneratingCoverLetter, setIsGeneratingCoverLetter] = useState(false);
  const [isGeneratingOutreach, setIsGeneratingOutreach] = useState(false);
  const [showRegenerateDialog, setShowRegenerateDialog] = useState<
    'cover-letter' | 'outreach' | null
  >(null);

  // JD comparison state
  const [jobDescription, setJobDescription] = useState<string | null>(null);
  const [jobKeywords, setJobKeywords] = useState<JobKeywordsResponse | null>(null);
  const [jdMatchRefreshKey, setJdMatchRefreshKey] = useState(0);
  const [isMasterResume, setIsMasterResume] = useState(false);

  // Tailor diff history — per-resume log persisted in localStorage
  const [tailorDiffHistory, setTailorDiffHistory] = useState<TailorDiffEntry[]>([]);
  const [isAdjustingTailor, setIsAdjustingTailor] = useState(false);
  const [tailorAdjustWarnings, setTailorAdjustWarnings] = useState<string[]>([]);
  // Server-backed history is a live control surface (revert/reword a past
  // change); the legacy localStorage log has no server record to write back
  // to, so it stays read-only.
  const [tailorHistoryIsServerBacked, setTailorHistoryIsServerBacked] = useState(false);

  // AI Regenerate wizard
  const regenerateWizard = useRegenerateWizard({
    resumeId: resumeId || '',
    outputLanguage: contentLanguage,
    onSuccess: async () => {
      // Reload resume data after applying changes
      if (!resumeId) {
        return;
      }

      try {
        const data = await fetchResume(resumeId);
        // Update resume title for downloads
        setResumeTitle(data.title ?? null);
        if (data.processed_resume) {
          setResumeData(data.processed_resume as ResumeData);
          setLastSavedData(data.processed_resume as ResumeData);
          setHasUnsavedChanges(false);
        }
      } catch (error) {
        console.error('Failed to reload resume after applying regenerated changes:', error);
        showNotification(t('builder.alerts.reloadFailed'), 'danger');
        throw error;
      }
    },
    onError: (errorMessage) => {
      console.error('Error during regeneration or applying regenerated changes:', errorMessage);

      if (/network|fetch/i.test(errorMessage) || errorMessage.includes('Failed to fetch')) {
        showNotification(t('builder.regenerate.errors.networkError'), 'danger');
        return;
      }

      if (/resume content changed|uniquely matched|please regenerate/i.test(errorMessage)) {
        showNotification(t('builder.regenerate.errors.resumeChanged'), 'danger');
        return;
      }

      if (/generate/i.test(errorMessage)) {
        showNotification(t('builder.regenerate.errors.generationFailed'), 'danger');
        return;
      }

      showNotification(t('builder.regenerate.errors.applyFailed'), 'danger');
    },
  });

  // Build regenerate items from resume data
  const experienceItemsForRegenerate: RegenerateItemInput[] = useMemo(() => {
    return (resumeData.workExperience || []).map((exp, idx) => ({
      item_id: `exp_${idx}`,
      item_type: 'experience' as const,
      title: exp.title ?? '',
      subtitle: exp.company || undefined,
      current_content: Array.isArray(exp.description) ? exp.description : [],
    }));
  }, [resumeData.workExperience]);

  const researchItemsForRegenerate: RegenerateItemInput[] = useMemo(() => {
    return (resumeData.research || []).map((item, idx) => ({
      item_id: `res_${idx}`,
      item_type: 'research' as const,
      title: item.title ?? '',
      subtitle: item.company || undefined,
      current_content: Array.isArray(item.description) ? item.description : [],
    }));
  }, [resumeData.research]);

  const projectItemsForRegenerate: RegenerateItemInput[] = useMemo(() => {
    return (resumeData.personalProjects || []).map((proj, idx) => ({
      item_id: `proj_${idx}`,
      item_type: 'project' as const,
      title: proj.name ?? '',
      subtitle: proj.role || undefined,
      current_content: Array.isArray(proj.description) ? proj.description : [],
    }));
  }, [resumeData.personalProjects]);

  const skillsItemForRegenerate: RegenerateItemInput | null = useMemo(() => {
    const skills = resumeData.additional?.technicalSkills;
    if (skills && skills.length > 0) {
      return {
        item_id: 'skills',
        item_type: 'skills' as const,
        title: t('builder.regenerate.selectDialog.skills'),
        current_content: skills,
      };
    }
    return null;
  }, [resumeData.additional?.technicalSkills, t]);

  const profilePhotoForPreview = useMemo(() => {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('profile_photo');
  }, []);

  // Load template settings from localStorage as an instant local cache — the
  // API-backed load below (loadResumeData) overrides this with the durable,
  // server-persisted value once it resolves, so this is only a fallback for
  // the brief window before that request completes (or if it fails).
  useEffect(() => {
    const perResumeKey = resumeId ? `resume_builder_settings_${resumeId}` : null;
    const raw =
      (perResumeKey && localStorage.getItem(perResumeKey)) ??
      localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw) {
      try {
        const merged = mergeTemplateSettings(JSON.parse(raw));
        setTemplateSettings(merged);
        setLastSavedTemplateSettings(merged);
      } catch {
        // Use defaults
      }
    }
  }, [resumeId]);

  // Increment refresh key each time the JD Match tab becomes active
  useEffect(() => {
    if (activeTab === 'jd-match') {
      setJdMatchRefreshKey((k) => k + 1);
    }
  }, [activeTab]);

  // Load remarks when resumeId changes
  useEffect(() => {
    if (!resumeId) {
      setRemarks('');
      setRemarksEnabled(false);
      return;
    }
    try {
      const raw = localStorage.getItem(remarksKey(resumeId));
      if (raw) {
        const parsed = JSON.parse(raw) as { enabled?: boolean; text?: string };
        setRemarks(parsed.text ?? '');
        setRemarksEnabled(Boolean(parsed.enabled));
      } else {
        setRemarks('');
        setRemarksEnabled(false);
      }
    } catch {
      setRemarks('');
      setRemarksEnabled(false);
    }
  }, [resumeId]);

  // Load cover letter draft (browser refresh / restart recovery).
  // Runs once per resumeId; if a draft exists, it wins over whatever the
  // API load below later sets, because the user's local edits are newer
  // than any persisted backend copy until they explicitly save.
  useEffect(() => {
    if (!resumeId || typeof window === 'undefined') return;
    const stored = window.localStorage.getItem(coverLetterDraftKey(resumeId));
    if (stored !== null) {
      setCoverLetter(stored);
    }
  }, [resumeId]);

  // Seed the tailor history from the legacy localStorage log so resumes
  // tailored before it moved server-side still show their sessions. The API
  // load above overwrites this whenever the server has a record.
  useEffect(() => {
    // Reset first: switching resumes must not carry the previous one's
    // server-backed flag, or a legacy history would look editable.
    setTailorHistoryIsServerBacked(false);
    setTailorAdjustWarnings([]);
    if (!resumeId || typeof window === 'undefined') {
      setTailorDiffHistory([]);
      return;
    }
    try {
      const raw = window.localStorage.getItem(tailorDiffKey(resumeId));
      setTailorDiffHistory(raw ? (JSON.parse(raw) as TailorDiffEntry[]) : []);
    } catch {
      setTailorDiffHistory([]);
    }
  }, [resumeId]);

  // Persist cover letter draft to localStorage on every change.
  useEffect(() => {
    if (!resumeId || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(coverLetterDraftKey(resumeId), coverLetter);
    } catch {
      // Quota / privacy mode — ignore
    }
  }, [resumeId, coverLetter]);

  // Load outreach draft.
  useEffect(() => {
    if (!resumeId || typeof window === 'undefined') return;
    const stored = window.localStorage.getItem(outreachDraftKey(resumeId));
    if (stored !== null) {
      setOutreachMessage(stored);
    }
  }, [resumeId]);

  // Persist outreach draft.
  useEffect(() => {
    if (!resumeId || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(outreachDraftKey(resumeId), outreachMessage);
    } catch {
      // ignore
    }
  }, [resumeId, outreachMessage]);

  // Compute remarks accent: red when there's actual content; green otherwise
  const remarksAccent: 'red' | 'green' =
    remarksEnabled && remarks.trim().length > 0 ? 'red' : 'green';
  const checklistAccent: 'green' | undefined = checklistDone ? 'green' : undefined;

  /**
   * One-time adoption of the browser-local tailoring log.
   *
   * Before the history moved server-side it lived only in localStorage, which
   * means those sessions have no server record to write a revert back to — so
   * they would render as a plain, unexplained read-only list. Pushing them up
   * once gives them the same controls as new sessions. The server never
   * overwrites history it already holds, so a failure here is non-fatal: the
   * tab simply stays read-only.
   */
  const adoptLegacyTailorHistory = useCallback(async (id: string) => {
    if (typeof window === 'undefined') return;
    let legacy: TailorDiffEntry[] = [];
    try {
      const raw = window.localStorage.getItem(tailorDiffKey(id));
      legacy = raw ? (JSON.parse(raw) as TailorDiffEntry[]) : [];
    } catch {
      return;
    }
    if (legacy.length === 0) return;

    try {
      const result = await importTailorHistory(id, legacy);
      if (result.tailor_history.length > 0) {
        setTailorDiffHistory(result.tailor_history as TailorDiffEntry[]);
        setTailorHistoryIsServerBacked(true);
      }
    } catch (err) {
      console.error('Could not adopt local tailoring history:', err);
    }
  }, []);

  // Warn user before leaving with unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    const loadResumeData = async () => {
      setLoadingState('loading');

      // Priority 1: Fetch from API if ID is in URL (most reliable)
      if (resumeId) {
        try {
          const data = await fetchResume(resumeId);
          // Track if this is a tailored resume (has parent_id)
          setIsTailoredResume(Boolean(data.parent_id));
          setIsMasterResume(Boolean(data.is_master));
          // Store resume title for downloads
          setResumeTitle(data.title ?? null);
          // Server-persisted template settings are the durable source of truth;
          // this overrides whatever the localStorage cache set moments ago.
          if (data.template_settings) {
            const merged = mergeTemplateSettings(data.template_settings);
            setTemplateSettings(merged);
            setLastSavedTemplateSettings(merged);
            localStorage.setItem(`resume_builder_settings_${resumeId}`, JSON.stringify(merged));
          }
          // Load cover letter and outreach message if available
          if (data.cover_letter) {
            setCoverLetter(data.cover_letter);
          }
          if (data.outreach_message) {
            setOutreachMessage(data.outreach_message);
          }
          // Tailor history is server-persisted (like the cover letter), so the
          // Tailor tab survives a cleared cache or a different browser. It wins
          // over the legacy localStorage copy the effect below may have set.
          if (data.tailor_history && data.tailor_history.length > 0) {
            setTailorDiffHistory(data.tailor_history as TailorDiffEntry[]);
            setTailorHistoryIsServerBacked(true);
          } else {
            // Sessions tailored before the history moved server-side only exist
            // in this browser. Adopt them once so they get the same editable
            // controls; the server refuses to overwrite anything it already has,
            // so this is safe to attempt on every load.
            void adoptLegacyTailorHistory(resumeId);
          }
          // Prefer processed_resume if available
          if (data.processed_resume) {
            setResumeData(data.processed_resume as ResumeData);
            setLastSavedData(data.processed_resume as ResumeData);
            setLoadingState('loaded');
            return;
          }
          // Fallback to parsing raw content
          if (data.raw_resume?.content) {
            try {
              const parsed = JSON.parse(data.raw_resume.content);
              setResumeData(parsed);
              setLastSavedData(parsed);
              setLoadingState('loaded');
              return;
            } catch {
              // Raw content is markdown, not JSON
            }
          }
        } catch (err) {
          console.error('Failed to load resume from API:', err);
        }
      }

      // Priority 2: Improved Data from Context (Tailor Flow)
      if (improvedPreview) {
        setResumeData(improvedPreview);
        setLastSavedData(improvedPreview);
        // Also load cover letter and outreach if present
        if (improvedCoverLetter) {
          setCoverLetter(improvedCoverLetter);
        }
        if (improvedOutreach) {
          setOutreachMessage(improvedOutreach);
        }
        // Persist to localStorage as backup (per-resume when we have an id)
        localStorage.setItem(draftKeyFor(resumeId), JSON.stringify(improvedPreview));
        setLoadingState('loaded');
        return;
      }

      // Priority 3: Restore from localStorage (browser refresh recovery)
      const draftKey = draftKeyFor(resumeId);
      const savedDraft = localStorage.getItem(draftKey);
      if (savedDraft) {
        try {
          const parsed = JSON.parse(savedDraft);
          setResumeData(parsed);
          setLastSavedData(parsed);
          setHasUnsavedChanges(true); // Mark as unsaved since it's a draft
          setLoadingState('loaded');
          return;
        } catch {
          localStorage.removeItem(draftKey);
        }
      }

      // Fallback: Use initial data
      setLoadingState('loaded');
    };

    loadResumeData();
  }, [improvedPreview, improvedCoverLetter, improvedOutreach, resumeId, adoptLegacyTailorHistory]);

  // Fetch job description when we have a tailored resume
  useEffect(() => {
    let cancelled = false;

    const loadJobDescription = async () => {
      if (isTailoredResume && resumeId) {
        try {
          const data = await fetchJobDescription(resumeId);
          if (!cancelled) {
            setJobDescription(data.content);
            setJobKeywords(data.job_keywords ?? null);
          }
        } catch (err) {
          // JD might not be available for older resumes
          if (!cancelled) {
            console.warn('Could not fetch job description:', err);
            setJobDescription(null);
            setJobKeywords(null);
          }
        }
      } else {
        // Clear job description when switching to non-tailored resume
        setJobDescription(null);
        setJobKeywords(null);
      }
    };

    loadJobDescription();
    return () => {
      cancelled = true;
    };
  }, [isTailoredResume, resumeId]);

  const handleUpdate = useCallback(
    (newData: ResumeData) => {
      setResumeData(newData);
      setHasUnsavedChanges(true);
      // Auto-save draft to localStorage (per-resume when we have an id)
      localStorage.setItem(draftKeyFor(resumeId), JSON.stringify(newData));
    },
    [resumeId]
  );

  const handleSettingsChange = useCallback((newSettings: TemplateSettings) => {
    setTemplateSettings(newSettings);
    setHasUnsavedChanges(true);
  }, []);

  const handleApplyMasterSettings = useCallback(() => {
    const stored = localStorage.getItem(MASTER_SETTINGS_KEY);
    if (!stored) return;
    try {
      const parsed = JSON.parse(stored) as Partial<TemplateSettings>;
      setTemplateSettings({
        ...DEFAULT_TEMPLATE_SETTINGS,
        ...parsed,
        margins: { ...DEFAULT_TEMPLATE_SETTINGS.margins, ...(parsed.margins ?? {}) },
        spacing: { ...DEFAULT_TEMPLATE_SETTINGS.spacing, ...(parsed.spacing ?? {}) },
        fontSize: { ...DEFAULT_TEMPLATE_SETTINGS.fontSize, ...(parsed.fontSize ?? {}) },
      });
      setHasUnsavedChanges(true);
    } catch {
      // ignore corrupt data
    }
  }, []);

  // Capture the current template + formatting settings as the user's personal
  // defaults. Persisted immediately (independent of Save) so Reset can restore them.
  const handleSetDefaults = useCallback(() => {
    localStorage.setItem(USER_DEFAULTS_KEY, JSON.stringify(templateSettings));
    showNotification(t('builder.formatting.defaultsSaved'), 'success');
  }, [templateSettings, showNotification, t]);

  // Reset to the user's saved personal defaults, falling back to the factory
  // DEFAULT_TEMPLATE_SETTINGS when none are saved or the stored value is corrupt.
  const handleResetSettings = useCallback(() => {
    const stored = typeof window !== 'undefined' ? localStorage.getItem(USER_DEFAULTS_KEY) : null;
    if (!stored) {
      setTemplateSettings(DEFAULT_TEMPLATE_SETTINGS);
      setHasUnsavedChanges(true);
      return;
    }
    try {
      const parsed = JSON.parse(stored) as Partial<TemplateSettings>;
      setTemplateSettings(mergeTemplateSettings(parsed));
      setHasUnsavedChanges(true);
    } catch {
      setTemplateSettings(DEFAULT_TEMPLATE_SETTINGS);
      setHasUnsavedChanges(true);
    }
  }, []);

  const handleSave = useCallback(
    async ({ silent = false }: { silent?: boolean } = {}) => {
      if (!resumeId) {
        // Autosave has nothing to save against yet (no id) — staying quiet here
        // avoids a modal firing on every keystroke in the unsaved-draft flow.
        if (!silent) showNotification(t('builder.alerts.saveNotAvailable'), 'warning');
        return;
      }
      try {
        setIsSaving(true);
        setAutosaveError(null);
        const nextData = await updateResume(resumeId, resumeData);
        // sectionMeta (column assignments, order, visibility) is frontend-only layout
        // state that the backend does not persist. Re-apply it from the outgoing data
        // so column placements are not lost on save.
        const mergedData: ResumeData = resumeData.sectionMeta
          ? { ...nextData, sectionMeta: resumeData.sectionMeta }
          : nextData;
        setResumeData(mergedData);
        setLastSavedData(mergedData);
        setHasUnsavedChanges(false);
        localStorage.setItem(draftKeyFor(resumeId), JSON.stringify(mergedData));
        // Persist this resume's template settings so they're restored on the next visit.
        // localStorage is an instant local cache; the backend call right after is the
        // durable source of truth (survives cleared browser data / a different device).
        const settingsKey = `resume_builder_settings_${resumeId}`;
        localStorage.setItem(settingsKey, JSON.stringify(templateSettings));
        if (isMasterResume) {
          localStorage.setItem(MASTER_SETTINGS_KEY, JSON.stringify(templateSettings));
        }
        setLastSavedTemplateSettings(templateSettings);
        localStorage.setItem('backup_pending', 'true');
        try {
          await updateTemplateSettings(resumeId, templateSettings);
        } catch (settingsError) {
          // Non-fatal: the resume content itself saved fine, and the localStorage
          // cache above still lets this browser render correctly for now.
          console.error('Failed to persist template settings server-side:', settingsError);
        }
      } catch (error) {
        console.error('Failed to save resume:', error);
        // A modal on every failed autosave would interrupt typing, so autosave
        // reports inline and leaves hasUnsavedChanges set — the next edit retries
        // and the beforeunload guard still fires if the user leaves.
        if (silent) {
          setAutosaveError(t('builder.alerts.saveFailed'));
        } else {
          showNotification(t('builder.alerts.saveFailed'), 'danger');
        }
      } finally {
        setIsSaving(false);
      }
    },
    [resumeId, resumeData, templateSettings, isMasterResume, showNotification, t]
  );

  // Autosave: debounced so a burst of typing becomes one request. Keyed on
  // hasUnsavedChanges, which only ever goes true from a real user edit (the
  // loaders set it false), so this cannot fire while a resume is loading.
  // `isSaving` in the deps means a change made mid-save reschedules rather than
  // racing the in-flight request.
  useEffect(() => {
    if (!resumeId || !hasUnsavedChanges || isSaving) return;
    const timer = setTimeout(() => {
      void handleSave({ silent: true });
    }, AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [resumeId, hasUnsavedChanges, isSaving, resumeData, templateSettings, handleSave]);

  /**
   * Revert or reword one of a past tailoring session's changes, from the
   * Tailor tab. The server applies the decision to the resume we send (our live
   * copy, so unsaved edits aren't clobbered), persists both the resume and the
   * updated decision state, and hands back the result — which becomes the new
   * saved baseline here, since it is now what the database holds.
   */
  const handleAdjustTailorHistory = useCallback(
    async (entryIndex: number, adjustments: ChangeAdjustment[]) => {
      if (!resumeId) {
        showNotification(t('builder.alerts.saveNotAvailable'), 'warning');
        return;
      }
      setIsAdjustingTailor(true);
      setTailorAdjustWarnings([]);
      try {
        const result = await adjustTailorHistory(resumeId, entryIndex, resumeData, adjustments);
        // sectionMeta is frontend-only layout state the backend never stores;
        // re-apply it so column placements survive, exactly as handleSave does.
        const merged: ResumeData = resumeData.sectionMeta
          ? { ...result.processed_resume, sectionMeta: resumeData.sectionMeta }
          : result.processed_resume;
        setResumeData(merged);
        setLastSavedData(merged);
        setHasUnsavedChanges(false);
        setTailorDiffHistory(result.tailor_history as TailorDiffEntry[]);
        setTailorAdjustWarnings(result.warnings ?? []);
        try {
          localStorage.setItem(draftKeyFor(resumeId), JSON.stringify(merged));
        } catch {
          // Quota / privacy mode — the server copy is the durable one.
        }
      } finally {
        setIsAdjustingTailor(false);
      }
    },
    [resumeId, resumeData, showNotification, t]
  );

  const handleReset = () => {
    setResumeData(lastSavedData);
    setTemplateSettings(lastSavedTemplateSettings);
    setHasUnsavedChanges(false);
    localStorage.setItem(draftKeyFor(resumeId), JSON.stringify(lastSavedData));
  };

  const getCompanyFromTitle = (title: string | null | undefined): string | null => {
    if (!title) return null;
    const atIdx = title.lastIndexOf(' @ ');
    return atIdx !== -1 ? title.substring(atIdx + 3).trim() : null;
  };

  const handleDownload = async () => {
    if (!resumeId) {
      showNotification(t('builder.alerts.downloadNotAvailable'), 'warning');
      return;
    }
    try {
      setIsDownloading(true);
      const profilePhoto =
        typeof window !== 'undefined' ? localStorage.getItem('profile_photo') : null;
      const blob = await downloadResumePdf(
        resumeId,
        templateSettings,
        uiLanguage,
        profilePhoto ?? undefined,
        resumeData
      );
      const userName = resumeData.personalInfo?.name?.trim() || null;
      const targetCompany =
        resumeData.personalInfo?.targetCompany?.trim() || getCompanyFromTitle(resumeTitle);
      const targetJobTitle = resumeData.personalInfo?.targetJobTitle?.trim() || null;
      const filename = buildResumeFilename(
        userName,
        targetCompany,
        resumeId,
        'resume',
        targetJobTitle
      );
      downloadBlobAsFile(blob, filename);
      showNotification(t('builder.alerts.downloadSuccess'), 'success');
    } catch (error) {
      console.error('Failed to download resume:', error);
      if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        const fallbackUrl = getResumePdfUrl(resumeId, templateSettings, uiLanguage);
        const didOpen = openUrlInNewTab(fallbackUrl);
        if (!didOpen) {
          showNotification(t('common.popupBlocked', { url: fallbackUrl }), 'warning');
        }
        return;
      }
      let errorMessage = t('builder.alerts.downloadFailed');
      if (error instanceof Error && error.message) {
        errorMessage = `${t('builder.alerts.downloadFailed')}: ${error.message}`;
      }
      showNotification(errorMessage, 'danger');
    } finally {
      setIsDownloading(false);
    }
  };

  // Cover letter handlers
  const handleSaveCoverLetter = async () => {
    if (!resumeId) return;
    try {
      setIsCoverLetterSaving(true);
      await updateCoverLetter(resumeId, coverLetter);
      showNotification(t('builder.alerts.coverLetterSaveSuccess'), 'success');
    } catch (error) {
      console.error('Failed to save cover letter:', error);
      showNotification(t('builder.alerts.coverLetterSaveFailed'), 'danger');
    } finally {
      setIsCoverLetterSaving(false);
    }
  };

  const handleDownloadCoverLetter = async () => {
    if (!resumeId) {
      showNotification(t('builder.alerts.coverLetterDownloadRequiresResume'), 'warning');
      return;
    }
    if (!coverLetter) {
      showNotification(t('builder.alerts.coverLetterMissing'), 'warning');
      return;
    }
    try {
      setIsDownloading(true);
      const blob = await downloadCoverLetterPdf(resumeId, templateSettings.pageSize, uiLanguage);
      const userName = resumeData.personalInfo?.name?.trim() || null;
      const targetCompany =
        resumeData.personalInfo?.targetCompany?.trim() || getCompanyFromTitle(resumeTitle);
      const targetJobTitle = resumeData.personalInfo?.targetJobTitle?.trim() || null;
      const filename = buildResumeFilename(
        userName,
        targetCompany,
        resumeId,
        'cover-letter',
        targetJobTitle
      );
      downloadBlobAsFile(blob, filename);
    } catch (error) {
      console.error('Failed to download cover letter:', error);
      if (error instanceof TypeError && error.message.includes('Failed to fetch')) {
        const fallbackUrl = getCoverLetterPdfUrl(resumeId, templateSettings.pageSize, uiLanguage);
        const didOpen = openUrlInNewTab(fallbackUrl);
        if (!didOpen) {
          showNotification(t('common.popupBlocked', { url: fallbackUrl }), 'warning');
        }
        return;
      }
      const errorMessage = error instanceof Error ? error.message : t('common.unknown');
      showNotification(
        t('builder.alerts.coverLetterDownloadFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsDownloading(false);
    }
  };

  // Outreach handlers
  const handleSaveOutreach = async () => {
    if (!resumeId) return;
    try {
      setIsOutreachSaving(true);
      await updateOutreachMessage(resumeId, outreachMessage);
      showNotification(t('builder.alerts.outreachSaveSuccess'), 'success');
    } catch (error) {
      console.error('Failed to save outreach message:', error);
      showNotification(t('builder.alerts.outreachSaveFailed'), 'danger');
    } finally {
      setIsOutreachSaving(false);
    }
  };

  const handleCopyOutreach = async () => {
    try {
      await navigator.clipboard.writeText(outreachMessage);
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    } catch (error) {
      console.error('Failed to copy:', error);
    }
  };

  // On-demand generation handlers
  const doGenerateCoverLetter = async () => {
    if (!resumeId) return;
    setIsGeneratingCoverLetter(true);
    setShowRegenerateDialog(null);
    try {
      const content = await generateCoverLetter(resumeId);
      setCoverLetter(content);
    } catch (error) {
      console.error('Failed to generate cover letter:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      showNotification(
        t('builder.alerts.coverLetterGenerateFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsGeneratingCoverLetter(false);
    }
  };

  const handleGenerateCoverLetter = () => {
    if (!resumeId) return;
    // If content exists, show confirmation dialog
    if (coverLetter) {
      setShowRegenerateDialog('cover-letter');
      return;
    }
    doGenerateCoverLetter();
  };

  const doGenerateOutreach = async () => {
    if (!resumeId) return;
    setIsGeneratingOutreach(true);
    setShowRegenerateDialog(null);
    try {
      const content = await generateOutreachMessage(resumeId);
      setOutreachMessage(content);
    } catch (error) {
      console.error('Failed to generate outreach message:', error);
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      showNotification(
        t('builder.alerts.outreachGenerateFailed', { error: errorMessage }),
        'danger'
      );
    } finally {
      setIsGeneratingOutreach(false);
    }
  };

  const handleGenerateOutreach = () => {
    if (!resumeId) return;
    // If content exists, show confirmation dialog
    if (outreachMessage) {
      setShowRegenerateDialog('outreach');
      return;
    }
    doGenerateOutreach();
  };

  return (
    <div className="h-screen w-full bg-background flex justify-center items-center p-4 md:p-8">
      {/* Main Container */}
      <div className="w-full h-full max-w-[90%] md:max-w-[95%] xl:max-w-[1800px] border border-black bg-background shadow-sw-lg flex flex-col">
        {/* Header Section */}
        <div className="border-b border-black bg-background no-print py-3 px-6 md:px-8">
          {/* Top Row: Back button and Actions */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-4 flex-wrap">
                <Button
                  variant="link"
                  onClick={() => router.push('/dashboard')}
                  className="-ml-1 h-7 py-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {t('nav.backToDashboard')}
                </Button>
                <h1 className="font-serif text-xl md:text-2xl text-black tracking-tight uppercase leading-none">
                  {t('nav.builder')}
                </h1>
                {(resumeData.personalInfo?.targetJobTitle ||
                  resumeData.personalInfo?.targetCompany) && (
                  <span className="text-xs font-mono text-steel-grey uppercase tracking-wider truncate">
                    <span className="text-black font-bold">
                      {resumeData.personalInfo?.targetJobTitle || '—'}
                    </span>
                    {resumeData.personalInfo?.targetCompany && (
                      <>
                        {' @ '}
                        <span className="text-black font-bold">
                          {resumeData.personalInfo.targetCompany}
                        </span>
                      </>
                    )}
                  </span>
                )}
                <span className="text-xs font-mono text-blue-700 uppercase tracking-wide font-bold">
                  {'// '}
                  {resumeId ? t('builder.editMode') : t('builder.createAndPreview')}
                </span>
                {/* Autosave status. Edits persist on their own, so this reports
                    rather than prompts — the only actionable state is failure. */}
                {resumeId &&
                  (autosaveError ? (
                    <span className="flex items-center gap-1 text-xs font-mono text-destructive bg-[#FEF2F2] px-2 py-1 border border-destructive">
                      <AlertTriangle className="w-3 h-3" />
                      {t('builder.autosave.failed')}
                    </span>
                  ) : isSaving || hasUnsavedChanges ? (
                    <span className="flex items-center gap-1 text-xs font-mono text-steel-grey bg-paper-tint px-2 py-1 border border-black">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      {t('builder.autosave.saving')}
                    </span>
                  ) : (
                    <span className="flex items-center gap-1 text-xs font-mono text-success bg-[#F0FDF4] px-2 py-1 border border-success">
                      <Check className="w-3 h-3" />
                      {t('builder.autosave.saved')}
                    </span>
                  ))}
                {!resumeId && hasUnsavedChanges && (
                  <span className="flex items-center gap-1 text-xs font-mono text-amber-600 dark:text-amber-300 bg-amber-50 dark:bg-amber-950 px-2 py-1 border border-amber-200 dark:border-amber-800">
                    <AlertTriangle className="w-3 h-3" />
                    {t('builder.unsavedDraft')}
                  </span>
                )}
              </div>
            </div>

            <div className="flex gap-3 items-center mt-2 md:mt-0">
              {/* Resume tab actions */}
              {activeTab === 'resume' && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => regenerateWizard.startRegenerate()}
                    disabled={!resumeId}
                  >
                    <Sparkles className="w-4 h-4" />
                    {t('builder.regenerate.buttonLabel')}
                  </Button>
                  <Button
                    variant="warning"
                    size="sm"
                    onClick={handleReset}
                    disabled={!hasUnsavedChanges}
                  >
                    <RotateCcw className="w-4 h-4" />
                    {t('common.reset')}
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => void handleSave()}
                    disabled={!resumeId || isSaving}
                  >
                    <Save className="w-4 h-4" />
                    {isSaving ? t('common.saving') : t('common.save')}
                  </Button>
                  <Button
                    variant="success"
                    size="sm"
                    onClick={handleDownload}
                    disabled={!resumeId || isDownloading}
                  >
                    <Download className="w-4 h-4" />
                    {isDownloading ? t('common.generating') : t('common.download')}
                  </Button>
                </>
              )}

              {/* Cover letter tab actions */}
              {activeTab === 'cover-letter' && coverLetter && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleGenerateCoverLetter}
                    disabled={isGeneratingCoverLetter}
                  >
                    {isGeneratingCoverLetter ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    {t('coverLetter.regenerate')}
                  </Button>
                  <Button
                    variant="success"
                    size="sm"
                    onClick={handleDownloadCoverLetter}
                    disabled={!resumeId || isDownloading}
                  >
                    <Download className="w-4 h-4" />
                    {isDownloading ? t('common.generating') : t('common.download')}
                  </Button>
                </>
              )}

              {/* Outreach tab actions */}
              {activeTab === 'outreach' && outreachMessage && (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleGenerateOutreach}
                    disabled={isGeneratingOutreach}
                  >
                    {isGeneratingOutreach ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Sparkles className="w-4 h-4" />
                    )}
                    {t('outreach.regenerate')}
                  </Button>
                  <Button variant="success" size="sm" onClick={handleCopyOutreach}>
                    {isCopied ? (
                      <>
                        <Check className="w-4 h-4" />
                        {t('outreach.copied')}
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        {t('outreach.copyToClipboard')}
                      </>
                    )}
                  </Button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 bg-black gap-[1px] flex-1 min-h-0">
          {/* Left Panel: Editor */}
          <div className="bg-background p-6 md:p-8 overflow-y-auto no-print">
            <div className="max-w-3xl mx-auto space-y-6">
              <div className="flex items-center gap-2 border-b-2 border-black pb-2">
                <div
                  className={`w-3 h-3 ${
                    activeTab === 'remarks'
                      ? remarksAccent === 'red'
                        ? 'bg-red-600'
                        : 'bg-green-700'
                      : activeTab === 'tailor'
                        ? 'bg-blue-700'
                        : 'bg-blue-700'
                  }`}
                />
                <h2 className="font-mono text-lg font-bold uppercase tracking-wider">
                  {activeTab === 'checklist' && 'Checklist Guidance'}
                  {activeTab === 'resume' && t('builder.leftPanel.editorPanel')}
                  {activeTab === 'cover-letter' && t('builder.leftPanel.coverLetterEditor')}
                  {activeTab === 'outreach' && t('builder.leftPanel.outreachEditor')}
                  {activeTab === 'jd-match' && t('builder.leftPanel.jdMatchAnalysis')}
                  {activeTab === 'remarks' && 'Remarks Editor'}
                  {activeTab === 'tailor' && 'Tailor History'}
                </h2>
              </div>

              {/* Resume Editor */}
              {activeTab === 'resume' && (
                <>
                  <FormattingControls
                    settings={templateSettings}
                    onChange={handleSettingsChange}
                    isMasterResume={isMasterResume}
                    onApplyMasterSettings={handleApplyMasterSettings}
                    onSetDefaults={handleSetDefaults}
                    onReset={handleResetSettings}
                  />
                  <ResumeForm
                    resumeData={resumeData}
                    onUpdate={handleUpdate}
                    isTailoredResume={isTailoredResume}
                    template={templateSettings.template}
                  />
                </>
              )}

              {/* Cover Letter Editor */}
              {activeTab === 'cover-letter' &&
                (coverLetter ? (
                  <CoverLetterEditor
                    content={coverLetter}
                    onChange={setCoverLetter}
                    onSave={handleSaveCoverLetter}
                    isSaving={isCoverLetterSaving}
                  />
                ) : (
                  <GeneratePrompt
                    type="cover-letter"
                    isGenerating={isGeneratingCoverLetter}
                    onGenerate={handleGenerateCoverLetter}
                    isTailoredResume={isTailoredResume}
                  />
                ))}

              {/* Outreach Editor */}
              {activeTab === 'outreach' &&
                (outreachMessage ? (
                  <OutreachEditor
                    content={outreachMessage}
                    onChange={setOutreachMessage}
                    onSave={handleSaveOutreach}
                    isSaving={isOutreachSaving}
                  />
                ) : (
                  <GeneratePrompt
                    type="outreach"
                    isGenerating={isGeneratingOutreach}
                    onGenerate={handleGenerateOutreach}
                    isTailoredResume={isTailoredResume}
                  />
                ))}

              {/* JD Match Info Panel */}
              {activeTab === 'jd-match' && (
                <div className="space-y-4">
                  <div className="border-2 border-black bg-white p-4">
                    <h3 className="font-mono text-sm font-bold uppercase mb-2">
                      {t('builder.jdMatch.aboutTitle')}
                    </h3>
                    <p className="text-sm text-ink-soft leading-relaxed">
                      {t('builder.jdMatch.aboutDescription')}
                    </p>
                  </div>

                  <div className="border-2 border-black bg-background p-4">
                    <h3 className="font-mono text-sm font-bold uppercase mb-2">
                      {t('builder.jdMatch.highlightedKeywordsTitle')}
                    </h3>
                    <p className="text-sm text-ink-soft leading-relaxed">
                      {(() => {
                        const template = t(
                          'builder.jdMatch.highlightedKeywordsDescriptionTemplate'
                        );
                        const parts = template.split('__COLOR__');
                        if (parts.length < 2) return template;
                        return (
                          <>
                            {parts[0]}
                            <mark className="bg-yellow-200 px-1">
                              {t('builder.jdMatch.highlightColor')}
                            </mark>
                            {parts.slice(1).join('__COLOR__')}
                          </>
                        );
                      })()}
                    </p>
                  </div>

                  <div className="border-2 border-black bg-white p-4">
                    <h3 className="font-mono text-sm font-bold uppercase mb-2">
                      {t('builder.jdMatch.tipsTitle')}
                    </h3>
                    <ul className="text-sm text-ink-soft space-y-1 list-disc list-inside">
                      <li>{t('builder.jdMatch.tips.items.addMissingKeywords')}</li>
                      <li>{t('builder.jdMatch.tips.items.focusTechnicalSkills')}</li>
                      <li>{t('builder.jdMatch.tips.items.matchActionVerbs')}</li>
                    </ul>
                  </div>
                </div>
              )}

              {/* Checklist info panel */}
              {activeTab === 'checklist' && (
                <>
                  <div className="border-2 border-black bg-white p-4">
                    <h3 className="font-mono text-sm font-bold uppercase mb-2">How to use</h3>
                    <p className="text-sm text-ink-soft leading-relaxed">
                      Work through the checklist in the preview panel step by step. Each step
                      focuses on a single aspect of tailoring your resume. Use the Previous and Next
                      buttons to move between steps, and mark each step complete once you&apos;ve
                      addressed its points.
                    </p>
                  </div>
                  <div className="border-2 border-red-600 bg-white p-4">
                    <div className="flex items-start gap-2 mb-2">
                      <h3 className="font-mono text-sm font-bold uppercase text-red-600">
                        Research: People, Culture & Outreach
                      </h3>
                    </div>
                    <p className="text-sm text-ink-soft leading-relaxed mb-2">
                      Before you apply, treat the company like a product you&apos;re about to invest
                      months — or years — of your life in. The job posting, the company&apos;s
                      social media presence, and the recruiter&apos;s own profile are three free
                      intelligence sources most applicants ignore. Reading between the lines here
                      helps you:
                    </p>
                    <ul className="space-y-1">
                      {[
                        'Decide if it’s worth applying at all',
                        'Tailor your application to resonate',
                        'Get your name in front of the right person before the pile of CVs grows',
                      ].map((item, idx) => (
                        <li key={idx} className="flex items-start gap-3">
                          <span className="font-mono text-xs text-steel-grey mt-0.5 flex-shrink-0">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="font-mono text-sm text-ink-soft leading-relaxed">
                            {item}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}

              {/* Remarks editor */}
              {activeTab === 'remarks' && (
                <div className="space-y-4">
                  <div
                    className={`border-2 bg-white p-4 ${
                      remarksAccent === 'red' ? 'border-red-600' : 'border-green-700'
                    }`}
                  >
                    <label className="flex items-center gap-3 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={remarksEnabled}
                        onChange={(e) => {
                          const enabled = e.target.checked;
                          setRemarksEnabled(enabled);
                          if (resumeId) {
                            localStorage.setItem(
                              remarksKey(resumeId),
                              JSON.stringify({ enabled, text: remarks })
                            );
                          }
                        }}
                        className={`w-4 h-4 border-2 border-black rounded-none cursor-pointer ${
                          remarksAccent === 'red' ? 'accent-red-600' : 'accent-green-700'
                        }`}
                      />
                      <span className="font-mono text-sm font-bold uppercase tracking-wider">
                        Enable Remarks
                      </span>
                    </label>
                    <p className="font-mono text-xs text-steel-grey mt-2">
                      Private notes saved locally on this device for this resume. Not exported to
                      the PDF.
                    </p>
                  </div>
                  <div>
                    <Label
                      htmlFor="remarks-textarea"
                      className="font-mono text-xs uppercase tracking-wider text-steel-grey mb-2 block"
                    >
                      Your Remarks
                    </Label>
                    <Textarea
                      id="remarks-textarea"
                      value={remarks}
                      onChange={(e) => {
                        const text = e.target.value;
                        setRemarks(text);
                        if (resumeId) {
                          localStorage.setItem(
                            remarksKey(resumeId),
                            JSON.stringify({ enabled: remarksEnabled, text })
                          );
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') e.stopPropagation();
                      }}
                      disabled={!remarksEnabled}
                      placeholder="Add notes about this application — referral contacts, follow-up dates, salary expectations, recruiter conversations..."
                      rows={12}
                      className={`rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 bg-transparent resize-y disabled:opacity-50 ${
                        remarksAccent === 'red'
                          ? 'border-red-600 focus-visible:border-red-700'
                          : 'border-green-700 focus-visible:border-green-800'
                      }`}
                    />
                  </div>
                </div>
              )}

              {/* Tailor history info panel */}
              {activeTab === 'tailor' && (
                <div className="space-y-4">
                  <div className="border-2 border-black bg-white p-4">
                    <h3 className="font-mono text-sm font-bold uppercase mb-2">About This View</h3>
                    <p className="text-sm text-ink-soft leading-relaxed">
                      This tab shows a log of every time this resume was AI-tailored against a job
                      description. Each session records exactly what changed — skills added or
                      removed, descriptions modified, and any high-risk edits.
                    </p>
                  </div>
                  {tailorDiffHistory.length > 0 && (
                    <div className="border-2 border-blue-700 bg-[#EFF6FF] p-4">
                      <p className="font-mono text-xs text-blue-700 font-bold uppercase tracking-wider">
                        {tailorDiffHistory.length}{' '}
                        {tailorDiffHistory.length === 1 ? 'session' : 'sessions'} recorded — latest
                        shown first in the preview panel
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right Panel: Preview with Tabs */}
          <div className="bg-secondary overflow-hidden flex flex-col no-print">
            {/* Right Panel: Tabs Header */}
            <div className="px-6 pt-3 shrink-0 bg-secondary">
              <RetroTabs
                tabs={[
                  { id: 'checklist', label: 'Checklist', accent: checklistAccent },
                  { id: 'resume', label: t('builder.previewTabs.resume') },
                  {
                    id: 'cover-letter',
                    label: t('builder.previewTabs.coverLetter'),
                    disabled: !coverLetter,
                  },
                  {
                    id: 'outreach',
                    label: t('builder.previewTabs.outreach'),
                    disabled: !outreachMessage,
                  },
                  {
                    id: 'jd-match',
                    label: t('builder.previewTabs.jdMatch'),
                    disabled: !jobDescription,
                  },
                  { id: 'remarks', label: 'Remarks', accent: remarksAccent },
                  {
                    id: 'tailor',
                    label: 'Tailor',
                    disabled: tailorDiffHistory.length === 0,
                  },
                ]}
                activeTab={activeTab}
                onTabChange={(id) => setActiveTab(id as TabId)}
              />
            </div>

            {/* Preview Content */}
            <div className="flex-1 overflow-y-auto">
              {/* Checklist */}
              {activeTab === 'checklist' && (
                <div className="p-6">
                  <ChecklistPanel
                    storageKey={resumeId ? checklistKey(resumeId) : undefined}
                    // When the tailor flow seeded the four pre-tailor research
                    // steps, jump straight to step 5 in the builder.
                    startStepResolver={(completed) => (completed.length >= 4 ? 4 : 0)}
                    onAllComplete={setChecklistDone}
                  />
                </div>
              )}

              {/* Resume Preview — server-rendered (headless Chromium) so it
                  matches the downloaded PDF exactly in any browser. */}
              {activeTab === 'resume' && resumeId && (
                <ServerRenderedPreview
                  resumeId={resumeId}
                  resumeData={resumeData}
                  settings={templateSettings}
                  locale={uiLanguage}
                  photoUrl={profilePhotoForPreview ?? undefined}
                />
              )}

              {/* Cover Letter Preview */}
              {activeTab === 'cover-letter' &&
                (coverLetter && resumeData.personalInfo ? (
                  <div className="p-6">
                    <CoverLetterPreview
                      content={coverLetter}
                      personalInfo={resumeData.personalInfo}
                      pageSize={templateSettings.pageSize}
                    />
                  </div>
                ) : (
                  <GeneratePrompt
                    type="cover-letter"
                    isGenerating={isGeneratingCoverLetter}
                    onGenerate={handleGenerateCoverLetter}
                    isTailoredResume={isTailoredResume}
                  />
                ))}

              {/* Outreach Preview */}
              {activeTab === 'outreach' &&
                (outreachMessage ? (
                  <div className="p-6">
                    <OutreachPreview content={outreachMessage} />
                  </div>
                ) : (
                  <GeneratePrompt
                    type="outreach"
                    isGenerating={isGeneratingOutreach}
                    onGenerate={handleGenerateOutreach}
                    isTailoredResume={isTailoredResume}
                  />
                ))}

              {/* JD Match Comparison */}
              {activeTab === 'jd-match' && jobDescription && (
                <JDComparisonView
                  key={jdMatchRefreshKey}
                  jobDescription={jobDescription}
                  resumeData={resumeData}
                  jobKeywords={jobKeywords}
                />
              )}

              {/* Remarks Preview */}
              {activeTab === 'remarks' && (
                <div className="p-6">
                  {remarksEnabled && remarks.trim() ? (
                    <div className="border-2 border-red-600 bg-white p-4 shadow-sw-default">
                      <h3 className="font-mono text-sm font-bold uppercase tracking-wider text-red-600 mb-2">
                        Remarks
                      </h3>
                      <p className="text-sm text-ink-soft whitespace-pre-wrap leading-relaxed">
                        {remarks}
                      </p>
                    </div>
                  ) : (
                    <div className="border-2 border-dashed border-green-400 bg-green-50 p-6 text-center">
                      <p className="font-mono text-xs uppercase tracking-wider text-green-700">
                        {remarksEnabled
                          ? 'Remarks enabled — start typing in the editor on the left.'
                          : 'Remarks are disabled. Toggle the switch in the editor to enable.'}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Tailor Diff History */}
              {activeTab === 'tailor' && (
                <TailorDiffPanel
                  entries={tailorDiffHistory}
                  onApply={tailorHistoryIsServerBacked ? handleAdjustTailorHistory : undefined}
                  isApplying={isAdjustingTailor}
                  warnings={tailorAdjustWarnings}
                />
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 bg-background flex justify-between items-center font-mono text-xs text-blue-700 border-t border-black no-print">
          <span className="uppercase font-bold flex items-center gap-2">
            <Image
              src="/logo.svg"
              alt="Resume Matcher"
              width={20}
              height={20}
              className="w-5 h-5"
            />
            {t('builder.footer.moduleLabel')}
          </span>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 bg-green-700"></div>
              <span className="uppercase">
                {templateSettings.template === 'swiss-single' ||
                templateSettings.template === 'modern' ||
                templateSettings.template === 'latex' ||
                templateSettings.template === 'clean'
                  ? t('builder.footer.singleColumn')
                  : t('builder.footer.twoColumn')}
              </span>
            </div>
            <span className="text-steel-grey">|</span>
            <span className="uppercase">
              {templateSettings.pageSize === 'A4' ? 'A4' : t('builder.pageSize.usLetter')}
            </span>
          </div>
        </div>
      </div>

      {/* Regenerate Confirmation Dialog */}
      <ConfirmDialog
        open={showRegenerateDialog !== null}
        onOpenChange={(open) => !open && setShowRegenerateDialog(null)}
        title={t('builder.regenerateDialog.title', {
          title:
            showRegenerateDialog === 'cover-letter' ? t('coverLetter.title') : t('outreach.title'),
        })}
        description={t('builder.regenerateDialog.description', {
          title:
            showRegenerateDialog === 'cover-letter' ? t('coverLetter.title') : t('outreach.title'),
        })}
        confirmLabel={
          showRegenerateDialog === 'cover-letter'
            ? t('coverLetter.regenerate')
            : t('outreach.regenerate')
        }
        cancelLabel={t('common.cancel')}
        variant="warning"
        onConfirm={
          showRegenerateDialog === 'cover-letter' ? doGenerateCoverLetter : doGenerateOutreach
        }
      />

      {/* Notification Dialog (replaces native alert()) */}
      <ConfirmDialog
        open={notificationDialog !== null}
        onOpenChange={(open) => !open && setNotificationDialog(null)}
        title={notificationDialog?.title ?? ''}
        description={notificationDialog?.description ?? ''}
        confirmLabel={t('common.ok')}
        showCancelButton={false}
        variant={notificationDialog?.variant ?? 'default'}
        onConfirm={() => setNotificationDialog(null)}
      />

      {/* AI Regenerate Wizard */}
      <RegenerateWizard
        step={regenerateWizard.step}
        onStepChange={regenerateWizard.setStep}
        experienceItems={experienceItemsForRegenerate}
        researchItems={researchItemsForRegenerate}
        projectItems={projectItemsForRegenerate}
        skillsItem={skillsItemForRegenerate}
        selectedItems={regenerateWizard.selectedItems}
        onSelectionChange={regenerateWizard.setSelectedItems}
        instruction={regenerateWizard.instruction}
        onInstructionChange={regenerateWizard.setInstruction}
        regeneratedItems={regenerateWizard.regeneratedItems}
        regenerateErrors={regenerateWizard.regenerateErrors}
        isGenerating={regenerateWizard.isGenerating}
        isApplying={regenerateWizard.isApplying}
        error={regenerateWizard.error}
        onGenerate={regenerateWizard.generate}
        onAccept={regenerateWizard.acceptChanges}
        onReject={regenerateWizard.rejectAndRegenerate}
        onClose={regenerateWizard.reset}
      />
    </div>
  );
};

export const ResumeBuilder = () => {
  const { t } = useTranslations();
  return (
    <Suspense fallback={<div>{t('common.loading')}</div>}>
      <ResumeBuilderContent />
    </Suspense>
  );
};

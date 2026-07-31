'use client';

import { SwissGrid } from '@/components/home/swiss-grid';
import { ResumeUploadDialog } from '@/components/dashboard/resume-upload-dialog';
import { MasterResumeChoiceDialog } from '@/components/dashboard/master-resume-choice-dialog';
import { useState, useEffect, useCallback, useMemo, useRef, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Card, CardTitle, CardDescription } from '@/components/ui/card';
import Link from 'next/link';
import { useTranslations } from '@/lib/i18n';

// Optimized Imports for Performance (No Barrel Imports)
import Loader2 from 'lucide-react/dist/esm/icons/loader-2';
import AlertCircle from 'lucide-react/dist/esm/icons/alert-circle';
import RefreshCw from 'lucide-react/dist/esm/icons/refresh-cw';
import Plus from 'lucide-react/dist/esm/icons/plus';
import Settings from 'lucide-react/dist/esm/icons/settings';
import AlertTriangle from 'lucide-react/dist/esm/icons/alert-triangle';
import Upload from 'lucide-react/dist/esm/icons/upload';
import X from 'lucide-react/dist/esm/icons/x';
import Search from 'lucide-react/dist/esm/icons/search';
import MoreHorizontal from 'lucide-react/dist/esm/icons/more-horizontal';
import Copy from 'lucide-react/dist/esm/icons/copy';
import Trash2 from 'lucide-react/dist/esm/icons/trash-2';
import ChevronUp from 'lucide-react/dist/esm/icons/chevron-up';
import ChevronDown from 'lucide-react/dist/esm/icons/chevron-down';
import ChevronsUpDown from 'lucide-react/dist/esm/icons/chevrons-up-down';

import {
  fetchResume,
  fetchResumeList,
  deleteResume,
  retryProcessing,
  fetchJobDescription,
  updateApplicationStatus,
  exportApplications,
  cloneResume,
  type ResumeListItem,
  type ApplicationStatus,
} from '@/lib/api/resume';
import {
  sortResumes,
  nextSortState,
  getRowTitle,
  type SortKey,
  type SortState,
} from '@/lib/utils/resume-sort';
import { downloadBlobAsFile } from '@/lib/utils/download';
import { useStatusCache } from '@/lib/context/status-cache';

type ProcessingStatus = 'pending' | 'processing' | 'ready' | 'failed' | 'loading';

/**
 * Clickable column header. Defined at module scope (not inside DashboardPage)
 * so React keeps the same element across sort clicks and the button retains
 * keyboard focus.
 */
function SortableHeader({
  sortKey,
  label,
  sort,
  onSort,
  className = '',
  align = 'left',
}: {
  sortKey: SortKey;
  label: string;
  sort: SortState;
  onSort: (key: SortKey) => void;
  className?: string;
  align?: 'left' | 'right';
}) {
  const isActive = sort.key === sortKey;
  const Icon = !isActive ? ChevronsUpDown : sort.direction === 'asc' ? ChevronUp : ChevronDown;
  return (
    <th
      className={`font-mono text-xs uppercase px-4 py-3 ${align === 'right' ? 'text-right' : 'text-left'} ${className}`}
      aria-sort={isActive ? (sort.direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey)}
        className={`inline-flex items-center gap-1 font-mono text-xs uppercase hover:text-blue-700 focus:outline-none focus-visible:ring-1 focus-visible:ring-blue-700 ${
          align === 'right' ? 'flex-row-reverse' : ''
        } ${isActive ? 'font-bold' : ''}`}
        title={`Sort by ${label}`}
      >
        {label}
        <Icon className={`w-3 h-3 shrink-0 ${isActive ? '' : 'text-steel-grey'}`} />
      </button>
    </th>
  );
}

export default function DashboardPage() {
  const { t, locale } = useTranslations();
  const [masterResumeId, setMasterResumeId] = useState<string | null>(null);
  const [processingStatus, setProcessingStatus] = useState<ProcessingStatus>('loading');
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  const [tailoredResumes, setTailoredResumes] = useState<ResumeListItem[]>([]);
  const [isRetrying, setIsRetrying] = useState(false);
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [isMasterChoiceDialogOpen, setIsMasterChoiceDialogOpen] = useState(false);
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [companyFilter, setCompanyFilter] = useState<string>('__all__');
  const [statusFilter, setStatusFilter] = useState<ApplicationStatus | '__all__'>('__all__');
  const [isExporting, setIsExporting] = useState(false);
  // Most-recently-edited first: the default that makes the Last Edited column useful.
  const [sort, setSort] = useState<SortState>({ key: 'updated', direction: 'desc' });
  const [backupPending, setBackupPending] = useState(false);
  const router = useRouter();

  // Row-level action state
  const [showDeleteRowDialog, setShowDeleteRowDialog] = useState(false);
  const [resumeToDelete, setResumeToDelete] = useState<string | null>(null);
  const [cloningResumeId, setCloningResumeId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Status cache for optimistic counter updates and LLM status check
  const {
    status: systemStatus,
    isLoading: statusLoading,
    incrementResumes,
    decrementResumes,
    setHasMasterResume,
  } = useStatusCache();

  // Request id guard for concurrent loadTailoredResumes invocations
  const loadRequestIdRef = useRef(0);
  // Lightweight in-memory cache for job snippets to avoid N+1 refetches
  const jobSnippetCacheRef = useRef<Record<string, string>>({});

  // Load profile photo from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem('profile_photo');
    if (stored) setProfilePhoto(stored);
  }, []);

  // Track whether a backup export is pending (set by builder after save)
  useEffect(() => {
    setBackupPending(localStorage.getItem('backup_pending') === 'true');
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'backup_pending') {
        setBackupPending(e.newValue === 'true');
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // Close kebab menu when clicking outside
  useEffect(() => {
    if (!openMenuId) return;
    const handleClickOutside = () => setOpenMenuId(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, [openMenuId]);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const src = ev.target?.result as string;
      const img = new Image();
      img.onload = () => {
        // The photo is stored as-is (no cropping) so its aspect ratio is up to
        // the user — templates that want a square avatar object-fit:cover it at
        // render time. Downscale only (never upscale a small upload) so the
        // longest edge is at most 800px: enough for print at the sizes templates
        // render the photo, while keeping the stored data URL small.
        const scale = Math.min(1, 800 / Math.max(img.width, img.height));
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));

        // Draw the full image to a scratch canvas, then progressively halve down
        // to the target. A single large-ratio canvas downscale aliases fine
        // textures (e.g. a fabric weave) into moiré; halving in <=2x steps lets
        // the browser anti-alias cleanly at each step.
        let current = document.createElement('canvas');
        current.width = img.width;
        current.height = img.height;
        const sctx = current.getContext('2d');
        if (!sctx) return;
        sctx.imageSmoothingEnabled = true;
        sctx.imageSmoothingQuality = 'high';
        sctx.drawImage(img, 0, 0);

        while (current.width > targetW * 2) {
          const nextW = Math.max(targetW, Math.round(current.width / 2));
          const nextH = Math.max(targetH, Math.round(current.height / 2));
          const next = document.createElement('canvas');
          next.width = nextW;
          next.height = nextH;
          const nctx = next.getContext('2d');
          if (!nctx) return;
          nctx.imageSmoothingEnabled = true;
          nctx.imageSmoothingQuality = 'high';
          nctx.drawImage(current, 0, 0, current.width, current.height, 0, 0, nextW, nextH);
          current = next;
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(current, 0, 0, current.width, current.height, 0, 0, targetW, targetH);

        const dataUrl = canvas.toDataURL('image/jpeg', 0.95);
        localStorage.setItem('profile_photo', dataUrl);
        setProfilePhoto(dataUrl);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleRemovePhoto = () => {
    localStorage.removeItem('profile_photo');
    setProfilePhoto(null);
  };

  const handleStatusChange = async (resumeId: string, status: ApplicationStatus) => {
    // Optimistic update
    const previous = tailoredResumes;
    setTailoredResumes((curr) =>
      curr.map((r) =>
        r.resume_id === resumeId
          ? {
              ...r,
              application_status: status,
              applied_at:
                status === 'applied' && !r.applied_at
                  ? new Date().toISOString()
                  : status !== 'applied'
                    ? null
                    : (r.applied_at ?? null),
            }
          : r
      )
    );
    try {
      const updated = await updateApplicationStatus(resumeId, status);
      setTailoredResumes((curr) =>
        curr.map((r) => (r.resume_id === resumeId ? { ...r, ...updated } : r))
      );
    } catch (err) {
      console.error('Failed to update application status:', err);
      setTailoredResumes(previous);
    }
  };

  const formatAppliedAt = (iso: string | null | undefined): string => {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    const dateLocale =
      locale === 'es' ? 'es-ES' : locale === 'zh' ? 'zh-CN' : locale === 'ja' ? 'ja-JP' : 'en-US';
    return d.toLocaleString(dateLocale, {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleExportAll = async () => {
    try {
      setIsExporting(true);
      // Collect remarks from localStorage (per resume)
      const remarksMap: Record<string, string> = {};
      tailoredResumes.forEach((r) => {
        const raw = localStorage.getItem(`resume_builder_remarks_${r.resume_id}`);
        if (raw) {
          try {
            const parsed = JSON.parse(raw) as { enabled?: boolean; text?: string };
            if (parsed.enabled && parsed.text?.trim()) {
              remarksMap[r.resume_id] = parsed.text;
            }
          } catch {
            // ignore
          }
        }
      });
      const profilePhotoData = localStorage.getItem('profile_photo') ?? undefined;
      const blob = await exportApplications({
        remarks: remarksMap,
        photoUrl: profilePhotoData,
        locale,
      });
      if (blob) {
        const ts = new Date().toISOString().replace(/[:.]/g, '-').replace('T', '_').slice(0, 19);
        downloadBlobAsFile(blob, `applications_${ts}.zip`);
        localStorage.removeItem('backup_pending');
        setBackupPending(false);
      }
    } catch (err) {
      console.error('Export failed:', err);
    } finally {
      setIsExporting(false);
    }
  };

  const handleCloneResume = async (resumeId: string) => {
    setOpenMenuId(null);
    setCloningResumeId(resumeId);
    try {
      await cloneResume(resumeId);
      await loadTailoredResumes();
    } catch (err) {
      console.error('Failed to clone resume:', err);
    } finally {
      setCloningResumeId(null);
    }
  };

  const handleDeleteRowRequest = (resumeId: string) => {
    setOpenMenuId(null);
    setResumeToDelete(resumeId);
    setShowDeleteRowDialog(true);
  };

  const confirmDeleteRow = async () => {
    if (!resumeToDelete) return;
    try {
      await deleteResume(resumeToDelete);
      setTailoredResumes((prev) => prev.filter((r) => r.resume_id !== resumeToDelete));
      decrementResumes();
    } catch (err) {
      console.error('Failed to delete resume:', err);
    } finally {
      setResumeToDelete(null);
      setShowDeleteRowDialog(false);
    }
  };

  // Check if LLM is configured (API key is set)

  const isLlmConfigured = !statusLoading && systemStatus?.llm_configured;

  const isTailorEnabled =
    Boolean(masterResumeId) && processingStatus === 'ready' && isLlmConfigured;

  const formatDate = (value: string) => {
    if (!value) return t('common.unknown');
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return t('common.unknown');

    const dateLocale =
      locale === 'es' ? 'es-ES' : locale === 'zh' ? 'zh-CN' : locale === 'ja' ? 'ja-JP' : 'en-US';

    return date.toLocaleDateString(dateLocale, {
      month: 'short',
      day: '2-digit',
      year: 'numeric',
    });
  };

  const checkResumeStatus = useCallback(async (resumeId: string) => {
    try {
      setProcessingStatus('loading');
      const data = await fetchResume(resumeId);
      const status = data.raw_resume?.processing_status || 'pending';
      setProcessingStatus(status as ProcessingStatus);
    } catch (err: unknown) {
      console.error('Failed to check resume status:', err);
      // If resume not found (404), clear the stale localStorage
      if (err instanceof Error && err.message.includes('404')) {
        localStorage.removeItem('master_resume_id');
        setMasterResumeId(null);
        return;
      }
      setProcessingStatus('failed');
    }
  }, []);

  useEffect(() => {
    const storedId = localStorage.getItem('master_resume_id');
    if (storedId) {
      setMasterResumeId(storedId);
      checkResumeStatus(storedId);
    }
  }, [checkResumeStatus]);

  const loadTailoredResumes = useCallback(async () => {
    try {
      const data = await fetchResumeList(true);
      const masterFromList = data.find((r) => r.is_master);
      const storedId = localStorage.getItem('master_resume_id');
      const resolvedMasterId = masterFromList?.resume_id || storedId;

      if (resolvedMasterId) {
        localStorage.setItem('master_resume_id', resolvedMasterId);
        setMasterResumeId(resolvedMasterId);
        checkResumeStatus(resolvedMasterId);
      } else {
        localStorage.removeItem('master_resume_id');
        setMasterResumeId(null);
      }

      const filtered = data.filter((r) => r.resume_id !== resolvedMasterId);
      setTailoredResumes(filtered);

      // Only fetch job descriptions for resumes that are actually tailored
      // (identified by having a non-null parent_id). This avoids N+1 calls
      // for untailored resumes.
      const tailoredWithParent = filtered.filter((r) => r.parent_id);

      // Guard against concurrent invocations overwriting each other
      const requestId = ++loadRequestIdRef.current;

      // Fetch job description snippets for tailored resumes in parallel and attach to state
      // Use a small in-memory cache to avoid re-fetching the same snippet repeatedly.
      const jobSnippets: Record<string, string> = {};
      await Promise.all(
        tailoredWithParent.map(async (r) => {
          // Use cached snippet when available
          if (jobSnippetCacheRef.current[r.resume_id]) {
            jobSnippets[r.resume_id] = jobSnippetCacheRef.current[r.resume_id];
            return;
          }
          try {
            const jd = await fetchJobDescription(r.resume_id);
            const snippet = (jd?.content || '').slice(0, 80);
            jobSnippetCacheRef.current[r.resume_id] = snippet;
            jobSnippets[r.resume_id] = snippet;
          } catch {
            // ignore missing job descriptions and cache empty result
            jobSnippetCacheRef.current[r.resume_id] = '';
            jobSnippets[r.resume_id] = '';
          }
        })
      );

      // Only apply results if this invocation is the latest (prevents stale overwrite)
      if (requestId === loadRequestIdRef.current) {
        setTailoredResumes((prev) =>
          prev.map((r) => ({ ...r, jobSnippet: jobSnippets[r.resume_id] || '' }))
        );
      }
    } catch (err) {
      console.error('Failed to load tailored resumes:', err);
    }
  }, [checkResumeStatus]);

  useEffect(() => {
    loadTailoredResumes();
  }, [loadTailoredResumes]);

  // Refresh list when window gains focus (e.g., returning from viewer after delete)
  useEffect(() => {
    const handleFocus = () => {
      loadTailoredResumes();
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [loadTailoredResumes, checkResumeStatus]);

  const handleUploadComplete = (resumeId: string) => {
    localStorage.setItem('master_resume_id', resumeId);
    setMasterResumeId(resumeId);
    // Check status after upload completes
    checkResumeStatus(resumeId);
    // Update cached counters
    incrementResumes();
    setHasMasterResume(true);
  };

  const handleChooseUpload = () => {
    setIsMasterChoiceDialogOpen(false);
    setIsUploadDialogOpen(true);
  };

  const handleChooseWizard = () => {
    setIsMasterChoiceDialogOpen(false);
    router.push('/resume-wizard');
  };

  const handleInitializeMasterKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setIsMasterChoiceDialogOpen(true);
    }
  };

  const handleRetryProcessing = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!masterResumeId) return;
    setIsRetrying(true);
    try {
      const result = await retryProcessing(masterResumeId);
      if (result.processing_status === 'ready') {
        setProcessingStatus('ready');
      } else if (
        result.processing_status === 'processing' ||
        result.processing_status === 'pending'
      ) {
        setProcessingStatus(result.processing_status);
      } else {
        setProcessingStatus('failed');
      }
    } catch (err) {
      console.error('Retry processing failed:', err);
      setProcessingStatus('failed');
    } finally {
      setIsRetrying(false);
    }
  };

  const handleDeleteAndReupload = (e: React.MouseEvent) => {
    e.stopPropagation();
    setShowDeleteDialog(true);
  };

  const confirmDeleteAndReupload = async () => {
    if (!masterResumeId) return;
    try {
      await deleteResume(masterResumeId);
      decrementResumes();
      setHasMasterResume(false);
      localStorage.removeItem('master_resume_id');
      setMasterResumeId(null);
      setProcessingStatus('loading');
      setIsUploadDialogOpen(true);
      await loadTailoredResumes();
    } catch (err) {
      console.error('Failed to delete resume:', err);
    }
  };

  const getStatusDisplay = () => {
    switch (processingStatus) {
      case 'loading':
        return {
          text: t('dashboard.status.checking'),
          icon: <Loader2 className="w-3 h-3 animate-spin" />,
          color: 'text-steel-grey',
        };
      case 'processing':
        return {
          text: t('dashboard.status.processing'),
          icon: <Loader2 className="w-3 h-3 animate-spin" />,
          color: 'text-blue-700',
        };
      case 'ready':
        return { text: t('dashboard.status.ready'), icon: null, color: 'text-green-700' };
      case 'failed':
        return {
          text: t('dashboard.status.failed'),
          icon: <AlertCircle className="w-3 h-3" />,
          color: 'text-red-600',
        };
      default:
        return { text: t('dashboard.status.pending'), icon: null, color: 'text-steel-grey' };
    }
  };

  const getMonogram = (title: string): string => {
    const words = title.split(/\s+/).filter((w) => /^[a-zA-Z]/.test(w));
    return words
      .slice(0, 3)
      .map((w) => w.charAt(0).toUpperCase())
      .join('');
  };

  // Muted palette that complements the #F0F0E8 canvas
  const cardPalette = [
    { bg: '#1D4ED8', fg: '#FFFFFF' }, // Hyper Blue
    { bg: '#15803D', fg: '#FFFFFF' }, // Signal Green
    { bg: '#000000', fg: '#FFFFFF' }, // Ink
    { bg: '#92400E', fg: '#FFFFFF' }, // Warm Brown
    { bg: '#7C3AED', fg: '#FFFFFF' }, // Violet
    { bg: '#0E7490', fg: '#FFFFFF' }, // Teal
    { bg: '#B91C1C', fg: '#FFFFFF' }, // Deep Red
    { bg: '#4338CA', fg: '#FFFFFF' }, // Indigo
  ];

  const hashTitle = (title: string): number => {
    let hash = 0;
    for (let i = 0; i < title.length; i++) {
      hash = (hash << 5) - hash + title.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  };

  // Derived filter values
  const companyOptions = Array.from(
    new Set(
      tailoredResumes
        .map((r) => (r.targetCompany || '').trim())
        .filter((c): c is string => Boolean(c))
    )
  ).sort();

  const filteredResumes = tailoredResumes.filter((r) => {
    if (statusFilter !== '__all__' && (r.application_status ?? 'not_applied') !== statusFilter) {
      return false;
    }
    if (companyFilter !== '__all__' && (r.targetCompany || '') !== companyFilter) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const haystack = [r.targetJobTitle, r.targetCompany, r.title, r.filename, r.jobSnippet]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return haystack.includes(q);
  });

  const filtersActive =
    searchQuery.trim().length > 0 || companyFilter !== '__all__' || statusFilter !== '__all__';

  const titleFallback = t('dashboard.tailoredResume');
  const sortedResumes = useMemo(
    () => sortResumes(filteredResumes, sort, titleFallback),
    // filteredResumes is derived fresh each render; the inputs that actually
    // change its contents are the source list, the filters, and the sort.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tailoredResumes, searchQuery, companyFilter, statusFilter, sort, titleFallback]
  );

  const handleSort = (key: SortKey) => setSort((curr) => nextSortState(curr, key));

  return (
    <div className="space-y-6">
      {/* Configuration Warning Banner */}
      {masterResumeId && !isLlmConfigured && !statusLoading && (
        <div className="border-2 border-warning bg-amber-50 p-4 shadow-sw-default mb-6 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-warning" />
            <div>
              <p className="font-mono text-sm font-bold uppercase tracking-wider text-amber-800">
                {t('dashboard.llmNotConfiguredTitle')}
              </p>
              <p className="font-mono text-xs text-amber-700 mt-0.5">
                {t('dashboard.llmNotConfiguredMessage')}
              </p>
            </div>
          </div>
          <Link href="/settings">
            <Button variant="outline" size="sm" className="border-warning text-amber-700">
              <Settings className="w-4 h-4 mr-2" />
              {t('nav.settings')}
            </Button>
          </Link>
        </div>
      )}

      {/* Profile Photo Upload */}
      <div className="border-2 border-black bg-card p-4 shadow-sw-default flex items-start gap-6">
        <div className="flex flex-col items-center gap-2 flex-shrink-0">
          {profilePhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={profilePhoto}
              alt="Profile"
              width={110}
              height={110}
              className="w-[110px] h-[110px] object-cover border-2 border-black"
            />
          ) : (
            <div className="w-[110px] h-[110px] border-2 border-black bg-secondary flex items-center justify-center">
              <span className="font-mono text-xs text-steel-grey uppercase text-center px-2">
                No Photo
              </span>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <h2 className="font-mono text-xs font-bold uppercase tracking-wider">Profile Photo</h2>
          <p className="font-mono text-xs text-steel-grey leading-relaxed">
            Used across all resume templates and shown as-is — not cropped — so the photo&apos;s
            shape is up to you.
            <br />
            Recommended: portrait, 3:4 ratio (e.g. 600×800 px, up to 900×1200 px for print), JPG or
            PNG, head centered on a plain background.
          </p>
          <div className="flex items-center gap-2 mt-1">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoUpload}
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() => photoInputRef.current?.click()}
              className="border-black rounded-none font-mono text-xs uppercase"
            >
              <Upload className="w-3 h-3" />
              {profilePhoto ? 'Replace Photo' : 'Upload Photo'}
            </Button>
            {profilePhoto && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleRemovePhoto}
                className="border-black rounded-none font-mono text-xs uppercase text-red-600 border-red-600 hover:bg-red-50"
              >
                <X className="w-3 h-3" />
                Remove
              </Button>
            )}
          </div>
        </div>
      </div>

      <SwissGrid
        tableSlot={
          tailoredResumes.length > 0 ? (
            <>
              {/* Search + Filters + Export */}
              <div className="border-b border-black px-4 py-2 flex flex-col md:flex-row md:items-center md:justify-between gap-2 bg-canvas">
                <div className="relative flex-1 max-w-[400px]">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-steel-grey pointer-events-none" />
                  <input
                    type="search"
                    placeholder="Search role, company, or filename…"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full h-10 border border-black rounded-none pl-9 pr-3 font-mono text-xs bg-transparent focus:outline-none focus:border-blue-700"
                  />
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <select
                    value={companyFilter}
                    onChange={(e) => setCompanyFilter(e.target.value)}
                    className="h-10 w-fit border border-black rounded-none px-3 font-mono text-xs uppercase bg-transparent focus:outline-none focus:border-blue-700"
                  >
                    <option value="__all__">All companies</option>
                    {companyOptions.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <select
                    value={statusFilter}
                    onChange={(e) =>
                      setStatusFilter(e.target.value as ApplicationStatus | '__all__')
                    }
                    className="h-10 w-fit border border-black rounded-none px-3 font-mono text-xs uppercase bg-transparent focus:outline-none focus:border-blue-700"
                  >
                    <option value="__all__">All statuses</option>
                    <option value="not_applied">Not applied</option>
                    <option value="in_progress">In progress</option>
                    <option value="applied">Applied</option>
                    <option value="accepted">Accepted</option>
                    <option value="rejected">Rejected</option>
                  </select>
                  <Button
                    variant={backupPending ? 'destructive' : 'success'}
                    onClick={handleExportAll}
                    disabled={isExporting}
                    className="h-10 rounded-none font-mono text-xs uppercase"
                  >
                    {isExporting ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
                    {isExporting ? 'Exporting…' : backupPending ? 'Backup Pending' : 'Export All'}
                  </Button>
                </div>
              </div>

              {/* Applications Table */}
              <table className="w-full border-collapse">
                <thead>
                  <tr className="border-b border-black bg-canvas">
                    <th className="w-14 px-4 py-3" />
                    <SortableHeader sortKey="role" label="Role" sort={sort} onSort={handleSort} />
                    <SortableHeader
                      sortKey="status"
                      label="Status"
                      sort={sort}
                      onSort={handleSort}
                    />
                    <SortableHeader
                      sortKey="processing"
                      label="Processing"
                      sort={sort}
                      onSort={handleSort}
                      className="hidden md:table-cell"
                    />
                    <SortableHeader
                      sortKey="updated"
                      label="Last Edited"
                      sort={sort}
                      onSort={handleSort}
                      align="right"
                      className="hidden lg:table-cell whitespace-nowrap"
                    />
                    <th className="w-10 px-2 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {sortedResumes.map((resume) => {
                    const title = getRowTitle(resume, titleFallback);
                    const color = cardPalette[hashTitle(title) % cardPalette.length];
                    const monogram = getMonogram(title);
                    const status: ApplicationStatus = resume.application_status ?? 'not_applied';
                    const statusColorClass =
                      status === 'applied'
                        ? 'border-green-700 text-green-700'
                        : status === 'accepted'
                          ? 'border-emerald-600 text-emerald-600'
                          : status === 'in_progress'
                            ? 'border-blue-700 text-blue-700'
                            : status === 'rejected'
                              ? 'border-red-600 text-red-600'
                              : 'border-steel-grey text-steel-grey';
                    const isMenuOpen = openMenuId === resume.resume_id;
                    const isCloning = cloningResumeId === resume.resume_id;
                    return (
                      <tr
                        key={resume.resume_id}
                        className="border-b border-black cursor-pointer hover:bg-blue-50 group"
                        onClick={() => router.push(`/resumes/${resume.resume_id}`)}
                      >
                        <td className="px-4 py-3">
                          <div
                            className="w-10 h-10 border-2 border-black flex items-center justify-center shrink-0"
                            style={{ backgroundColor: color.bg, color: color.fg }}
                          >
                            <span className="font-mono font-bold text-xs">{monogram}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-serif font-bold text-sm leading-tight">{title}</p>
                          {status === 'applied' && resume.applied_at && (
                            <p className="font-mono text-[10px] italic text-green-700 mt-0.5">
                              Applied on {formatAppliedAt(resume.applied_at)}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                          <select
                            value={status}
                            onChange={(e) =>
                              handleStatusChange(
                                resume.resume_id,
                                e.target.value as ApplicationStatus
                              )
                            }
                            className={`border-2 rounded-none px-2 py-1 font-mono text-xs uppercase bg-white focus:outline-none ${statusColorClass}`}
                          >
                            <option value="not_applied">Not applied</option>
                            <option value="in_progress">In progress</option>
                            <option value="applied">Applied</option>
                            <option value="accepted">Accepted</option>
                            <option value="rejected">Rejected</option>
                          </select>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <span className="font-mono text-xs uppercase text-steel-grey">
                            {resume.processing_status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right hidden lg:table-cell whitespace-nowrap">
                          <span className="font-mono text-xs uppercase text-steel-grey">
                            {formatDate(resume.updated_at || resume.created_at)}
                          </span>
                        </td>
                        {/* Actions kebab menu */}
                        <td className="px-2 py-3" onClick={(e) => e.stopPropagation()}>
                          <div className="relative">
                            <button
                              id={`menu-btn-${resume.resume_id}`}
                              className="w-8 h-8 flex items-center justify-center rounded-none border border-transparent hover:border-black hover:bg-black hover:text-white transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                              onClick={() =>
                                setOpenMenuId((prev) =>
                                  prev === resume.resume_id ? null : resume.resume_id
                                )
                              }
                              aria-label="More actions"
                              aria-haspopup="true"
                              aria-expanded={isMenuOpen}
                            >
                              {isCloning ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                              ) : (
                                <MoreHorizontal className="w-4 h-4" />
                              )}
                            </button>
                            {isMenuOpen && (
                              <div
                                className="absolute right-0 top-full mt-1 w-36 bg-white border-2 border-black shadow-sw-default z-50"
                                role="menu"
                              >
                                <button
                                  className="w-full flex items-center gap-2 px-3 py-2 font-mono text-xs uppercase hover:bg-blue-50 text-left"
                                  role="menuitem"
                                  onClick={() => handleCloneResume(resume.resume_id)}
                                  disabled={isCloning}
                                >
                                  <Copy className="w-3 h-3 shrink-0" />
                                  Clone
                                </button>
                                <button
                                  className="w-full flex items-center gap-2 px-3 py-2 font-mono text-xs uppercase hover:bg-red-50 text-red-600 text-left"
                                  role="menuitem"
                                  onClick={() => handleDeleteRowRequest(resume.resume_id)}
                                >
                                  <Trash2 className="w-3 h-3 shrink-0" />
                                  Delete
                                </button>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filtersActive && sortedResumes.length === 0 && (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-4 py-8 text-center font-mono text-sm uppercase text-steel-grey"
                      >
                        No resumes match the current filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </>
          ) : undefined
        }
      >
        {/* 1. Master Resume Logic */}
        {!masterResumeId ? (
          // LLM Not Configured or Upload State
          !isLlmConfigured && !statusLoading ? (
            <Link href="/settings" className="block h-full">
              <Card variant="interactive" className="h-44 border-dashed border-warning bg-amber-50">
                <div className="flex-1 flex flex-col justify-between">
                  <div className="w-14 h-14 border-2 border-warning bg-white flex items-center justify-center mb-4">
                    <AlertTriangle className="w-7 h-7 text-warning" />
                  </div>
                  <div>
                    <CardTitle className="text-lg uppercase text-amber-800 mb-2">
                      {t('dashboard.setupRequiredTitle')}
                    </CardTitle>
                    <CardDescription className="text-amber-700 text-xs">
                      {t('dashboard.setupRequiredMessage')}
                    </CardDescription>
                    <div className="flex items-center gap-2 mt-4 text-amber-700 group-hover:text-amber-900">
                      <Settings className="w-4 h-4" />
                      <span className="font-mono text-xs font-bold uppercase">
                        {t('nav.goToSettings')}
                      </span>
                    </div>
                  </div>
                </div>
              </Card>
            </Link>
          ) : (
            <>
              <Card
                variant="interactive"
                className="aspect-square h-full hover:bg-primary hover:text-canvas"
                role="button"
                tabIndex={0}
                aria-label={t('dashboard.initializeMasterResume')}
                onClick={() => setIsMasterChoiceDialogOpen(true)}
                onKeyDown={handleInitializeMasterKeyDown}
              >
                <div className="flex-1 flex flex-col justify-between pointer-events-none">
                  <div className="w-14 h-14 border-2 border-current flex items-center justify-center mb-4">
                    <span className="text-2xl leading-none relative top-[-2px]">+</span>
                  </div>
                  <div>
                    <CardTitle className="text-xl uppercase">
                      {t('dashboard.initializeMasterResume')}
                    </CardTitle>
                    <CardDescription className="mt-2 opacity-60 group-hover:opacity-100 text-current">
                      {'// '}
                      {t('dashboard.initializeSequence')}
                    </CardDescription>
                  </div>
                </div>
              </Card>
              <MasterResumeChoiceDialog
                open={isMasterChoiceDialogOpen}
                onOpenChange={setIsMasterChoiceDialogOpen}
                onChooseUpload={handleChooseUpload}
                onChooseWizard={handleChooseWizard}
              />
              <ResumeUploadDialog
                open={isUploadDialogOpen}
                onOpenChange={setIsUploadDialogOpen}
                onUploadComplete={handleUploadComplete}
                trigger={
                  <button type="button" className="hidden" tabIndex={-1} aria-hidden="true" />
                }
              />
            </>
          )
        ) : (
          // Master Resume Exists
          <Card
            variant="interactive"
            className="h-44"
            onClick={() => router.push(`/resumes/${masterResumeId}`)}
          >
            <div className="flex-1 flex flex-col h-full">
              <div className="flex justify-between items-start mb-3">
                <div className="w-16 h-16 border-2 border-black bg-blue-700 text-white flex items-center justify-center">
                  <span className="font-mono font-bold text-lg">M</span>
                </div>
                <div className="flex gap-1">
                  {(processingStatus === 'failed' || processingStatus === 'processing') && (
                    <>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 hover:bg-blue-100 hover:text-blue-700 z-10 rounded-none relative"
                        onClick={handleRetryProcessing}
                        disabled={isRetrying}
                        aria-label={t('dashboard.retryProcessing')}
                        title={t('dashboard.retryProcessing')}
                      >
                        {isRetrying ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <RefreshCw className="w-4 h-4" />
                        )}
                      </Button>
                    </>
                  )}
                </div>
              </div>

              <CardTitle className="text-lg group-hover:text-primary">
                {t('dashboard.masterResume')}
              </CardTitle>

              <div
                className={`text-xs font-mono mt-auto pt-4 flex flex-col gap-2 uppercase ${getStatusDisplay().color}`}
              >
                <div className="flex items-center gap-1">
                  {getStatusDisplay().icon}
                  {t('dashboard.statusLine', { status: getStatusDisplay().text })}
                </div>
                {(processingStatus === 'failed' || processingStatus === 'processing') && (
                  <div className="flex flex-col gap-2" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs h-7 rounded-none border-black"
                      onClick={handleRetryProcessing}
                      disabled={isRetrying}
                    >
                      {isRetrying
                        ? t('dashboard.retryingProcessing')
                        : t('dashboard.retryProcessing')}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-xs h-7 rounded-none border-red-600 text-red-600 hover:bg-red-50"
                      onClick={handleDeleteAndReupload}
                    >
                      {t('dashboard.deleteAndReupload')}
                    </Button>
                  </div>
                )}
              </div>
            </div>
          </Card>
        )}

        {/* 2. Create Tailored Resume */}
        <Card className="h-44" variant="default">
          <div className="flex-1 flex flex-col items-center justify-center text-center h-full">
            <Button
              onClick={() => router.push('/tailor')}
              disabled={!isTailorEnabled}
              className="w-14 h-14 bg-blue-700 text-white border-2 border-black shadow-sw-default hover:bg-blue-800 hover:translate-y-[2px] hover:translate-x-[2px] hover:shadow-none transition-all rounded-none"
            >
              <Plus className="w-8 h-8" />
            </Button>
            <p className="text-xs font-mono mt-4 uppercase text-green-700">
              {t('dashboard.createResume')}
            </p>
          </div>
        </Card>

        <ConfirmDialog
          open={showDeleteDialog}
          onOpenChange={setShowDeleteDialog}
          title={t('confirmations.deleteMasterResumeTitle')}
          description={t('confirmations.deleteMasterResumeDescription')}
          confirmLabel={t('dashboard.deleteAndReupload')}
          cancelLabel={t('confirmations.keepResumeCancelLabel')}
          onConfirm={confirmDeleteAndReupload}
          variant="danger"
        />

        {/* Row-level delete confirmation */}
        <ConfirmDialog
          open={showDeleteRowDialog}
          onOpenChange={(open) => {
            setShowDeleteRowDialog(open);
            if (!open) setResumeToDelete(null);
          }}
          title="Delete resume?"
          description="This will permanently delete this resume and cannot be undone."
          confirmLabel="Delete"
          cancelLabel="Cancel"
          onConfirm={confirmDeleteRow}
          variant="danger"
        />
      </SwissGrid>
    </div>
  );
}

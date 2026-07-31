'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { ChevronDown, ChevronRight, AlertTriangle, Pencil, RotateCcw } from 'lucide-react';
import { SafeHtml } from '@/components/resume/safe-html';

// Matches how the builder's forms load the editor: client-only, so Tiptap stays
// out of the server bundle.
const RichTextEditor = dynamic(
  () => import('@/components/ui/rich-text-editor').then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => <div className="min-h-[70px] border border-black bg-white" aria-busy="true" />,
  }
);
import type {
  ResumeDiffSummary,
  ResumeFieldDiff,
} from '@/components/common/resume_previewer_context';

// ---------------------------------------------------------------------------
// Selection / editing contract
//
// The diff views are used in two modes: read-only (the builder's Tailor tab,
// showing past sessions) and interactive (the tailor preview modal, where the
// user picks which changes to apply and can rewrite them first). Passing a
// `selection` prop switches on the interactive controls; omitting it keeps the
// original read-only rendering.
// ---------------------------------------------------------------------------

export interface ChangeSelectionState {
  /** Whether the change at this index will be applied. */
  isAccepted: (index: number) => boolean;
  /** The user's replacement text, or null when the model's text is unchanged. */
  getEditedValue: (index: number) => string | null;
  onToggle: (index: number) => void;
  onEdit: (index: number, value: string) => void;
  /** Discard the user's edit and go back to the model's wording. */
  onResetEdit: (index: number) => void;
  labels: {
    acceptChange: string;
    editChange: string;
    resetEdit: string;
    doneEditing: string;
    excluded: string;
  };
}

/** An entry paired with its position in the unfiltered `detailed_changes` list.
 *  Adjustments are addressed by that position, so it must survive grouping. */
interface IndexedChange {
  change: ResumeFieldDiff;
  index: number;
}

/**
 * Whole-entry diffs (`workExperience[0]`, `education[1]`, …) render as a
 * formatted multi-field label rather than a single editable string, so there is
 * nothing coherent to write an edited value back into. They stay selectable but
 * not editable — the backend rejects edits on these paths for the same reason.
 */
export function isChangeEditable(change: ResumeFieldDiff): boolean {
  if (change.change_type === 'removed') return false; // Nothing to edit — it's a deletion.
  if (change.field_path === 'summary') return true;
  if (change.field_path.startsWith('additional.')) return true;
  return change.field_path.endsWith('.description');
}

// ---------------------------------------------------------------------------
// StatCard
// ---------------------------------------------------------------------------
interface StatCardProps {
  label: string;
  value: number;
  variant: 'success' | 'warning' | 'danger' | 'info';
}

export function StatCard({ label, value, variant }: StatCardProps) {
  const colors = {
    success: 'border-success bg-[#F0FDF4] text-success',
    warning: 'border-warning bg-[#FFF7ED] text-warning',
    danger: 'border-destructive bg-[#FEF2F2] text-destructive',
    info: 'border-primary bg-[#EFF6FF] text-primary',
  };

  return (
    <div className={`border-2 p-3 ${colors[variant]}`}>
      <div className="font-mono text-2xl font-bold">{value}</div>
      <div className="font-mono text-xs uppercase tracking-wider mt-1">{label}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ChangeSection
// ---------------------------------------------------------------------------
interface ChangeSectionProps {
  title: string;
  count: number;
  /** When selecting, how many of `count` are still ticked. */
  selectedCount?: number;
  isExpanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

export function ChangeSection({
  title,
  count,
  selectedCount,
  isExpanded,
  onToggle,
  children,
}: ChangeSectionProps) {
  const label =
    selectedCount === undefined || selectedCount === count
      ? `${title} (${count})`
      : `${title} (${selectedCount}/${count})`;

  return (
    <div className="border-2 border-black bg-white">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between p-3 hover:bg-paper-tint"
      >
        <div className="flex items-center gap-2">
          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          <span className="font-mono text-sm font-bold uppercase tracking-wider">{label}</span>
        </div>
      </button>

      {isExpanded && <div className="border-t-2 border-black p-4 space-y-3">{children}</div>}
    </div>
  );
}

// ---------------------------------------------------------------------------
// ChangeItem
// ---------------------------------------------------------------------------
interface ChangeItemProps {
  change: ResumeFieldDiff;
  /** Position in the unfiltered detailed_changes list. Required with `selection`. */
  index?: number;
  selection?: ChangeSelectionState;
}

export function ChangeItem({ change, index, selection }: ChangeItemProps) {
  const typeBackgrounds = {
    added: 'bg-[#F0FDF4]',
    removed: 'bg-[#FEF2F2]',
    modified: 'bg-[#EFF6FF]',
  };

  const typeGlyphColors = {
    added: 'text-success',
    removed: 'text-destructive',
    modified: 'text-primary',
  };

  const typeLabels = {
    added: '+',
    removed: '-',
    modified: '~',
  };

  const interactive = selection !== undefined && index !== undefined;
  const accepted = interactive ? selection.isAccepted(index) : true;
  const editedValue = interactive ? selection.getEditedValue(index) : null;
  const editable = interactive && isChangeEditable(change);
  const displayValue = editedValue ?? change.new_value;

  // Tiptap is heavy and a diff can carry dozens of changes, so the editor is
  // mounted only for the change being worked on. Everything else renders as
  // sanitized HTML — which it must, since resume fields hold markup from the
  // builder's rich-text forms and would otherwise show raw tags.
  const [isEditing, setIsEditing] = useState(false);
  const showEditor = editable && accepted && isEditing;

  return (
    <div
      className={`p-3 border border-black ${typeBackgrounds[change.change_type]} ${
        interactive && !accepted ? 'opacity-50' : ''
      }`}
    >
      <div className="flex items-start gap-2">
        {interactive && (
          <input
            type="checkbox"
            checked={accepted}
            onChange={() => selection.onToggle(index)}
            aria-label={selection.labels.acceptChange}
            className="w-4 h-4 mt-0.5 shrink-0 border-2 border-black rounded-none accent-green-700 cursor-pointer"
          />
        )}
        <span
          className={`font-mono text-base font-bold uppercase tracking-wider ${typeGlyphColors[change.change_type]}`}
          aria-hidden="true"
        >
          {typeLabels[change.change_type]}
        </span>
        <div className="flex-1 min-w-0">
          {change.original_value && (
            <SafeHtml
              as="div"
              html={change.original_value}
              className="line-through text-destructive font-mono text-sm mb-1 break-words"
            />
          )}

          {showEditor ? (
            <div onKeyDown={(e) => e.key === 'Enter' && e.stopPropagation()}>
              <RichTextEditor
                value={displayValue ?? ''}
                onChange={(html) => selection.onEdit(index, html)}
                placeholder={selection.labels.editChange}
                minHeight="70px"
                preserveHtml
              />
            </div>
          ) : (
            displayValue && (
              <SafeHtml
                as="div"
                html={displayValue}
                className={`text-ink-soft font-mono text-sm break-words ${
                  interactive && !accepted ? 'line-through' : ''
                }`}
              />
            )
          )}

          {interactive && (
            <div className="flex items-center gap-3 mt-1.5 min-h-[1rem]">
              {!accepted && (
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel-grey">
                  {selection.labels.excluded}
                </span>
              )}
              {editable && accepted && (
                <button
                  type="button"
                  onClick={() => setIsEditing((v) => !v)}
                  aria-label={selection.labels.editChange}
                  aria-pressed={isEditing}
                  className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-primary hover:underline"
                >
                  <Pencil className="w-3 h-3" />
                  {isEditing ? selection.labels.doneEditing : selection.labels.editChange}
                </button>
              )}
              {editable && accepted && editedValue !== null && (
                <button
                  type="button"
                  // Restores the AI wording but leaves the editor open — the
                  // user may want to start over rather than stop editing.
                  onClick={() => selection.onResetEdit(index)}
                  className="inline-flex items-center gap-1 font-mono text-[10px] font-bold uppercase tracking-wider text-primary hover:underline"
                >
                  <RotateCcw className="w-3 h-3" />
                  {selection.labels.resetEdit}
                </button>
              )}
            </div>
          )}
        </div>
        {change.change_type === 'added' && change.confidence === 'high' && (
          <AlertTriangle className="w-4 h-4 text-warning shrink-0" />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// DiffChangeSections — renders all change groups from a detailed_changes array
// ---------------------------------------------------------------------------
interface DiffChangeSectionsProps {
  detailedChanges: ResumeFieldDiff[];
  expandedSections: Set<string>;
  onToggleSection: (section: string) => void;
  labels: {
    summaryChanges: string;
    skillChanges: string;
    experienceChanges: string;
    researchChanges: string;
    descriptionChanges: string;
    educationChanges: string;
    projectChanges: string;
    certificationChanges: string;
    languageChanges: string;
    awardChanges: string;
  };
  /** Present only in the interactive tailor modal; omit for read-only views. */
  selection?: ChangeSelectionState;
}

/** Render order + the expand-state key each group toggles under. */
const SECTION_ORDER: ReadonlyArray<{
  fieldType: ResumeFieldDiff['field_type'];
  sectionKey: string;
  labelKey: keyof DiffChangeSectionsProps['labels'];
}> = [
  { fieldType: 'summary', sectionKey: 'summary', labelKey: 'summaryChanges' },
  { fieldType: 'skill', sectionKey: 'skills', labelKey: 'skillChanges' },
  { fieldType: 'experience', sectionKey: 'experience', labelKey: 'experienceChanges' },
  { fieldType: 'research', sectionKey: 'research', labelKey: 'researchChanges' },
  { fieldType: 'description', sectionKey: 'descriptions', labelKey: 'descriptionChanges' },
  { fieldType: 'education', sectionKey: 'education', labelKey: 'educationChanges' },
  { fieldType: 'project', sectionKey: 'project', labelKey: 'projectChanges' },
  { fieldType: 'certification', sectionKey: 'certifications', labelKey: 'certificationChanges' },
  { fieldType: 'language', sectionKey: 'languages', labelKey: 'languageChanges' },
  { fieldType: 'award', sectionKey: 'awards', labelKey: 'awardChanges' },
];

export function DiffChangeSections({
  detailedChanges,
  expandedSections,
  onToggleSection,
  labels,
  selection,
}: DiffChangeSectionsProps) {
  // Group by field_type while keeping each change's position in the
  // unfiltered array — adjustments are addressed by that index.
  const groups = new Map<ResumeFieldDiff['field_type'], IndexedChange[]>();
  detailedChanges.forEach((change, index) => {
    const bucket = groups.get(change.field_type);
    if (bucket) bucket.push({ change, index });
    else groups.set(change.field_type, [{ change, index }]);
  });

  return (
    <div className="space-y-4">
      {SECTION_ORDER.map(({ fieldType, sectionKey, labelKey }) => {
        const entries = groups.get(fieldType);
        if (!entries || entries.length === 0) return null;
        const selectedCount = selection
          ? entries.filter(({ index }) => selection.isAccepted(index)).length
          : undefined;

        return (
          <ChangeSection
            key={sectionKey}
            title={labels[labelKey]}
            count={entries.length}
            selectedCount={selectedCount}
            isExpanded={expandedSections.has(sectionKey)}
            onToggle={() => onToggleSection(sectionKey)}
          >
            {entries.map(({ change, index }) => (
              <ChangeItem key={index} change={change} index={index} selection={selection} />
            ))}
          </ChangeSection>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// DiffSummaryCards — the row of stat cards for a diff summary
// ---------------------------------------------------------------------------
interface DiffSummaryCardsProps {
  diffSummary: ResumeDiffSummary;
  labels: {
    skillsAdded: string;
    skillsRemoved: string;
    certificationsAdded: string;
    descriptionsModified: string;
    highRiskChanges: string;
    warningTitle: string;
    warningMessage: string;
  };
}

export function DiffSummaryCards({ diffSummary, labels }: DiffSummaryCardsProps) {
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <StatCard label={labels.skillsAdded} value={diffSummary.skills_added} variant="success" />
        <StatCard
          label={labels.skillsRemoved}
          value={diffSummary.skills_removed}
          variant="warning"
        />
        <StatCard
          label={labels.certificationsAdded}
          value={diffSummary.certifications_added}
          variant="info"
        />
        <StatCard
          label={labels.descriptionsModified}
          value={diffSummary.descriptions_modified}
          variant="info"
        />
        <StatCard
          label={labels.highRiskChanges}
          value={diffSummary.high_risk_changes}
          variant={diffSummary.high_risk_changes > 0 ? 'danger' : 'success'}
        />
      </div>

      {diffSummary.high_risk_changes > 0 && (
        <div className="border-2 border-warning bg-[#FFF7ED] p-3 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-warning shrink-0 mt-0.5" />
          <div>
            <p className="font-mono text-xs font-bold uppercase text-[#C2410C]">
              {labels.warningTitle}
            </p>
            <p className="font-mono text-xs text-[#C2410C] mt-1">{labels.warningMessage}</p>
          </div>
        </div>
      )}
    </div>
  );
}

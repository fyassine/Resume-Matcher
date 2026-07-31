'use client';

import { useCallback, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Clock, GitCompare, Loader2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DiffSummaryCards,
  DiffChangeSections,
  isChangeEditable,
  type ChangeSelectionState,
} from '@/components/tailor/diff-helpers';
import type { ResumeDiffSummary } from '@/components/common/resume_previewer_context';
import type { ChangeAdjustment, TailorHistoryChange } from '@/lib/api/resume';

export interface TailorDiffEntry {
  diff_summary: ResumeDiffSummary;
  detailed_changes: TailorHistoryChange[];
  tailored_at: string;
}

const SECTION_LABELS = {
  summaryChanges: 'Summary changes',
  skillChanges: 'Skill changes',
  experienceChanges: 'Experience changes',
  researchChanges: 'Research changes',
  descriptionChanges: 'Description changes',
  educationChanges: 'Education changes',
  projectChanges: 'Project changes',
  certificationChanges: 'Certification changes',
  languageChanges: 'Language changes',
  awardChanges: 'Award changes',
};

const SUMMARY_LABELS = {
  skillsAdded: 'Skills Added',
  skillsRemoved: 'Skills Removed',
  certificationsAdded: 'Certs Added',
  descriptionsModified: 'Descriptions Modified',
  highRiskChanges: 'High-Risk Changes',
  warningTitle: 'High-risk changes detected',
  warningMessage:
    'Some changes significantly modify your original content. Review them carefully before sending.',
};

const SELECTION_LABELS = {
  acceptChange: 'Keep this change applied',
  editChange: 'Edit this change',
  resetEdit: 'Reset to AI version',
  excluded: 'Reverted',
};

/** A change's decision as currently recorded on the server. */
function storedDecision(change: TailorHistoryChange) {
  return {
    accepted: change.accepted !== false,
    edited: change.edited_value ?? null,
  };
}

interface EntryCardProps {
  entry: TailorDiffEntry;
  index: number;
  total: number;
  /** Absent in read-only mode (e.g. legacy localStorage-only history). */
  onApply?: (entryIndex: number, adjustments: ChangeAdjustment[]) => Promise<void>;
  isApplying?: boolean;
}

function EntryCard({ entry, index, total, onApply, isApplying = false }: EntryCardProps) {
  const [isExpanded, setIsExpanded] = useState(index === 0); // newest open by default
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(['summary', 'skills', 'descriptions', 'experience'])
  );

  // Pending decisions, keyed by change index. Absent = "as stored on the server".
  const [pending, setPending] = useState<Map<number, { accepted: boolean; edited: string | null }>>(
    new Map()
  );
  const [error, setError] = useState<string | null>(null);

  const decisionFor = useCallback(
    (changeIndex: number) =>
      pending.get(changeIndex) ?? storedDecision(entry.detailed_changes[changeIndex]),
    [pending, entry.detailed_changes]
  );

  const setDecision = useCallback(
    (changeIndex: number, next: { accepted: boolean; edited: string | null }) => {
      setPending((prev) => {
        const updated = new Map(prev);
        const stored = storedDecision(entry.detailed_changes[changeIndex]);
        // Drop the entry once it matches the server again, so the pending count
        // clears when the user undoes a decision by hand.
        if (next.accepted === stored.accepted && next.edited === stored.edited) {
          updated.delete(changeIndex);
        } else {
          updated.set(changeIndex, next);
        }
        return updated;
      });
    },
    [entry.detailed_changes]
  );

  const selection: ChangeSelectionState | undefined = useMemo(() => {
    if (!onApply) return undefined;
    return {
      isAccepted: (i) => decisionFor(i).accepted,
      getEditedValue: (i) => decisionFor(i).edited,
      onToggle: (i) => {
        const current = decisionFor(i);
        setDecision(i, { ...current, accepted: !current.accepted });
      },
      onEdit: (i, value) => {
        const change = entry.detailed_changes[i];
        setDecision(i, {
          ...decisionFor(i),
          // Typing the AI's wording back in means "no edit", not "an edit that
          // happens to match" — keeps the payload and the reset control honest.
          edited: value === change.new_value ? null : value,
        });
      },
      onResetEdit: (i) => setDecision(i, { ...decisionFor(i), edited: null }),
      labels: SELECTION_LABELS,
    };
  }, [onApply, decisionFor, setDecision, entry.detailed_changes]);

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  };

  const handleApply = async () => {
    if (!onApply || pending.size === 0) return;
    setError(null);
    const adjustments: ChangeAdjustment[] = [];
    pending.forEach((decision, changeIndex) => {
      const change = entry.detailed_changes[changeIndex];
      adjustments.push({
        index: changeIndex,
        // Echoed verbatim so the server can verify we mean the same change.
        field_path: change.field_path,
        change_type: change.change_type,
        original_value: change.original_value ?? null,
        new_value: change.new_value ?? null,
        accepted: decision.accepted,
        edited_value: decision.accepted && isChangeEditable(change) ? decision.edited : null,
      });
    });

    try {
      await onApply(index, adjustments);
      setPending(new Map());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the resume.');
    }
  };

  const formattedDate = (() => {
    try {
      return new Date(entry.tailored_at).toLocaleString(undefined, {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return entry.tailored_at;
    }
  })();

  const sessionLabel = `Session ${total - index}`;
  const revertedCount = entry.detailed_changes.filter((_, i) => !decisionFor(i).accepted).length;

  return (
    <div className="border-2 border-black bg-white">
      {/* Card header — always visible */}
      <button
        onClick={() => setIsExpanded((v) => !v)}
        className="w-full flex items-center justify-between p-4 hover:bg-paper-tint text-left"
        aria-expanded={isExpanded}
      >
        <div className="flex items-center gap-3 min-w-0">
          {isExpanded ? (
            <ChevronDown className="w-4 h-4 shrink-0" />
          ) : (
            <ChevronRight className="w-4 h-4 shrink-0" />
          )}
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-bold uppercase tracking-wider">
                {sessionLabel}
              </span>
              {index === 0 && (
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider bg-primary text-white px-1.5 py-0.5">
                  Latest
                </span>
              )}
              {revertedCount > 0 && (
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider border border-black px-1.5 py-0.5">
                  {revertedCount} reverted
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 mt-0.5">
              <Clock className="w-3 h-3 text-steel-grey shrink-0" />
              <span className="font-mono text-xs text-steel-grey">{formattedDate}</span>
            </div>
          </div>
        </div>

        {/* Mini stat summary — always visible */}
        <div className="flex items-center gap-3 shrink-0 ml-4">
          <MiniStat
            value={entry.diff_summary.skills_added}
            label="+"
            colorClass="text-success"
            title={`${entry.diff_summary.skills_added} skills added`}
          />
          <MiniStat
            value={entry.diff_summary.skills_removed}
            label="−"
            colorClass="text-destructive"
            title={`${entry.diff_summary.skills_removed} skills removed`}
          />
          <MiniStat
            value={entry.diff_summary.descriptions_modified}
            label="~"
            colorClass="text-primary"
            title={`${entry.diff_summary.descriptions_modified} descriptions modified`}
          />
          {entry.diff_summary.high_risk_changes > 0 && (
            <MiniStat
              value={entry.diff_summary.high_risk_changes}
              label="!"
              colorClass="text-warning"
              title={`${entry.diff_summary.high_risk_changes} high-risk changes`}
            />
          )}
        </div>
      </button>

      {/* Expanded content */}
      {isExpanded && (
        <div className="border-t-2 border-black p-4 space-y-4">
          {selection && (
            <p className="font-mono text-[11px] text-steel-grey">
              {'// '}
              Untick a change to revert it in this resume, or edit its wording. Applying updates the
              saved resume.
            </p>
          )}

          <DiffSummaryCards diffSummary={entry.diff_summary} labels={SUMMARY_LABELS} />
          <DiffChangeSections
            detailedChanges={entry.detailed_changes}
            expandedSections={expandedSections}
            onToggleSection={toggleSection}
            labels={SECTION_LABELS}
            selection={selection}
          />

          {error && (
            <div className="border-2 border-destructive bg-[#FEF2F2] p-3 font-mono text-xs text-destructive">
              {error}
            </div>
          )}

          {selection && (
            <div className="flex items-center justify-between gap-3 border-t-2 border-black pt-3">
              <span className="font-mono text-xs text-steel-grey">
                {pending.size === 0
                  ? 'No pending changes'
                  : `${pending.size} pending change${pending.size === 1 ? '' : 's'}`}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setPending(new Map());
                    setError(null);
                  }}
                  disabled={pending.size === 0 || isApplying}
                  className="gap-2"
                >
                  <Undo2 className="w-3 h-3" />
                  Discard
                </Button>
                <Button
                  size="sm"
                  onClick={handleApply}
                  disabled={pending.size === 0 || isApplying}
                  className="gap-2"
                >
                  {isApplying ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Applying...
                    </>
                  ) : (
                    'Apply to resume'
                  )}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

interface MiniStatProps {
  value: number;
  label: string;
  colorClass: string;
  title: string;
}

function MiniStat({ value, label, colorClass, title }: MiniStatProps) {
  if (value === 0) return null;
  return (
    <span className={`font-mono text-xs font-bold ${colorClass}`} title={title}>
      {label}
      {value}
    </span>
  );
}

// ---------------------------------------------------------------------------
// TailorDiffPanel — main export
// ---------------------------------------------------------------------------
interface TailorDiffPanelProps {
  entries: TailorDiffEntry[];
  /** Omit to render the history read-only (no checkboxes, no editors). */
  onApply?: (entryIndex: number, adjustments: ChangeAdjustment[]) => Promise<void>;
  isApplying?: boolean;
  /** Server-reported changes it declined to touch, e.g. hand-edited fields. */
  warnings?: string[];
}

export function TailorDiffPanel({
  entries,
  onApply,
  isApplying = false,
  warnings = [],
}: TailorDiffPanelProps) {
  if (entries.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center h-full py-20 gap-4">
        <GitCompare className="w-10 h-10 text-steel-grey" />
        <p className="font-mono text-sm text-steel-grey uppercase tracking-wider text-center">
          No tailor history yet
        </p>
      </div>
    );
  }

  return (
    <div className="p-6 space-y-4">
      {/* Header */}
      <div className="flex items-center gap-2 border-b-2 border-black pb-3">
        <GitCompare className="w-4 h-4" />
        <span className="font-mono text-xs uppercase tracking-wider text-steel-grey">
          {entries.length} tailor {entries.length === 1 ? 'session' : 'sessions'} — newest first
        </span>
      </div>

      {warnings.length > 0 && (
        <div className="border-2 border-warning bg-[#FFF7ED] p-3 space-y-1">
          <p className="font-mono text-xs font-bold uppercase text-[#C2410C]">
            Some changes were left as they are
          </p>
          {warnings.map((warning, idx) => (
            <p key={idx} className="font-mono text-xs text-[#C2410C]">
              {warning}
            </p>
          ))}
        </div>
      )}

      {/* Entry cards — entries[0] is newest */}
      {entries.map((entry, idx) => (
        <EntryCard
          key={entry.tailored_at}
          entry={entry}
          index={idx}
          total={entries.length}
          onApply={onApply}
          isApplying={isApplying}
        />
      ))}
    </div>
  );
}

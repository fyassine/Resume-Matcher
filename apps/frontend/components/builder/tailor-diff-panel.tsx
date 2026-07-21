'use client';

import { useState } from 'react';
import { ChevronDown, ChevronRight, Clock, GitCompare } from 'lucide-react';
import { DiffSummaryCards, DiffChangeSections } from '@/components/tailor/diff-helpers';
import type {
  ResumeDiffSummary,
  ResumeFieldDiff,
} from '@/components/common/resume_previewer_context';

export interface TailorDiffEntry {
  diff_summary: ResumeDiffSummary;
  detailed_changes: ResumeFieldDiff[];
  tailored_at: string;
}

interface EntryCardProps {
  entry: TailorDiffEntry;
  index: number;
  total: number;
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

function EntryCard({ entry, index, total }: EntryCardProps) {
  const [isExpanded, setIsExpanded] = useState(index === 0); // newest open by default
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(['summary', 'skills', 'descriptions', 'experience'])
  );

  const toggleSection = (section: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(section)) {
        next.delete(section);
      } else {
        next.add(section);
      }
      return next;
    });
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
          <DiffSummaryCards diffSummary={entry.diff_summary} labels={SUMMARY_LABELS} />
          <DiffChangeSections
            detailedChanges={entry.detailed_changes}
            expandedSections={expandedSections}
            onToggleSection={toggleSection}
            labels={SECTION_LABELS}
          />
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
}

export function TailorDiffPanel({ entries }: TailorDiffPanelProps) {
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

      {/* Entry cards — entries[0] is newest */}
      {entries.map((entry, idx) => (
        <EntryCard key={entry.tailored_at} entry={entry} index={idx} total={entries.length} />
      ))}
    </div>
  );
}

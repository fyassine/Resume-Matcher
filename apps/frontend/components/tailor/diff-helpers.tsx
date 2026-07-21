'use client';

import { ChevronDown, ChevronRight, AlertTriangle } from 'lucide-react';
import type {
  ResumeDiffSummary,
  ResumeFieldDiff,
} from '@/components/common/resume_previewer_context';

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
  isExpanded: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

export function ChangeSection({
  title,
  count,
  isExpanded,
  onToggle,
  children,
}: ChangeSectionProps) {
  return (
    <div className="border-2 border-black bg-white">
      <button
        onClick={onToggle}
        className="w-full flex items-center justify-between p-3 hover:bg-paper-tint"
      >
        <div className="flex items-center gap-2">
          {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          <span className="font-mono text-sm font-bold uppercase tracking-wider">
            {title} ({count})
          </span>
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
}

export function ChangeItem({ change }: ChangeItemProps) {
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

  return (
    <div className={`p-3 border border-black ${typeBackgrounds[change.change_type]}`}>
      <div className="flex items-start gap-2">
        <span
          className={`font-mono text-base font-bold uppercase tracking-wider ${typeGlyphColors[change.change_type]}`}
          aria-hidden="true"
        >
          {typeLabels[change.change_type]}
        </span>
        <div className="flex-1">
          {change.original_value && (
            <div className="line-through text-destructive font-mono text-sm mb-1">
              {change.original_value}
            </div>
          )}
          {change.new_value && (
            <div className="text-ink-soft font-mono text-sm">{change.new_value}</div>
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
}

export function DiffChangeSections({
  detailedChanges,
  expandedSections,
  onToggleSection,
  labels,
}: DiffChangeSectionsProps) {
  const summaryChanges = detailedChanges.filter((c) => c.field_type === 'summary');
  const skillChanges = detailedChanges.filter((c) => c.field_type === 'skill');
  const descChanges = detailedChanges.filter((c) => c.field_type === 'description');
  const certChanges = detailedChanges.filter((c) => c.field_type === 'certification');
  const experienceChanges = detailedChanges.filter((c) => c.field_type === 'experience');
  const researchChanges = detailedChanges.filter((c) => c.field_type === 'research');
  const educationChanges = detailedChanges.filter((c) => c.field_type === 'education');
  const projectChanges = detailedChanges.filter((c) => c.field_type === 'project');
  const languageChanges = detailedChanges.filter((c) => c.field_type === 'language');
  const awardChanges = detailedChanges.filter((c) => c.field_type === 'award');

  return (
    <div className="space-y-4">
      {summaryChanges.length > 0 && (
        <ChangeSection
          title={labels.summaryChanges}
          count={summaryChanges.length}
          isExpanded={expandedSections.has('summary')}
          onToggle={() => onToggleSection('summary')}
        >
          {summaryChanges.map((change, idx) => (
            <ChangeItem key={idx} change={change} />
          ))}
        </ChangeSection>
      )}

      {skillChanges.length > 0 && (
        <ChangeSection
          title={labels.skillChanges}
          count={skillChanges.length}
          isExpanded={expandedSections.has('skills')}
          onToggle={() => onToggleSection('skills')}
        >
          {skillChanges.map((change, idx) => (
            <ChangeItem key={idx} change={change} />
          ))}
        </ChangeSection>
      )}

      {experienceChanges.length > 0 && (
        <ChangeSection
          title={labels.experienceChanges}
          count={experienceChanges.length}
          isExpanded={expandedSections.has('experience')}
          onToggle={() => onToggleSection('experience')}
        >
          {experienceChanges.map((change, idx) => (
            <ChangeItem key={idx} change={change} />
          ))}
        </ChangeSection>
      )}

      {researchChanges.length > 0 && (
        <ChangeSection
          title={labels.researchChanges}
          count={researchChanges.length}
          isExpanded={expandedSections.has('research')}
          onToggle={() => onToggleSection('research')}
        >
          {researchChanges.map((change, idx) => (
            <ChangeItem key={idx} change={change} />
          ))}
        </ChangeSection>
      )}

      {descChanges.length > 0 && (
        <ChangeSection
          title={labels.descriptionChanges}
          count={descChanges.length}
          isExpanded={expandedSections.has('descriptions')}
          onToggle={() => onToggleSection('descriptions')}
        >
          {descChanges.map((change, idx) => (
            <ChangeItem key={idx} change={change} />
          ))}
        </ChangeSection>
      )}

      {educationChanges.length > 0 && (
        <ChangeSection
          title={labels.educationChanges}
          count={educationChanges.length}
          isExpanded={expandedSections.has('education')}
          onToggle={() => onToggleSection('education')}
        >
          {educationChanges.map((change, idx) => (
            <ChangeItem key={idx} change={change} />
          ))}
        </ChangeSection>
      )}

      {projectChanges.length > 0 && (
        <ChangeSection
          title={labels.projectChanges}
          count={projectChanges.length}
          isExpanded={expandedSections.has('project')}
          onToggle={() => onToggleSection('project')}
        >
          {projectChanges.map((change, idx) => (
            <ChangeItem key={idx} change={change} />
          ))}
        </ChangeSection>
      )}

      {certChanges.length > 0 && (
        <ChangeSection
          title={labels.certificationChanges}
          count={certChanges.length}
          isExpanded={expandedSections.has('certifications')}
          onToggle={() => onToggleSection('certifications')}
        >
          {certChanges.map((change, idx) => (
            <ChangeItem key={idx} change={change} />
          ))}
        </ChangeSection>
      )}

      {languageChanges.length > 0 && (
        <ChangeSection
          title={labels.languageChanges}
          count={languageChanges.length}
          isExpanded={expandedSections.has('languages')}
          onToggle={() => onToggleSection('languages')}
        >
          {languageChanges.map((change, idx) => (
            <ChangeItem key={idx} change={change} />
          ))}
        </ChangeSection>
      )}

      {awardChanges.length > 0 && (
        <ChangeSection
          title={labels.awardChanges}
          count={awardChanges.length}
          isExpanded={expandedSections.has('awards')}
          onToggle={() => onToggleSection('awards')}
        >
          {awardChanges.map((change, idx) => (
            <ChangeItem key={idx} change={change} />
          ))}
        </ChangeSection>
      )}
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

'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { AlertTriangle, CheckCircle, X, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useTranslations } from '@/lib/i18n';
import {
  DiffSummaryCards,
  DiffChangeSections,
  isChangeEditable,
  type ChangeSelectionState,
} from '@/components/tailor/diff-helpers';
import type { ChangeAdjustment } from '@/lib/api/resume';
import type {
  ResumeDiffSummary,
  ResumeFieldDiff,
} from '@/components/common/resume_previewer_context';

interface DiffPreviewModalProps {
  isOpen: boolean;
  isConfirming?: boolean;
  onClose: () => void;
  onReject: () => void;
  /** Receives the user's per-change decisions; empty means "apply as previewed". */
  onConfirm: (adjustments: ChangeAdjustment[]) => void;
  diffSummary?: ResumeDiffSummary;
  detailedChanges?: ResumeFieldDiff[];
  errorMessage?: string;
}

export function DiffPreviewModal({
  isOpen,
  isConfirming = false,
  onClose,
  onReject,
  onConfirm,
  diffSummary,
  detailedChanges,
  errorMessage,
}: DiffPreviewModalProps) {
  const { t } = useTranslations();
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(['summary', 'skills', 'descriptions', 'experience'])
  );

  // Per-change decisions, addressed by index into `detailedChanges`.
  // Everything starts accepted and unedited; we only track the deviations.
  const [rejected, setRejected] = useState<Set<number>>(new Set());
  const [edits, setEdits] = useState<Map<number, string>>(new Map());

  // A fresh preview (regenerate) must not inherit the previous run's ticks.
  useEffect(() => {
    setRejected(new Set());
    setEdits(new Map());
  }, [detailedChanges]);

  const toggleChange = useCallback((index: number) => {
    setRejected((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }, []);

  const editChange = useCallback((index: number, value: string) => {
    setEdits((prev) => new Map(prev).set(index, value));
  }, []);

  const resetEdit = useCallback((index: number) => {
    setEdits((prev) => {
      const next = new Map(prev);
      next.delete(index);
      return next;
    });
  }, []);

  const setAllAccepted = useCallback(
    (accepted: boolean) => {
      if (accepted) {
        setRejected(new Set());
      } else {
        setRejected(new Set((detailedChanges ?? []).map((_, i) => i)));
      }
    },
    [detailedChanges]
  );

  const selection: ChangeSelectionState = useMemo(
    () => ({
      isAccepted: (index) => !rejected.has(index),
      getEditedValue: (index) => edits.get(index) ?? null,
      onToggle: toggleChange,
      onEdit: editChange,
      onResetEdit: resetEdit,
      labels: {
        acceptChange: t('tailor.diffModal.acceptChange'),
        editChange: t('tailor.diffModal.editChange'),
        resetEdit: t('tailor.diffModal.resetEdit'),
        doneEditing: t('tailor.diffModal.doneEditing'),
        excluded: t('tailor.diffModal.excluded'),
      },
    }),
    [rejected, edits, toggleChange, editChange, resetEdit, t]
  );

  const totalChanges = detailedChanges?.length ?? 0;
  const selectedCount = totalChanges - rejected.size;

  const handleConfirm = useCallback(() => {
    const changes = detailedChanges ?? [];
    const adjustments: ChangeAdjustment[] = [];

    changes.forEach((change, index) => {
      const accepted = !rejected.has(index);
      const edited = edits.get(index);
      // An edit only counts when the change is applied, is editable at all, and
      // the text actually differs from what the model produced.
      const editedValue =
        accepted && edited !== undefined && isChangeEditable(change) && edited !== change.new_value
          ? edited
          : null;
      if (accepted && editedValue === null) return; // Unchanged — the server's default.

      adjustments.push({
        index,
        // Echoed verbatim so the server can prove we mean the same change.
        field_path: change.field_path,
        change_type: change.change_type,
        original_value: change.original_value ?? null,
        new_value: change.new_value ?? null,
        accepted,
        edited_value: editedValue,
      });
    });

    onConfirm(adjustments);
  }, [detailedChanges, rejected, edits, onConfirm]);

  // Elapsed timer while confirming
  const [elapsed, setElapsed] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (isConfirming) {
      setElapsed(0);
      intervalRef.current = setInterval(() => setElapsed((s) => s + 1), 1000);
    } else {
      if (intervalRef.current) clearInterval(intervalRef.current);
      setElapsed(0);
    }
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [isConfirming]);

  if (!diffSummary || !detailedChanges) {
    return (
      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          if (!open && !isConfirming) {
            onClose();
          }
        }}
      >
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col p-6 bg-background border-2 border-black shadow-sw-lg">
          <DialogHeader className="border-b-2 border-black pb-4 bg-white -mx-6 -mt-6 px-6 pt-6">
            <DialogTitle className="font-serif text-2xl font-bold uppercase tracking-tight">
              {t('tailor.missingDiffDialog.title')}
            </DialogTitle>
          </DialogHeader>

          <div className="mt-6 border-2 border-black bg-white p-4 font-mono text-xs text-ink-soft">
            {t('tailor.missingDiffDialog.description')}
          </div>
          <div className="mt-3 flex items-center gap-2 font-mono text-xs text-amber-700">
            <AlertTriangle className="w-4 h-4" />
            <span>{t('tailor.missingDiffDialog.confirmLabel')}</span>
          </div>

          <div className="flex justify-end items-center gap-3 pt-4 border-t-2 border-black bg-white -mx-6 -mb-6 px-6 py-4">
            <Button variant="outline" onClick={onClose} disabled={isConfirming} className="gap-2">
              {t('common.cancel')}
            </Button>
            <Button
              variant="warning"
              onClick={() => onConfirm([])}
              disabled={isConfirming}
              className="gap-2"
            >
              {isConfirming ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t('common.saving')}
                </>
              ) : (
                t('tailor.missingDiffDialog.confirmLabel')
              )}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  const toggleSection = (section: string) => {
    const newExpanded = new Set(expandedSections);
    if (newExpanded.has(section)) {
      newExpanded.delete(section);
    } else {
      newExpanded.add(section);
    }
    setExpandedSections(newExpanded);
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isConfirming) {
          onClose();
        }
      }}
    >
      <DialogContent className="max-w-5xl max-h-[90vh] overflow-hidden flex flex-col p-6 bg-background border-2 border-black shadow-sw-lg">
        <DialogHeader className="border-b-2 border-black pb-4 bg-white -mx-6 -mt-6 px-6 pt-6">
          <DialogTitle className="font-serif text-2xl font-bold uppercase tracking-tight">
            {t('tailor.diffModal.title')}
          </DialogTitle>
          <p className="font-mono text-xs text-ink-soft mt-2">
            {'// '}
            {t('tailor.diffModal.subtitle')}
          </p>
        </DialogHeader>

        {/* Summary cards */}
        <div className="border-2 border-black bg-white p-4 mt-4">
          <div className="flex items-center gap-2 mb-3">
            <div className="w-3 h-3 bg-primary"></div>
            <h3 className="font-mono text-sm font-bold uppercase tracking-wider">
              {t('tailor.diffModal.summary')}
            </h3>
          </div>
          <DiffSummaryCards
            diffSummary={diffSummary}
            labels={{
              skillsAdded: t('tailor.diffModal.skillsAdded'),
              skillsRemoved: t('tailor.diffModal.skillsRemoved'),
              certificationsAdded: t('tailor.diffModal.certificationsAdded'),
              descriptionsModified: t('tailor.diffModal.descriptionsModified'),
              highRiskChanges: t('tailor.diffModal.highRiskChanges'),
              warningTitle: t('tailor.diffModal.warningTitle', {
                count: diffSummary.high_risk_changes,
              }),
              warningMessage: t('tailor.diffModal.warningMessage'),
            }}
          />
        </div>

        {/* Selection toolbar — what will actually be applied */}
        <div className="mt-4 border-2 border-black bg-white px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-xs font-bold uppercase tracking-wider">
            {t('tailor.diffModal.selectedCount', {
              selected: selectedCount,
              total: totalChanges,
            })}
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAllAccepted(true)}
              disabled={isConfirming || selectedCount === totalChanges}
            >
              {t('tailor.diffModal.selectAll')}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setAllAccepted(false)}
              disabled={isConfirming || selectedCount === 0}
            >
              {t('tailor.diffModal.deselectAll')}
            </Button>
          </div>
        </div>

        <p className="mt-2 font-mono text-[11px] text-steel-grey">
          {'// '}
          {t('tailor.diffModal.selectionHint')}
        </p>

        {errorMessage && (
          <div className="mt-4 border-2 border-red-600 bg-red-50 p-3 font-mono text-xs text-red-700">
            {errorMessage}
          </div>
        )}

        {/* Detailed changes list */}
        <div className="flex-1 min-h-0 overflow-y-auto mt-4">
          <DiffChangeSections
            detailedChanges={detailedChanges}
            expandedSections={expandedSections}
            onToggleSection={toggleSection}
            labels={{
              summaryChanges: t('tailor.diffModal.summaryChanges'),
              skillChanges: t('tailor.diffModal.skillChanges'),
              experienceChanges: t('tailor.diffModal.experienceChanges'),
              researchChanges: t('tailor.diffModal.researchChanges'),
              descriptionChanges: t('tailor.diffModal.descriptionChanges'),
              educationChanges: t('tailor.diffModal.educationChanges'),
              projectChanges: t('tailor.diffModal.projectChanges'),
              certificationChanges: t('tailor.diffModal.certificationChanges'),
              languageChanges: t('tailor.diffModal.languageChanges'),
              awardChanges: t('tailor.diffModal.awardChanges'),
            }}
            selection={selection}
          />
        </div>

        {/* Action buttons */}
        <div className="flex justify-between items-center pt-4 border-t-2 border-black bg-white -mx-6 -mb-6 px-6 py-4">
          <Button variant="outline" onClick={onReject} disabled={isConfirming} className="gap-2">
            <X className="w-4 h-4" />
            {t('tailor.diffModal.rejectButton')}
          </Button>
          <div className="flex items-center gap-3">
            {isConfirming && elapsed > 0 && (
              <span className="font-mono text-xs text-steel-grey">{elapsed}s</span>
            )}
            <Button
              onClick={handleConfirm}
              disabled={isConfirming}
              className="gap-2 bg-success hover:bg-green-800"
            >
              {isConfirming ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {t('common.saving')}
                </>
              ) : (
                <>
                  <CheckCircle className="w-4 h-4" />
                  {selectedCount === totalChanges
                    ? t('tailor.diffModal.confirmButton')
                    : t('tailor.diffModal.confirmSelectedButton', { count: selectedCount })}
                </>
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

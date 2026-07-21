'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import ChevronLeft from 'lucide-react/dist/esm/icons/chevron-left';
import ChevronRight from 'lucide-react/dist/esm/icons/chevron-right';
import Check from 'lucide-react/dist/esm/icons/check';
import {
  SECTIONS as DEFAULT_SECTIONS,
  type ChecklistSection,
} from '@/lib/builder/checklist-sections';

interface ChecklistPanelProps {
  sections?: ChecklistSection[];
  initialCompleted?: string[];
  startStep?: number;
  startStepResolver?: (completedIds: string[]) => number;
  storageKey?: string;
  onAllComplete?: (allDone: boolean) => void;
  onCompletedChange?: (ids: string[]) => void;
}

const readStoredCompleted = (storageKey?: string): string[] | null => {
  if (!storageKey || typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter((v): v is string => typeof v === 'string');
    }
  } catch {
    // Ignore corrupt entry
  }
  return null;
};

export const ChecklistPanel: React.FC<ChecklistPanelProps> = ({
  sections = DEFAULT_SECTIONS,
  initialCompleted,
  startStep,
  startStepResolver,
  storageKey,
  onAllComplete,
  onCompletedChange,
}) => {
  const sectionIds = useMemo(() => sections.map((s) => s.id), [sections]);

  // Initialize state WITHOUT reading localStorage so the server-rendered HTML
  // and the first client render match (avoids a hydration mismatch). The
  // persisted state is loaded from localStorage in the mount effect below.
  const [completed, setCompleted] = useState<Set<string>>(() => {
    const seedList = initialCompleted ?? [];
    const validIds = seedList.filter((id) => sectionIds.includes(id));
    return new Set(validIds);
  });

  const [currentStep, setCurrentStep] = useState<number>(() => {
    const seedList = initialCompleted ?? [];
    if (typeof startStep === 'number') return Math.min(startStep, sections.length - 1);
    if (startStepResolver) {
      const resolved = startStepResolver(seedList.filter((id) => sectionIds.includes(id)));
      return Math.max(0, Math.min(resolved, sections.length - 1));
    }
    return 0;
  });

  // Load persisted state from localStorage after mount, and reload when the
  // storageKey changes (e.g., switching resumes without unmount). Running this
  // post-mount (rather than in the useState initializers) keeps SSR/first-paint
  // deterministic and avoids a hydration mismatch.
  const hasHydrated = useRef(false);
  const lastStorageKey = useRef<string | undefined>(storageKey);
  useEffect(() => {
    if (hasHydrated.current && lastStorageKey.current === storageKey) return;
    hasHydrated.current = true;
    lastStorageKey.current = storageKey;
    const stored = readStoredCompleted(storageKey);
    const seedList = stored ?? initialCompleted ?? [];
    const validIds = seedList.filter((id) => sectionIds.includes(id));
    setCompleted(new Set(validIds));
    if (typeof startStep === 'number') {
      setCurrentStep(Math.min(startStep, sections.length - 1));
    } else if (startStepResolver) {
      setCurrentStep(Math.max(0, Math.min(startStepResolver(validIds), sections.length - 1)));
    } else {
      setCurrentStep(0);
    }
  }, [storageKey, initialCompleted, sectionIds, sections.length, startStep, startStepResolver]);

  // Persist + notify parent whenever the completed set changes. Runs after
  // commit so parent setState calls don't fire during this component's render
  // (which React flags in StrictMode as "Cannot update a component while
  // rendering a different component").
  const lastNotifiedRef = useRef<string>('');
  useEffect(() => {
    const ids = Array.from(completed);
    const serialized = JSON.stringify(ids);
    // Guard against double-fire when the effect re-runs but the actual
    // contents haven't changed (e.g. after a storageKey switch).
    if (lastNotifiedRef.current === serialized) return;
    lastNotifiedRef.current = serialized;

    if (storageKey && typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(storageKey, serialized);
      } catch {
        // Quota or privacy mode — ignore
      }
    }
    onCompletedChange?.(ids);
    onAllComplete?.(completed.size === sections.length);
  }, [completed, storageKey, sections.length, onAllComplete, onCompletedChange]);

  const total = sections.length;
  const section = sections[currentStep];
  const isFirst = currentStep === 0;
  const isLast = currentStep === total - 1;
  const isCompleted = completed.has(section.id);
  const completedCount = completed.size;
  const allComplete = completedCount === total;

  const toggleComplete = () => {
    setCompleted((prev) => {
      const next = new Set(prev);
      if (next.has(section.id)) next.delete(section.id);
      else next.add(section.id);
      return next;
    });
  };

  const goPrev = () => setCurrentStep((s) => Math.max(0, s - 1));
  const goNext = () => setCurrentStep((s) => Math.min(total - 1, s + 1));

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Progress */}
      <div className="border-2 border-black bg-card p-3 shadow-sw-default">
        <div className="flex items-center justify-between mb-2">
          <span className="font-mono text-xs font-bold uppercase tracking-wider">
            📋 Tailoring Checklist
          </span>
          <span className="font-mono text-xs text-steel-grey">
            {completedCount}/{total} complete
          </span>
        </div>
        <div className="h-1.5 bg-secondary border border-black">
          <div
            className="h-full bg-green-700 transition-all"
            style={{ width: `${(completedCount / total) * 100}%` }}
          />
        </div>
      </div>

      {/* Two-column layout */}
      <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
        {/* Left: current step header + advice */}
        <div className="md:col-span-2 border-2 border-black bg-card p-5 shadow-sw-default">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-blue-700 mb-2">
            Step {currentStep + 1} of {total}
          </p>
          <h2 className="font-serif text-2xl font-bold uppercase tracking-tight leading-tight mb-3">
            {section.emoji} {section.title}
          </h2>
          <p className="font-mono text-xs text-ink-soft leading-relaxed">{section.description}</p>
        </div>

        {/* Right: items + nav */}
        <div className="md:col-span-3 border-2 border-black bg-card shadow-sw-default flex flex-col">
          <ul className="p-5 space-y-3 flex-1">
            {section.items.map((item, idx) => (
              <li key={idx} className="flex items-start gap-3">
                <span className="font-mono text-xs text-steel-grey mt-1 flex-shrink-0">
                  {String(idx + 1).padStart(2, '0')}
                </span>
                <span className="font-mono text-sm text-ink-soft leading-relaxed">{item}</span>
              </li>
            ))}
          </ul>

          {/* Mark complete */}
          <div className="border-t-2 border-black p-4">
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isCompleted}
                onChange={toggleComplete}
                className="w-4 h-4 border-2 border-black rounded-none accent-green-700 cursor-pointer"
              />
              <span
                className={`font-mono text-xs font-bold uppercase tracking-wider ${
                  isCompleted ? 'text-green-700' : 'text-foreground'
                }`}
              >
                {isCompleted ? (
                  <span className="inline-flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    Step Complete
                  </span>
                ) : (
                  'Mark step complete'
                )}
              </span>
            </label>
          </div>

          {/* Nav */}
          <div className="border-t-2 border-black p-3 flex items-center justify-between gap-2">
            <Button variant="outline" size="sm" onClick={goPrev} disabled={isFirst}>
              <ChevronLeft className="w-4 h-4" />
              Previous
            </Button>
            <span className="font-mono text-xs text-steel-grey">
              {currentStep + 1} / {total}
            </span>
            {isLast ? (
              <Button
                variant="success"
                size="sm"
                onClick={() => {
                  // Ensure the last step is marked complete without toggling
                  // it off. Once everything is done this becomes a no-op so
                  // pressing it doesn't un-complete the checklist.
                  if (allComplete) return;
                  setCompleted((prev) => {
                    if (prev.has(section.id)) return prev;
                    const next = new Set(prev);
                    next.add(section.id);
                    return next;
                  });
                }}
                disabled={allComplete}
              >
                <Check className="w-4 h-4" />
                {allComplete ? 'All Done' : 'Finish'}
              </Button>
            ) : (
              <Button variant="outline" size="sm" onClick={goNext}>
                Next Step
                <ChevronRight className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

'use client';

import React from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useTranslations } from '@/lib/i18n';

interface DraggableListItemProps {
  id: number;
  children: React.ReactNode;
  /** Whether this entry is omitted from the rendered resume / PDF. */
  isHidden?: boolean;
  /** Toggle this entry's visibility. Omit to render no visibility control. */
  onToggleHidden?: () => void;
}

/**
 * DraggableListItem Component
 *
 * Generic wrapper for list items (experience, education, projects, etc.) to make them draggable using @dnd-kit.
 * Provides:
 * - Drag handle (grip icon) for initiating drag operations
 * - Visual feedback during drag (opacity, cursor)
 * - Per-entry visibility toggle, mirroring the section-level toggle in SectionHeader
 * - Keyboard accessibility for drag operations
 * - Swiss International Style aesthetic (square corners, high contrast)
 */
export const DraggableListItem: React.FC<DraggableListItemProps> = ({
  id,
  children,
  isHidden = false,
  onToggleHidden,
}) => {
  const { t } = useTranslations();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  return (
    <div ref={setNodeRef} style={style} className="relative">
      {/* Drag Handle */}
      <div
        {...attributes}
        {...listeners}
        className="absolute left-0 top-0 h-full w-4 flex items-start justify-center cursor-grab active:cursor-grabbing z-10"
        title="Drag to reorder"
      >
        <GripVertical className="w-4 h-4 text-steel-grey hover:text-ink-soft transition-colors" />
      </div>

      {/* List Item Content - add left padding to make room for drag handle.
          A hidden entry stays fully editable; the opacity-60 fade matches the
          hidden-section treatment in SectionHeader. */}
      <div className={`pl-4 ${isHidden ? 'opacity-60' : ''}`}>
        {onToggleHidden && (
          <div className="flex items-center justify-end gap-2 pb-1">
            {isHidden && (
              <span className="font-mono text-[10px] uppercase tracking-wider text-orange-600 bg-white px-1.5 py-0.5 border border-orange-500">
                {t('builder.sectionHeader.hiddenFromPdfTag')}
              </span>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-steel-grey"
              onClick={onToggleHidden}
              aria-pressed={isHidden}
              aria-label={
                isHidden ? t('builder.listItem.showEntry') : t('builder.listItem.hideEntry')
              }
              title={isHidden ? t('builder.listItem.showEntry') : t('builder.listItem.hideEntry')}
            >
              {isHidden ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </Button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
};

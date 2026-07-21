'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

/**
 * Swiss International Style Tabs Component
 *
 * Design Principles:
 * - Square corners (rounded-none) - Brutalist aesthetic
 * - Hard shadows on active tab
 * - Black borders for high contrast
 * - Monospace uppercase text
 */

export type TabAccent = 'red' | 'green';

export interface Tab {
  id: string;
  label: string;
  disabled?: boolean;
  accent?: TabAccent;
}

export interface RetroTabsProps {
  tabs: Tab[];
  activeTab: string;
  onTabChange: (tabId: string) => void;
  className?: string;
}

export const RetroTabs: React.FC<RetroTabsProps> = ({
  tabs,
  activeTab,
  onTabChange,
  className,
}) => {
  return (
    <div className={cn('flex gap-0 border-b border-black', className)}>
      {tabs.map((tab) => {
        const isActive = activeTab === tab.id;
        const isDisabled = tab.disabled;
        const accent = tab.accent;
        const isRed = accent === 'red';
        const isGreen = accent === 'green';
        const accented = isRed || isGreen;

        return (
          <button
            key={tab.id}
            onClick={() => !isDisabled && onTabChange(tab.id)}
            disabled={isDisabled}
            className={cn(
              'px-4 py-2 font-mono text-xs uppercase tracking-wider transition-all',
              'border border-b-0 -mb-px',
              isRed && 'border-red-600',
              isGreen && 'border-green-700',
              !accented && 'border-black',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2',
              isRed && 'focus-visible:ring-red-600',
              isGreen && 'focus-visible:ring-green-700',
              !accented && 'focus-visible:ring-blue-700',
              isActive && [
                'bg-white font-bold border-b-white',
                'shadow-[2px_-2px_0px_0px_rgba(0,0,0,0.1)]',
                isRed && 'text-red-600',
                isGreen && 'text-green-700',
                !accented && 'text-black',
              ],
              !isActive &&
                !isDisabled && [
                  isRed && 'bg-red-50 text-red-600 hover:bg-red-100',
                  isGreen && 'bg-green-50 text-green-700 hover:bg-green-100',
                  !accented && 'bg-secondary text-ink-soft hover:bg-[#D8D8D2] hover:text-black',
                ],
              isDisabled && 'bg-paper-tint text-steel-grey cursor-not-allowed opacity-50'
            )}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
};

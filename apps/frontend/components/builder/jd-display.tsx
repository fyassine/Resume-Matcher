'use client';

import { FileText } from 'lucide-react';
import { useTranslations } from '@/lib/i18n';

interface JDDisplayProps {
  content: string;
}

/**
 * Read-only display of the job description.
 * Shows the original JD text in a scrollable container.
 */
export function JDDisplay({ content }: JDDisplayProps) {
  const { t } = useTranslations();

  return (
    <div className="h-full flex flex-col">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-paper-tint bg-paper-tint">
        <FileText className="w-4 h-4 text-ink-soft shrink-0" />
        <div className="flex flex-col">
          <h3 className="font-mono text-xs font-bold uppercase text-ink-soft">
            {t('builder.jdMatch.jobDescriptionTitle')}
          </h3>
          <span className="text-[10px] text-transparent select-none font-mono leading-tight">
            ·
          </span>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-4">
        <div className="whitespace-pre-wrap text-xs leading-relaxed text-ink-soft">{content}</div>
      </div>
    </div>
  );
}

'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Label } from '@/components/ui/label';
import { useTranslations } from '@/lib/i18n';

const RichTextEditor = dynamic(
  () => import('@/components/ui/rich-text-editor').then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[150px] border border-black bg-transparent" aria-busy="true" />
    ),
  }
);

interface GenericTextFormProps {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
}

export const GenericTextForm: React.FC<GenericTextFormProps> = ({
  value,
  onChange,
  label,
  placeholder,
}) => {
  const { t } = useTranslations();
  const finalLabel = label ?? t('builder.customSections.contentLabel');
  const finalPlaceholder = placeholder ?? t('builder.customSections.defaultTextPlaceholder');

  return (
    <div className="space-y-2">
      <Label className="font-mono text-xs uppercase tracking-wider text-steel-grey">
        {finalLabel}
      </Label>
      <RichTextEditor
        value={value || ''}
        onChange={onChange}
        placeholder={finalPlaceholder}
        minHeight="150px"
        preserveHtml
      />
    </div>
  );
};

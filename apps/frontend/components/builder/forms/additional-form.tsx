'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Label } from '@/components/ui/label';
import { AdditionalInfo } from '@/components/dashboard/resume-component';
import { useTranslations } from '@/lib/i18n';

const RichTextEditor = dynamic(
  () => import('@/components/ui/rich-text-editor').then((m) => m.RichTextEditor),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-[120px] border border-black bg-transparent" aria-busy="true" />
    ),
  }
);

interface AdditionalFormProps {
  data: AdditionalInfo;
  onChange: (data: AdditionalInfo) => void;
}

function arrayToHtml(arr?: string[]): string {
  return (arr ?? []).map((item) => `<p>${item}</p>`).join('');
}

function htmlToArray(html: string): string[] {
  if (typeof document === 'undefined') return [];
  const div = document.createElement('div');
  div.innerHTML = html;
  return Array.from(div.querySelectorAll('p, li'))
    .map((el) => el.innerHTML.trim())
    .filter(Boolean);
}

export const AdditionalForm: React.FC<AdditionalFormProps> = ({ data, onChange }) => {
  const { t } = useTranslations();

  const handleChange = (field: keyof AdditionalInfo, html: string) => {
    onChange({ ...data, [field]: htmlToArray(html) });
  };

  return (
    <div className="space-y-6">
      <p className="font-mono text-xs uppercase tracking-wider text-blue-700">
        {t('builder.additionalForm.instructions')}
      </p>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="space-y-2">
          <Label
            htmlFor="technicalSkills"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.additional.technicalSkills')}
          </Label>
          <RichTextEditor
            value={arrayToHtml(data.technicalSkills)}
            onChange={(html) => handleChange('technicalSkills', html)}
            placeholder={t('builder.additionalForm.placeholders.technicalSkills')}
            minHeight="120px"
            preserveHtml
          />
        </div>
        <div className="space-y-2">
          <Label
            htmlFor="languages"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.sections.languages')}
          </Label>
          <RichTextEditor
            value={arrayToHtml(data.languages)}
            onChange={(html) => handleChange('languages', html)}
            placeholder={t('builder.additionalForm.placeholders.languages')}
            minHeight="120px"
            preserveHtml
          />
        </div>
        <div className="space-y-2">
          <Label
            htmlFor="certifications"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.sections.certifications')}
          </Label>
          <RichTextEditor
            value={arrayToHtml(data.certificationsTraining)}
            onChange={(html) => handleChange('certificationsTraining', html)}
            placeholder={t('builder.additionalForm.placeholders.certifications')}
            minHeight="120px"
            preserveHtml
          />
        </div>
        <div className="space-y-2">
          <Label
            htmlFor="awards"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.sections.awards')}
          </Label>
          <RichTextEditor
            value={arrayToHtml(data.awards)}
            onChange={(html) => handleChange('awards', html)}
            placeholder={t('builder.additionalForm.placeholders.awards')}
            minHeight="120px"
            preserveHtml
          />
        </div>
      </div>
    </div>
  );
};

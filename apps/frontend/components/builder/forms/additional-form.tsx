'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Plus, Trash2 } from 'lucide-react';
import { AdditionalInfo, SkillCategory } from '@/components/dashboard/resume-component';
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

export function arrayToHtml(arr?: string[]): string {
  return (arr ?? []).map((item) => `<p>${item}</p>`).join('');
}

export function htmlToArray(html: string): string[] {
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

  // Derive the categories view. If no categories exist yet but flat skills do,
  // seed a single category so existing resumes migrate without data loss.
  const categories: SkillCategory[] =
    data.skillCategories && data.skillCategories.length > 0
      ? data.skillCategories
      : data.technicalSkills && data.technicalSkills.length > 0
        ? [{ name: t('resume.additional.technicalSkills'), skills: data.technicalSkills }]
        : [];

  // Persist categories and keep `technicalSkills` as a flattened mirror so
  // other templates and the backend tailoring safety net keep working.
  const emitCategories = (next: SkillCategory[]) => {
    onChange({
      ...data,
      skillCategories: next,
      technicalSkills: next.flatMap((c) => c.skills),
    });
  };

  const handleAddCategory = () => {
    emitCategories([...categories, { name: '', skills: [] }]);
  };

  const handleRemoveCategory = (index: number) => {
    emitCategories(categories.filter((_, i) => i !== index));
  };

  const handleCategoryName = (index: number, name: string) => {
    emitCategories(categories.map((c, i) => (i === index ? { ...c, name } : c)));
  };

  const handleCategorySkills = (index: number, html: string) => {
    const skills = htmlToArray(html);
    emitCategories(categories.map((c, i) => (i === index ? { ...c, skills } : c)));
  };

  return (
    <div className="space-y-6">
      <p className="font-mono text-xs uppercase tracking-wider text-blue-700">
        {t('builder.additionalForm.instructions')}
      </p>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <Label className="font-mono text-xs uppercase tracking-wider text-steel-grey">
              {t('builder.additionalForm.skillsHeading')}
            </Label>
            <p className="font-mono text-[11px] text-steel-grey mt-1">
              {t('builder.additionalForm.skillsHint')}
            </p>
          </div>
          {categories.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={handleAddCategory}
              className="rounded-none border-black hover:bg-black hover:text-white transition-colors"
            >
              <Plus className="w-4 h-4 mr-2" /> {t('builder.additionalForm.addCategory')}
            </Button>
          )}
        </div>

        {categories.length === 0 ? (
          <div className="text-center py-10 bg-paper-tint border border-dashed border-black">
            <p className="font-mono text-sm text-steel-grey mb-4">
              {t('builder.additionalForm.noCategories')}
            </p>
            <Button
              variant="outline"
              size="sm"
              onClick={handleAddCategory}
              className="rounded-none border-black"
            >
              <Plus className="w-4 h-4 mr-2" /> {t('builder.additionalForm.addFirstCategory')}
            </Button>
          </div>
        ) : (
          <div className="space-y-4">
            {categories.map((category, index) => (
              <div key={index} className="p-4 border border-black bg-paper-tint relative">
                <Button
                  variant="ghost"
                  size="icon"
                  className="absolute top-2 right-2 text-destructive hover:text-destructive hover:bg-destructive/10"
                  onClick={() => handleRemoveCategory(index)}
                  aria-label={t('builder.additionalForm.removeCategory')}
                  title={t('builder.additionalForm.removeCategory')}
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
                <div className="space-y-2 mb-3 pr-8">
                  <Label className="font-mono text-xs uppercase tracking-wider text-steel-grey">
                    {t('builder.additionalForm.categoryName')}
                  </Label>
                  <Input
                    value={category.name}
                    onChange={(e) => handleCategoryName(index, e.target.value)}
                    placeholder={t('builder.additionalForm.categoryNamePlaceholder')}
                    className="rounded-none border-black bg-white"
                  />
                </div>
                <RichTextEditor
                  value={arrayToHtml(category.skills)}
                  onChange={(html) => handleCategorySkills(index, html)}
                  placeholder={t('builder.additionalForm.placeholders.technicalSkills')}
                  minHeight="100px"
                  preserveHtml
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-6">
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

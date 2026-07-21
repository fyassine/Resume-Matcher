'use client';

import React from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PersonalInfo } from '@/components/dashboard/resume-component';
import { useTranslations } from '@/lib/i18n';

interface PersonalInfoFormProps {
  data: PersonalInfo;
  onChange: (data: PersonalInfo) => void;
  isTailoredResume?: boolean;
}

export const PersonalInfoForm: React.FC<PersonalInfoFormProps> = ({
  data,
  onChange,
  isTailoredResume = false,
}) => {
  const { t } = useTranslations();

  const handleChange = (field: keyof PersonalInfo, value: string) => {
    onChange({
      ...data,
      [field]: value,
    });
  };

  return (
    <div className="space-y-4 border border-black p-6 bg-white shadow-sw-default">
      <h3 className="font-serif text-xl font-bold border-b border-black pb-2 mb-4">
        {t('builder.personalInfo')}
      </h3>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label
            htmlFor="name"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.personalInfo.name')}
          </Label>
          <Input
            id="name"
            value={data.name || ''}
            onChange={(e) => handleChange('name', e.target.value)}
            placeholder={t('builder.personalInfoForm.placeholders.name')}
            className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent"
          />
        </div>
        <div className="space-y-2">
          <Label
            htmlFor="email"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.personalInfo.email')}
          </Label>
          <Input
            id="email"
            type="email"
            value={data.email || ''}
            onChange={(e) => handleChange('email', e.target.value)}
            placeholder={t('builder.personalInfoForm.placeholders.email')}
            className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent"
          />
        </div>
        <div className="space-y-2">
          <Label
            htmlFor="phone"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.personalInfo.phone')}
          </Label>
          <Input
            id="phone"
            type="tel"
            value={data.phone || ''}
            onChange={(e) => handleChange('phone', e.target.value)}
            placeholder={t('builder.personalInfoForm.placeholders.phone')}
            className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent"
          />
        </div>
        <div className="space-y-2">
          <Label
            htmlFor="location"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.personalInfo.location')}
          </Label>
          <Input
            id="location"
            value={data.location || ''}
            onChange={(e) => handleChange('location', e.target.value)}
            placeholder={t('builder.personalInfoForm.placeholders.location')}
            className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent"
          />
        </div>
        <div className="space-y-2">
          <Label
            htmlFor="website"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.personalInfo.website')}
          </Label>
          <Input
            id="website"
            value={data.website || ''}
            onChange={(e) => handleChange('website', e.target.value)}
            placeholder={t('builder.personalInfoForm.placeholders.website')}
            className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent"
          />
        </div>
        <div className="space-y-2">
          <Label
            htmlFor="linkedin"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.personalInfo.linkedin')}
          </Label>
          <Input
            id="linkedin"
            value={data.linkedin || ''}
            onChange={(e) => handleChange('linkedin', e.target.value)}
            placeholder={t('builder.personalInfoForm.placeholders.linkedin')}
            className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent"
          />
        </div>
        <div className="space-y-2">
          <Label
            htmlFor="github"
            className="font-mono text-xs uppercase tracking-wider text-steel-grey"
          >
            {t('resume.personalInfo.github')}
          </Label>
          <Input
            id="github"
            value={data.github || ''}
            onChange={(e) => handleChange('github', e.target.value)}
            placeholder={t('builder.personalInfoForm.placeholders.github')}
            className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent"
          />
        </div>
      </div>

      {/* Application Details — only shown on tailored resumes */}
      {isTailoredResume && (
        <div className="mt-6 pt-4 border-t border-black">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-steel-grey mb-1">
            Application Details
          </p>
          <p className="font-mono text-xs text-steel-grey mb-4">
            Used in your resume summary sentence and export filename.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label
                htmlFor="targetJobTitle"
                className="font-mono text-xs uppercase tracking-wider text-steel-grey"
              >
                Target Job Title
              </Label>
              <Input
                id="targetJobTitle"
                value={data.targetJobTitle || ''}
                onChange={(e) => handleChange('targetJobTitle', e.target.value)}
                placeholder="e.g. Software Engineer"
                className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent"
              />
            </div>
            <div className="space-y-2">
              <Label
                htmlFor="targetCompany"
                className="font-mono text-xs uppercase tracking-wider text-steel-grey"
              >
                Target Company
              </Label>
              <Input
                id="targetCompany"
                value={data.targetCompany || ''}
                onChange={(e) => handleChange('targetCompany', e.target.value)}
                placeholder="e.g. Acme Corp"
                className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent"
              />
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label
                htmlFor="motivation"
                className="font-mono text-xs uppercase tracking-wider text-steel-grey"
              >
                Why I&apos;m Applying
              </Label>
              <Textarea
                id="motivation"
                value={data.motivation || ''}
                onChange={(e) => handleChange('motivation', e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.stopPropagation();
                }}
                placeholder="e.g. leverage my ML expertise to build impactful products"
                rows={2}
                className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent resize-none"
              />
              {data.targetJobTitle && data.targetCompany && data.motivation && (
                <p className="font-mono text-xs text-blue-700 mt-1">
                  Preview: &ldquo;Seeking a {data.targetJobTitle} role at {data.targetCompany} to{' '}
                  {data.motivation}.&rdquo;
                </p>
              )}
            </div>
            <div className="space-y-2 md:col-span-2">
              <Label
                htmlFor="applicationFormLink"
                className="font-mono text-xs uppercase tracking-wider text-steel-grey"
              >
                Application Form Link
              </Label>
              <Input
                id="applicationFormLink"
                type="url"
                value={data.applicationFormLink || ''}
                onChange={(e) => handleChange('applicationFormLink', e.target.value)}
                placeholder="https://example.com/careers/apply"
                className="rounded-none border-black focus-visible:ring-0 focus-visible:ring-offset-0 focus-visible:border-blue-700 bg-transparent"
              />
              <p className="font-mono text-xs text-steel-grey">
                Direct link to the company&apos;s application form (optional, not shown on the
                resume).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

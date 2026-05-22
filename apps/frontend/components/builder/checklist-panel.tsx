'use client';

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import ChevronLeft from 'lucide-react/dist/esm/icons/chevron-left';
import ChevronRight from 'lucide-react/dist/esm/icons/chevron-right';
import Check from 'lucide-react/dist/esm/icons/check';

interface Section {
  id: string;
  emoji: string;
  title: string;
  description: string;
  items: string[];
}

const SECTIONS: Section[] = [
  {
    id: 'before-start',
    emoji: '🔍',
    title: 'Before You Start',
    description:
      'Read the posting carefully before you touch the resume. Spending a few minutes here saves an hour of rewriting later — and reveals what the recruiter actually cares about.',
    items: [
      'Read the full job description at least twice',
      'Highlight repeated keywords, skills, and phrases (words used 2+ times carry more ATS weight)',
      'Identify required vs. nice-to-have qualifications',
    ],
  },
  {
    id: 'reading-tone',
    emoji: '📝',
    title: 'Reading the Tone of the Job Posting',
    description: 'The language of a posting reveals internal culture before you speak to anyone.',
    items: [
      'Read the job posting twice — first for content, second for tone',
      'Note whether the language feels human or robotic/corporate',
      'Flag any red-flag phrases (e.g. "fast-paced," "wear many hats," "must thrive under pressure" without context)',
      'Check if growth, mentorship, or team culture are mentioned at all',
      'Assess clarity: are responsibilities and expectations well-defined?',
    ],
  },
  {
    id: 'linkedin-social',
    emoji: '🔗',
    title: 'Checking LinkedIn & Social Media',
    description:
      'Candidates are increasingly "screening" companies the way companies screen them. Authentic company presence (or the lack of it) tells a story.',
    items: [
      "Visit the company's LinkedIn page and scroll through recent posts",
      'Check if leadership (CEO, managers, team leads) posts authentically about the team and culture',
      'Search for current or past employees posting about their experience there',
      'Cross-check: does what they post publicly match the tone of the job listing?',
      'Check Glassdoor or Kununu (common in Germany/Europe) for employee reviews',
      'Look at their Instagram, Twitter/X, or any other active social channels for culture content',
    ],
  },
  {
    id: 'finding-recruiter',
    emoji: '🎯',
    title: 'Finding the Recruiter Who Posted the Job',
    description:
      'When a recruiter posts a job directly on their personal LinkedIn profile, you gain a direct line of communication and context.',
    items: [
      'Search LinkedIn for the job title + company name to find if a recruiter posted it personally',
      "Visit the recruiter's profile — read their recent posts and activity",
      'Check the comments section of their job post for hidden context clues',
      "Send a short, personalized connection message or DM (mention the specific role, one genuine reason you're interested, and keep it under 3 sentences)",
      'Note their name for follow-up after applying',
    ],
  },
  {
    id: 'header-contact',
    emoji: '🏷️',
    title: 'Header & Contact Info',
    description:
      'The very top of your resume is the first thing both an ATS and a human will read. Make sure it instantly signals you are applying for this exact role.',
    items: [
      "Update the job title in your resume header to match the posting's exact title",
      'Confirm your email, phone, LinkedIn, and GitHub/portfolio are current',
    ],
  },
  {
    id: 'keywords-ats',
    emoji: '🎯',
    title: 'Keywords & ATS Optimization',
    description:
      'Most resumes are filtered by software before a human sees them. Mirror the language of the posting precisely — synonyms get downranked.',
    items: [
      'Replace synonyms with the posting\'s exact wording (e.g., "teamwork" not "collaboration" if the posting says teamwork)',
      'Include both spelled-out and abbreviated forms for tools and certifications (e.g., "Magnetic Resonance Imaging (MRI)")',
      'Double-check for misspellings',
    ],
  },
  {
    id: 'work-experience',
    emoji: '💼',
    title: 'Work Experience',
    description:
      'This is where you prove you can do the job. Lead with the bullets most relevant to this role, quantify outcomes, and match the verb tense and tone of the posting.',
    items: [
      'Reorder or emphasize bullet points that best match this specific role',
      'Quantify achievements where possible (e.g., "improved model accuracy by 12%")',
      'Use action verbs that match the tone of the job description',
      'Remove or de-emphasize experience irrelevant to this role',
    ],
  },
  {
    id: 'skills',
    emoji: '🛠️',
    title: 'Skills Section',
    description:
      'Keep the signal clean. Every skill listed should be one you can defend in an interview — and ideally one mentioned in the posting.',
    items: [
      'Add tools/technologies explicitly mentioned in the posting',
      'Remove skills that are completely irrelevant to the role (keeps the signal clean)',
      'Make sure every listed skill can be backed up in an interview',
    ],
  },
  {
    id: 'final-review',
    emoji: '✅',
    title: 'Final Review',
    description:
      'Last pass before you submit. Read it aloud, run it through an ATS checker, save with a clean filename — small details that separate good applications from great ones.',
    items: [
      'Read the resume out loud. Does it sound natural, not keyword-stuffed?',
      'Run it through a free ATS checker (e.g., Jobscan, Resume Worded)',
      'Proofread one final time for grammar and punctuation',
      'Save with a clean filename: FirstName_LastName_JobTitle_Company.pdf',
      'Check your spam folder after submitting (some ATS send automated confirmations there)',
    ],
  },
];

interface ChecklistPanelProps {
  onAllComplete?: (allDone: boolean) => void;
}

export const ChecklistPanel: React.FC<ChecklistPanelProps> = ({ onAllComplete }) => {
  const [currentStep, setCurrentStep] = useState(0);
  const [completed, setCompleted] = useState<Set<string>>(new Set());

  const total = SECTIONS.length;
  const section = SECTIONS[currentStep];
  const isFirst = currentStep === 0;
  const isLast = currentStep === total - 1;
  const isCompleted = completed.has(section.id);
  const completedCount = completed.size;

  const toggleComplete = () => {
    setCompleted((prev) => {
      const next = new Set(prev);
      if (next.has(section.id)) next.delete(section.id);
      else next.add(section.id);
      onAllComplete?.(next.size === SECTIONS.length);
      return next;
    });
  };

  const goPrev = () => setCurrentStep((s) => Math.max(0, s - 1));
  const goNext = () => setCurrentStep((s) => Math.min(total - 1, s + 1));

  return (
    <div className="max-w-5xl mx-auto space-y-4">
      {/* Progress */}
      <div className="border-2 border-black bg-white p-3 shadow-sw-default">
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
        <div className="md:col-span-2 border-2 border-black bg-white p-5 shadow-sw-default">
          <p className="font-mono text-xs font-bold uppercase tracking-wider text-blue-700 mb-2">
            Step {currentStep + 1} of {total}
          </p>
          <h2 className="font-serif text-2xl font-bold uppercase tracking-tight leading-tight mb-3">
            {section.emoji} {section.title}
          </h2>
          <p className="font-mono text-xs text-ink-soft leading-relaxed">{section.description}</p>
        </div>

        {/* Right: items + nav */}
        <div className="md:col-span-3 border-2 border-black bg-white shadow-sw-default flex flex-col">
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
                  isCompleted ? 'text-green-700' : 'text-black'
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
                onClick={toggleComplete}
                disabled={completed.size < total}
              >
                <Check className="w-4 h-4" />
                Finish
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

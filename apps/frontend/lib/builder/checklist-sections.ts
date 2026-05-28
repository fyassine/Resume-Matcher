export interface ChecklistSection {
  id: string;
  emoji: string;
  title: string;
  description: string;
  items: string[];
}

export const SECTIONS: ChecklistSection[] = [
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

export const SECTION_IDS = SECTIONS.map((s) => s.id);

export const PRE_TAILOR_SECTION_IDS: readonly string[] = [
  'before-start',
  'reading-tone',
  'linkedin-social',
  'finding-recruiter',
];

export const PRE_TAILOR_SECTIONS: ChecklistSection[] = SECTIONS.filter((s) =>
  PRE_TAILOR_SECTION_IDS.includes(s.id)
);

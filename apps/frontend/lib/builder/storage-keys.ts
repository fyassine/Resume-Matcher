export const LEGACY_RESUME_DRAFT_KEY = 'resume_builder_draft';

export const resumeDraftKey = (resumeId: string) => `resume_builder_draft_${resumeId}`;
export const coverLetterDraftKey = (resumeId: string) => `resume_builder_cover_letter_${resumeId}`;
export const outreachDraftKey = (resumeId: string) => `resume_builder_outreach_${resumeId}`;
export const checklistKey = (resumeId: string) => `checklist_completed_${resumeId}`;
export const tailorChecklistKey = (masterResumeId: string) => `tailor_checklist_${masterResumeId}`;
export const remarksKey = (resumeId: string) => `resume_builder_remarks_${resumeId}`;
/** Stores the ordered history of tailor diffs for a resume (array, newest first). */
export const tailorDiffKey = (resumeId: string) => `resume_builder_tailor_diff_${resumeId}`;

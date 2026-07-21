import React from 'react';
import { ResumeModernSidebar } from './resume-modern-sidebar';

/**
 * Modern Sidebar (ATS) Resume Template
 *
 * Visually a Modern Sidebar (same two-column layout + photo), but ATS-optimized:
 * the identity sidebar is emitted first in source order so the tagged PDF's
 * logical reading order leads with name/title/contact, skills render as
 * comma-separated text instead of pills, and section dividers are flattened.
 *
 * Implemented by reusing <ResumeModernSidebar> with `atsMode` enabled, so the
 * two templates never drift apart.
 */
export const ResumeModernSidebarAts: React.FC<
  Omit<React.ComponentProps<typeof ResumeModernSidebar>, 'atsMode'>
> = (props) => <ResumeModernSidebar {...props} atsMode />;

export default ResumeModernSidebarAts;

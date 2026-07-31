import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { DiffPreviewModal } from '@/components/tailor/diff-preview-modal';
import type {
  ResumeDiffSummary,
  ResumeFieldDiff,
} from '@/components/common/resume_previewer_context';

// next/dynamic is stubbed so the rich-text editor resolves synchronously and
// without Tiptap: these specs cover the modal's selection logic, not the editor.
vi.mock('next/dynamic', () => ({
  default: () => {
    const StubEditor = ({
      value,
      onChange,
      placeholder,
    }: {
      value: string;
      onChange: (html: string) => void;
      placeholder?: string;
    }) => (
      <textarea aria-label={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
    );
    return StubEditor;
  },
}));

vi.mock('@/lib/i18n', () => ({
  useTranslations: () => ({
    t: (key: string) => key,
  }),
}));

const diffSummary: ResumeDiffSummary = {
  total_changes: 2,
  skills_added: 1,
  skills_removed: 0,
  descriptions_modified: 1,
  certifications_added: 0,
  high_risk_changes: 1,
};

const detailedChanges: ResumeFieldDiff[] = [
  {
    field_path: 'summary',
    field_type: 'summary',
    change_type: 'modified',
    original_value: 'old summary',
    new_value: 'new summary',
    confidence: 'medium',
  },
  {
    field_path: 'additional.technicalSkills',
    field_type: 'skill',
    change_type: 'added',
    new_value: 'Go',
    confidence: 'high',
  },
];

describe('DiffPreviewModal', () => {
  it('renders fallback dialog when diff data is missing', () => {
    const onClose = vi.fn();
    const onConfirm = vi.fn();
    render(<DiffPreviewModal isOpen onClose={onClose} onReject={vi.fn()} onConfirm={onConfirm} />);

    expect(screen.getByText('tailor.missingDiffDialog.title')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'tailor.missingDiffDialog.confirmLabel' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it('shows warning banner and renders high-risk icon only for added high changes', () => {
    render(
      <DiffPreviewModal
        isOpen
        onClose={vi.fn()}
        onReject={vi.fn()}
        onConfirm={vi.fn()}
        diffSummary={diffSummary}
        detailedChanges={detailedChanges}
      />
    );

    expect(screen.getByText('tailor.diffModal.warningTitle', { exact: false })).toBeInTheDocument();
    // Dialog uses createPortal to document.body, so the test's `container`
    // wrapper does not contain the rendered dialog content. Query
    // document.body directly to find the icons rendered inside the portal.
    const alertIcons = document.body.querySelectorAll('.lucide-triangle-alert');
    expect(alertIcons.length).toBe(2);
  });

  it('toggles section visibility on header click', () => {
    render(
      <DiffPreviewModal
        isOpen
        onClose={vi.fn()}
        onReject={vi.fn()}
        onConfirm={vi.fn()}
        diffSummary={diffSummary}
        detailedChanges={detailedChanges}
      />
    );

    expect(screen.getByText('new summary')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /tailor\.diffModal\.summaryChanges/i }));
    expect(screen.queryByText('new summary')).not.toBeInTheDocument();
  });

  it('fires confirm and reject handlers', () => {
    const onConfirm = vi.fn();
    const onReject = vi.fn();

    render(
      <DiffPreviewModal
        isOpen
        onClose={vi.fn()}
        onReject={onReject}
        onConfirm={onConfirm}
        diffSummary={diffSummary}
        detailedChanges={detailedChanges}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'tailor.diffModal.confirmButton' }));
    fireEvent.click(screen.getByRole('button', { name: 'tailor.diffModal.rejectButton' }));

    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onReject).toHaveBeenCalledTimes(1);
  });
});

describe('DiffPreviewModal — selecting and editing changes', () => {
  const renderModal = (onConfirm = vi.fn()) => {
    render(
      <DiffPreviewModal
        isOpen
        onClose={vi.fn()}
        onReject={vi.fn()}
        onConfirm={onConfirm}
        diffSummary={diffSummary}
        detailedChanges={detailedChanges}
      />
    );
    return onConfirm;
  };

  const checkboxes = () =>
    screen.getAllByRole('checkbox', { name: 'tailor.diffModal.acceptChange' });

  /** The editor is mounted on demand, so open it before typing. */
  const openEditor = (i = 0) =>
    fireEvent.click(screen.getAllByRole('button', { name: 'tailor.diffModal.editChange' })[i]);

  it('starts with every change selected and sends no adjustments', () => {
    const onConfirm = renderModal();

    expect(checkboxes()).toHaveLength(detailedChanges.length);
    checkboxes().forEach((box) => expect(box).toBeChecked());

    fireEvent.click(screen.getByRole('button', { name: 'tailor.diffModal.confirmButton' }));
    // Nothing deviates from the preview, so the server applies it verbatim.
    expect(onConfirm).toHaveBeenCalledWith([]);
  });

  it('sends a rejection for a change the user unticks', () => {
    const onConfirm = renderModal();

    fireEvent.click(checkboxes()[0]); // the summary change
    expect(checkboxes()[0]).not.toBeChecked();

    fireEvent.click(
      screen.getByRole('button', { name: /tailor\.diffModal\.confirmSelectedButton/i })
    );

    expect(onConfirm).toHaveBeenCalledWith([
      {
        index: 0,
        field_path: 'summary',
        change_type: 'modified',
        original_value: 'old summary',
        new_value: 'new summary',
        accepted: false,
        edited_value: null,
      },
    ]);
  });

  it('sends the edited text when the user rewrites a change', () => {
    const onConfirm = renderModal();

    openEditor();
    const editor = screen.getAllByRole('textbox', { name: 'tailor.diffModal.editChange' })[0];
    expect(editor).toHaveValue('new summary');
    fireEvent.change(editor, { target: { value: 'my own summary' } });

    fireEvent.click(screen.getByRole('button', { name: 'tailor.diffModal.confirmButton' }));

    expect(onConfirm).toHaveBeenCalledWith([
      {
        index: 0,
        field_path: 'summary',
        change_type: 'modified',
        original_value: 'old summary',
        new_value: 'new summary',
        accepted: true,
        edited_value: 'my own summary',
      },
    ]);
  });

  it('treats an edit back to the original wording as no edit at all', () => {
    const onConfirm = renderModal();

    openEditor();
    const editor = screen.getAllByRole('textbox', { name: 'tailor.diffModal.editChange' })[0];
    fireEvent.change(editor, { target: { value: 'something else' } });
    fireEvent.change(editor, { target: { value: 'new summary' } });

    fireEvent.click(screen.getByRole('button', { name: 'tailor.diffModal.confirmButton' }));
    expect(onConfirm).toHaveBeenCalledWith([]);
  });

  it('reset restores the AI wording', () => {
    const onConfirm = renderModal();

    openEditor();
    const editor = screen.getAllByRole('textbox', { name: 'tailor.diffModal.editChange' })[0];
    fireEvent.change(editor, { target: { value: 'my own summary' } });
    fireEvent.click(screen.getByRole('button', { name: /tailor\.diffModal\.resetEdit/i }));

    expect(screen.getAllByRole('textbox', { name: 'tailor.diffModal.editChange' })[0]).toHaveValue(
      'new summary'
    );

    fireEvent.click(screen.getByRole('button', { name: 'tailor.diffModal.confirmButton' }));
    expect(onConfirm).toHaveBeenCalledWith([]);
  });

  it('an unticked change is no longer editable and drops any pending edit', () => {
    const onConfirm = renderModal();

    openEditor();
    const editor = screen.getAllByRole('textbox', { name: 'tailor.diffModal.editChange' })[0];
    fireEvent.change(editor, { target: { value: 'my own summary' } });
    fireEvent.click(checkboxes()[0]);

    // Excluding a change withdraws both its open editor and its Edit control.
    expect(
      screen.queryByRole('textbox', { name: 'tailor.diffModal.editChange' })
    ).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'tailor.diffModal.editChange' })).toHaveLength(1);

    fireEvent.click(
      screen.getByRole('button', { name: /tailor\.diffModal\.confirmSelectedButton/i })
    );
    expect(onConfirm).toHaveBeenCalledWith([
      expect.objectContaining({ index: 0, accepted: false, edited_value: null }),
    ]);
  });

  it('deselect all rejects every change; select all restores them', () => {
    const onConfirm = renderModal();

    fireEvent.click(screen.getByRole('button', { name: 'tailor.diffModal.deselectAll' }));
    checkboxes().forEach((box) => expect(box).not.toBeChecked());

    fireEvent.click(screen.getByRole('button', { name: 'tailor.diffModal.selectAll' }));
    checkboxes().forEach((box) => expect(box).toBeChecked());

    fireEvent.click(screen.getByRole('button', { name: 'tailor.diffModal.confirmButton' }));
    expect(onConfirm).toHaveBeenCalledWith([]);
  });

  it('the missing-diff fallback confirms with no adjustments', () => {
    const onConfirm = vi.fn();
    render(<DiffPreviewModal isOpen onClose={vi.fn()} onReject={vi.fn()} onConfirm={onConfirm} />);

    fireEvent.click(screen.getByRole('button', { name: 'tailor.missingDiffDialog.confirmLabel' }));
    expect(onConfirm).toHaveBeenCalledWith([]);
  });

  it('does not offer editing for whole-entry changes', () => {
    render(
      <DiffPreviewModal
        isOpen
        onClose={vi.fn()}
        onReject={vi.fn()}
        onConfirm={vi.fn()}
        diffSummary={diffSummary}
        detailedChanges={[
          {
            field_path: 'workExperience[2]',
            field_type: 'experience',
            change_type: 'added',
            new_value: 'Consultant at Freelance',
            confidence: 'medium',
          },
        ]}
      />
    );

    // Selectable...
    expect(checkboxes()).toHaveLength(1);
    // ...but there is nothing coherent to type into for a whole entry.
    expect(
      screen.queryByRole('textbox', { name: 'tailor.diffModal.editChange' })
    ).not.toBeInTheDocument();
  });
});

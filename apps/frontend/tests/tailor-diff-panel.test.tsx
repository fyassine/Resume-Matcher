import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TailorDiffPanel, type TailorDiffEntry } from '@/components/builder/tailor-diff-panel';

const entry: TailorDiffEntry = {
  diff_summary: {
    total_changes: 2,
    skills_added: 1,
    skills_removed: 0,
    descriptions_modified: 1,
    certifications_added: 0,
    high_risk_changes: 0,
  },
  detailed_changes: [
    {
      field_path: 'summary',
      field_type: 'summary',
      change_type: 'modified',
      original_value: 'old summary',
      new_value: 'tailored summary',
      confidence: 'medium',
      accepted: true,
      edited_value: null,
    },
    {
      field_path: 'additional.technicalSkills',
      field_type: 'skill',
      change_type: 'added',
      new_value: 'Kubernetes',
      confidence: 'medium',
      accepted: true,
      edited_value: null,
    },
  ],
  tailored_at: '2026-07-30T10:00:00Z',
};

const checkboxes = () => screen.getAllByRole('checkbox', { name: 'Keep this change applied' });
const applyButton = () => screen.getByRole('button', { name: /Apply to resume/i });

describe('TailorDiffPanel — read-only mode', () => {
  it('shows the empty state with no sessions', () => {
    render(<TailorDiffPanel entries={[]} />);
    expect(screen.getByText(/No tailor history yet/i)).toBeInTheDocument();
  });

  it('renders no controls when onApply is absent (legacy localStorage history)', () => {
    render(<TailorDiffPanel entries={[entry]} />);

    expect(screen.getByText('tailored summary')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Apply to resume/i })).not.toBeInTheDocument();
  });
});

describe('TailorDiffPanel — adjusting an applied session', () => {
  const renderPanel = (onApply = vi.fn().mockResolvedValue(undefined), e = entry) => {
    render(<TailorDiffPanel entries={[e]} onApply={onApply} />);
    return onApply;
  };

  it('seeds each checkbox from the stored decision, not from "all ticked"', () => {
    const reverted: TailorDiffEntry = {
      ...entry,
      detailed_changes: [
        { ...entry.detailed_changes[0], accepted: false },
        entry.detailed_changes[1],
      ],
    };
    renderPanel(vi.fn(), reverted);

    const boxes = checkboxes();
    expect(boxes[0]).not.toBeChecked();
    expect(boxes[1]).toBeChecked();
    expect(screen.getByText(/1 reverted/i)).toBeInTheDocument();
  });

  it('apply is disabled until something actually changes', () => {
    renderPanel();
    expect(applyButton()).toBeDisabled();
    expect(screen.getByText(/No pending changes/i)).toBeInTheDocument();

    fireEvent.click(checkboxes()[0]);
    expect(applyButton()).toBeEnabled();
    expect(screen.getByText(/1 pending change/i)).toBeInTheDocument();
  });

  it('toggling a change back to its stored state clears the pending count', () => {
    renderPanel();
    fireEvent.click(checkboxes()[0]);
    expect(screen.getByText(/1 pending change/i)).toBeInTheDocument();

    fireEvent.click(checkboxes()[0]);
    expect(screen.getByText(/No pending changes/i)).toBeInTheDocument();
    expect(applyButton()).toBeDisabled();
  });

  it('sends a rejection for an unticked change', async () => {
    const onApply = renderPanel();

    fireEvent.click(checkboxes()[0]);
    fireEvent.click(applyButton());

    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply).toHaveBeenCalledWith(0, [
      {
        index: 0,
        field_path: 'summary',
        change_type: 'modified',
        original_value: 'old summary',
        new_value: 'tailored summary',
        accepted: false,
        edited_value: null,
      },
    ]);
  });

  it('sends the rewritten text for an edited change', async () => {
    const onApply = renderPanel();

    const editor = screen.getAllByRole('textbox', { name: 'Edit this change' })[0];
    expect(editor).toHaveValue('tailored summary');
    fireEvent.change(editor, { target: { value: 'my own wording' } });
    fireEvent.click(applyButton());

    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    expect(onApply).toHaveBeenCalledWith(0, [
      expect.objectContaining({ index: 0, accepted: true, edited_value: 'my own wording' }),
    ]);
  });

  it('typing the AI wording back in counts as no change', () => {
    renderPanel();
    const editor = screen.getAllByRole('textbox', { name: 'Edit this change' })[0];

    fireEvent.change(editor, { target: { value: 'something else' } });
    expect(screen.getByText(/1 pending change/i)).toBeInTheDocument();

    fireEvent.change(editor, { target: { value: 'tailored summary' } });
    expect(screen.getByText(/No pending changes/i)).toBeInTheDocument();
  });

  it('shows a stored edit in the editor and offers to reset it', () => {
    const edited: TailorDiffEntry = {
      ...entry,
      detailed_changes: [
        { ...entry.detailed_changes[0], edited_value: 'previously reworded' },
        entry.detailed_changes[1],
      ],
    };
    renderPanel(vi.fn(), edited);

    expect(screen.getAllByRole('textbox', { name: 'Edit this change' })[0]).toHaveValue(
      'previously reworded'
    );
    // Resetting to the AI version is itself a pending change from the stored state.
    fireEvent.click(screen.getByRole('button', { name: /Reset to AI version/i }));
    expect(screen.getAllByRole('textbox', { name: 'Edit this change' })[0]).toHaveValue(
      'tailored summary'
    );
    expect(screen.getByText(/1 pending change/i)).toBeInTheDocument();
  });

  it('discard drops pending edits without calling the server', () => {
    const onApply = renderPanel();

    fireEvent.click(checkboxes()[0]);
    fireEvent.click(screen.getByRole('button', { name: /Discard/i }));

    expect(checkboxes()[0]).toBeChecked();
    expect(screen.getByText(/No pending changes/i)).toBeInTheDocument();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('surfaces a failure and keeps the pending selection so it can be retried', async () => {
    const onApply = vi.fn().mockRejectedValue(new Error('Server said no'));
    render(<TailorDiffPanel entries={[entry]} onApply={onApply} />);

    fireEvent.click(checkboxes()[0]);
    fireEvent.click(applyButton());

    await waitFor(() => expect(screen.getByText('Server said no')).toBeInTheDocument());
    // Not silently discarded — the user can fix and retry.
    expect(screen.getByText(/1 pending change/i)).toBeInTheDocument();
  });

  it('renders server warnings about changes it declined to touch', () => {
    render(
      <TailorDiffPanel
        entries={[entry]}
        onApply={vi.fn()}
        warnings={['summary was edited since tailoring; left it as it is.']}
      />
    );
    expect(screen.getByText(/summary was edited since tailoring/i)).toBeInTheDocument();
  });
});

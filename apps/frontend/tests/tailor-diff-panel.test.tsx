import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TailorDiffPanel, type TailorDiffEntry } from '@/components/builder/tailor-diff-panel';

// next/dynamic is stubbed so the rich-text editor resolves synchronously and
// without Tiptap: these specs cover the panel's selection logic, not the editor.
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
const editors = () => screen.getAllByRole('textbox', { name: 'Edit this change' });

/** The editor is mounted on demand, so open it before typing. */
function openEditor(i = 0) {
  fireEvent.click(screen.getAllByRole('button', { name: 'Edit this change' })[i]);
}

/** Push past the auto-apply debounce and let the resulting promise settle. */
async function settle(ms = 1000) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
  });
}

describe('TailorDiffPanel — read-only mode', () => {
  it('shows the empty state with no sessions', () => {
    render(<TailorDiffPanel entries={[]} />);
    expect(screen.getByText(/No tailor history yet/i)).toBeInTheDocument();
  });

  it('renders no controls when onApply is absent (legacy localStorage history)', () => {
    render(<TailorDiffPanel entries={[entry]} />);

    expect(screen.getByText('tailored summary')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText(/All changes saved/i)).not.toBeInTheDocument();
  });
});

describe('TailorDiffPanel — auto-applying an adjusted session', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const renderPanel = (onApply = vi.fn().mockResolvedValue(undefined), e = entry) => {
    render(<TailorDiffPanel entries={[e]} onApply={onApply} />);
    return onApply;
  };

  it('offers no apply button — a decision is the action', () => {
    renderPanel();
    expect(screen.queryByRole('button', { name: /Apply to resume/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Discard/i })).not.toBeInTheDocument();
    expect(screen.getByText(/All changes saved/i)).toBeInTheDocument();
  });

  it('does nothing on its own while untouched', async () => {
    const onApply = renderPanel();
    await settle();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('applies an unticked change automatically', async () => {
    const onApply = renderPanel();

    fireEvent.click(checkboxes()[0]);
    expect(onApply).not.toHaveBeenCalled(); // debounced, not instant

    await settle();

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

  it('applies a rewritten change automatically', async () => {
    const onApply = renderPanel();

    openEditor();
    fireEvent.change(editors()[0], { target: { value: 'my own wording' } });
    await settle();

    expect(onApply).toHaveBeenCalledWith(0, [
      expect.objectContaining({ index: 0, accepted: true, edited_value: 'my own wording' }),
    ]);
  });

  it('batches a burst of typing into a single request', async () => {
    const onApply = renderPanel();

    openEditor();
    fireEvent.change(editors()[0], { target: { value: 'draft one' } });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    fireEvent.change(editors()[0], { target: { value: 'draft two' } });
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    fireEvent.change(editors()[0], { target: { value: 'final wording' } });
    await settle();

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith(0, [
      expect.objectContaining({ edited_value: 'final wording' }),
    ]);
  });

  it('sends one request covering several changes at once', async () => {
    const onApply = renderPanel();

    fireEvent.click(checkboxes()[0]);
    fireEvent.click(checkboxes()[1]);
    await settle();

    expect(onApply).toHaveBeenCalledTimes(1);
    const [, adjustments] = onApply.mock.calls[0];
    expect(adjustments).toHaveLength(2);
    expect(adjustments.every((a: { accepted: boolean }) => a.accepted === false)).toBe(true);
  });

  it('sends nothing when a change is toggled back to its stored state', async () => {
    const onApply = renderPanel();

    fireEvent.click(checkboxes()[0]);
    fireEvent.click(checkboxes()[0]);
    await settle();

    expect(onApply).not.toHaveBeenCalled();
    expect(screen.getByText(/All changes saved/i)).toBeInTheDocument();
  });

  it('treats typing the AI wording back in as no change', async () => {
    const onApply = renderPanel();

    openEditor();
    fireEvent.change(editors()[0], { target: { value: 'something else' } });
    fireEvent.change(editors()[0], { target: { value: 'tailored summary' } });
    await settle();

    expect(onApply).not.toHaveBeenCalled();
  });

  it('reports saving, then settles back to saved', async () => {
    let resolve: () => void = () => {};
    const onApply = vi.fn().mockReturnValue(
      new Promise<void>((r) => {
        resolve = r;
      })
    );
    render(<TailorDiffPanel entries={[entry]} onApply={onApply} />);

    fireEvent.click(checkboxes()[0]);
    expect(screen.getByText(/Saving/i)).toBeInTheDocument();

    await settle();
    await act(async () => {
      resolve();
    });
    await waitFor(() => expect(screen.getByText(/All changes saved/i)).toBeInTheDocument());
  });

  it('resetting a stored edit is itself applied automatically', async () => {
    const edited: TailorDiffEntry = {
      ...entry,
      detailed_changes: [
        { ...entry.detailed_changes[0], edited_value: 'previously reworded' },
        entry.detailed_changes[1],
      ],
    };
    const onApply = renderPanel(vi.fn().mockResolvedValue(undefined), edited);

    openEditor();
    expect(editors()[0]).toHaveValue('previously reworded');
    fireEvent.click(screen.getByRole('button', { name: /Reset to AI version/i }));
    await settle();

    expect(onApply).toHaveBeenCalledWith(0, [
      expect.objectContaining({ index: 0, accepted: true, edited_value: null }),
    ]);
  });

  it('surfaces a failure and stops retrying it', async () => {
    const onApply = vi.fn().mockRejectedValue(new Error('Server said no'));
    render(<TailorDiffPanel entries={[entry]} onApply={onApply} />);

    fireEvent.click(checkboxes()[0]);
    await settle();
    await waitFor(() => expect(screen.getByText('Server said no')).toBeInTheDocument());
    expect(onApply).toHaveBeenCalledTimes(1);

    // The same failed selection must not spin in a retry loop.
    await settle(5000);
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('re-arms after a failure once the user changes something else', async () => {
    const onApply = vi
      .fn()
      .mockRejectedValueOnce(new Error('Server said no'))
      .mockResolvedValue(undefined);
    render(<TailorDiffPanel entries={[entry]} onApply={onApply} />);

    fireEvent.click(checkboxes()[0]);
    await settle();
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));

    fireEvent.click(checkboxes()[1]);
    await settle();
    expect(onApply).toHaveBeenCalledTimes(2);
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

  it('seeds each checkbox from the stored decision, not from "all ticked"', () => {
    const reverted: TailorDiffEntry = {
      ...entry,
      detailed_changes: [
        { ...entry.detailed_changes[0], accepted: false },
        entry.detailed_changes[1],
      ],
    };
    renderPanel(vi.fn(), reverted);

    expect(checkboxes()[0]).not.toBeChecked();
    expect(checkboxes()[1]).toBeChecked();
    expect(screen.getByText(/1 reverted/i)).toBeInTheDocument();
  });
});

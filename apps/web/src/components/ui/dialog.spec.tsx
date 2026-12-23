import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Dialog } from './dialog';

function Page() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Read the notice
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} label="What happens to your CV">
        <p>It is not stored.</p>
        <button type="button">First</button>
        <button type="button" onClick={() => setOpen(false)}>
          Got it
        </button>
      </Dialog>
      <button type="button">Behind the dialog</button>
    </>
  );
}

async function open() {
  // A modal dialog turns pointer events off behind it, and one test clicks there on purpose.
  const user = userEvent.setup({ pointerEventsCheck: 0 });
  render(<Page />);
  const opener = screen.getByRole('button', { name: 'Read the notice' });
  await user.click(opener);
  return { user, opener, dialog: screen.getByRole('dialog', { name: 'What happens to your CV' }) };
}

describe('Dialog', () => {
  it('keeps the focus inside, however far Tab goes', async () => {
    const { user, dialog } = await open();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First' }));
    for (let i = 0; i < 3; i++) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });

  it('closes on Escape and gives the focus back to what opened it', async () => {
    const { user, opener } = await open();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  it('gives the focus back when a button inside closes it', async () => {
    const { user, opener } = await open();
    await user.click(screen.getByRole('button', { name: 'Got it' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(opener);
  });

  // The notice has to be answered by its button or by Escape, not dismissed by a stray click.
  it('stays open on a click outside it', async () => {
    const { user } = await open();
    await user.click(document.body);
    expect(screen.queryByRole('dialog')).not.toBeNull();
  });
});

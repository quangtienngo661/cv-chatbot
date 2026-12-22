'use client';

import { useEffect, useRef, type ReactNode } from 'react';

/** The browser's own modal dialog: it traps focus, closes on Escape and returns focus afterwards. */
export function Dialog(props: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (props.open && !dialog.open) dialog.showModal();
    if (!props.open && dialog.open) dialog.close();
  }, [props.open]);
  return (
    <dialog ref={ref} className="dialog" aria-label={props.label} onClose={props.onClose}>
      {props.children}
    </dialog>
  );
}

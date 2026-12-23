'use client';

import { cn } from 'cn';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useRef, type ReactNode } from 'react';

/** shadcn/ui's Dialog: Radix keeps the focus inside and closes it on Escape. */
export function Dialog(props: {
  open: boolean;
  onClose: () => void;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  // There is no trigger element for Radix to return to, so whatever had the focus is remembered.
  const opener = useRef<HTMLElement | null>(null);
  return (
    <DialogPrimitive.Root open={props.open} onOpenChange={(open) => !open && props.onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[oklch(0.25_0.03_165/0.4)]" />
        <DialogPrimitive.Content
          className={cn(
            'dialog fixed inset-0 z-50 m-auto h-fit w-fit overflow-auto rounded-2xl bg-surface p-6',
            'max-h-[calc(100%-38px)] max-w-[min(520px,calc(100vw-32px))]',
            'shadow-[0_12px_48px_oklch(0.25_0.03_165/0.28)]',
            props.className,
          )}
          aria-describedby={undefined}
          onOpenAutoFocus={() => (opener.current = document.activeElement as HTMLElement | null)}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            opener.current?.focus();
          }}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogPrimitive.Title className="sr-only">{props.label}</DialogPrimitive.Title>
          {props.children}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

'use client';

import type { ProviderId } from '@cvf/shared';
import { Button } from '../../components/ui/button';
import { Dialog } from '../../components/ui/dialog';
import { PrivacyNotice } from './privacy-notice';

export function PrivacyDialog(props: {
  open: boolean;
  providers: ProviderId[];
  /** 'Got it', or 'Continue' when the list has changed and has to be accepted. */
  action: string;
  onAction: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog open={props.open} onClose={props.onClose} label="What happens to your CV">
      {/* A closed dialog is hidden, not absent: its content would still be on the page twice. */}
      {props.open && (
        <>
          <PrivacyNotice providers={props.providers} />
          <Button onClick={props.onAction}>{props.action}</Button>
        </>
      )}
    </Dialog>
  );
}

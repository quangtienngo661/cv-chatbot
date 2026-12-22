import type { ProviderId } from '@cvf/shared';
import { Button } from '../../components/ui/button';
import { PrivacyNotice } from '../privacy/privacy-notice';

export function ClosedScreen(props: { providers: ProviderId[]; onAgain: () => void }) {
  return (
    <main className="page" tabIndex={0}>
      <div className="closed">
        <h2 className="title">Your CV has been deleted</h2>
        <p>The CV, the review and the conversation are gone from this tab.</p>
        <Button onClick={props.onAgain}>Review another CV</Button>
        <PrivacyNotice providers={props.providers} />
      </div>
    </main>
  );
}

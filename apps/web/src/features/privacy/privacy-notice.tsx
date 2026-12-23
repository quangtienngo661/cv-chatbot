import { PROVIDER_INFO, type ProviderId } from '@cvf/shared';

/** Shown before the upload, after Close chat and under the composer. The list is what the person consents to. */
export function PrivacyNotice({ providers }: { providers: ProviderId[] }) {
  return (
    <div className="notice">
      <h3>What happens to your CV</h3>
      <p>
        Your CV stays only in this browser tab. Our server does not store it. Closing the tab, Start over or Close chat
        deletes it.
      </p>
      {providers.length > 0 && (
        <>
          <p>To review it, the text is sent to:</p>
          <ul>
            {providers.map((id) => (
              <li key={id}>
                {PROVIDER_INFO[id].name} ({PROVIDER_INFO[id].notice})
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

'use client';

import { useState } from 'react';
import { PrivacyDialog } from '../privacy/privacy-dialog';
import { UploadScreen } from '../upload/upload-screen';
import { AppHeader } from './app-header';
import { ClosedScreen } from './closed-screen';
import { usePublicConfig } from './use-public-config';
import { useSession } from './use-session';

export function ChatApp() {
  const { config, failed, reload } = usePublicConfig();
  const session = useSession({ maxHistoryPairs: config?.limits.maxHistoryPairs ?? 4 });
  const { state } = session;
  const [noticeOpen, setNoticeOpen] = useState(false);
  const providers = config?.providers ?? [];

  return (
    <div className="app">
      <AppHeader talking={state.phase === 'talk'} onStartOver={session.startOver} onClose={session.close} />
      {(state.phase === 'upload' || state.phase === 'parsing') && (
        <UploadScreen
          config={config}
          configFailed={failed}
          onRetryConfig={() => void reload()}
          upload={state.phase === 'parsing' ? { ...state.file, percent: state.percent } : null}
          error={state.phase === 'upload' ? state.error?.message : undefined}
          onUpload={(file) => session.upload(file, providers)}
        />
      )}
      {state.phase === 'talk' && (
        <main className="page">
          <p>{state.review?.verdict}</p>
          <button type="button" className="link" onClick={() => setNoticeOpen(true)}>
            What happens to your CV
          </button>
        </main>
      )}
      {state.phase === 'closed' && <ClosedScreen providers={providers} onAgain={session.startOver} />}
      <PrivacyDialog
        open={noticeOpen}
        providers={providers}
        action="Got it"
        onAction={() => setNoticeOpen(false)}
        onClose={() => setNoticeOpen(false)}
      />
    </div>
  );
}

'use client';

import { useState } from 'react';
import { Conversation } from '../chat/conversation';
import type { Recovery } from '../chat/error-actions';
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
  // 'changed': the list of services is new, and has to be accepted before retrying.
  const [notice, setNotice] = useState<'closed' | 'open' | 'changed'>('closed');
  const providers = config?.providers ?? [];
  const closeNotice = () => setNotice('closed');

  const [noticeFailed, setNoticeFailed] = useState(false);
  const readNotice = () => {
    setNoticeFailed(false);
    void reload().then((loaded) => {
      if (loaded && loaded.providers.length > 0) setNotice('changed');
      else setNoticeFailed(true);
    });
  };
  const recovery = (onRetry: () => void): Recovery => ({
    noticeFailed,
    onRetry,
    onStartOver: session.startOver,
    onReadNotice: readNotice,
  });

  const acceptNotice = () => {
    closeNotice();
    if (notice !== 'changed' || state.phase !== 'talk') return;
    session.updateConsent(providers);
    if (state.review) session.retryTurn();
    else session.retryReview();
  };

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
        <Conversation
          state={state}
          onAsk={session.ask}
          onStop={session.stop}
          onCancel={session.cancel}
          recoverReview={recovery(session.retryReview)}
          recoverTurn={recovery(session.retryTurn)}
          onOpenNotice={() => setNotice('open')}
        />
      )}
      {state.phase === 'closed' && <ClosedScreen providers={providers} onAgain={session.startOver} />}
      <PrivacyDialog
        open={notice !== 'closed'}
        providers={providers}
        action={notice === 'changed' ? 'Continue' : 'Got it'}
        onAction={acceptNotice}
        onClose={closeNotice}
      />
    </div>
  );
}

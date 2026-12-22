'use client';

import type { PublicConfig } from '@cvf/shared';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icons';
import { detail } from '../../lib/api/errors';
import { PrivacyNotice } from '../privacy/privacy-notice';
import { checkFile } from './check-file';
import { DropZone } from './drop-zone';

export function UploadScreen(props: {
  config: PublicConfig | null;
  configFailed: boolean;
  onRetryConfig: () => void;
  upload: { name: string; size: number; percent: number } | null;
  error?: string;
  onUpload: (file: File) => void;
}) {
  const { config, configFailed } = props;
  const [refused, setRefused] = useState<string | null>(null);
  // Without the list of services there is nothing the person could consent to.
  const ready = config !== null && !configFailed;
  const message = configFailed ? detail('ALL_PROVIDERS_FAILED').message : (refused ?? props.error);

  const choose = (files: ArrayLike<File>) => {
    const checked = checkFile(files);
    setRefused(checked.ok ? null : checked.message);
    if (checked.ok) props.onUpload(checked.file);
  };

  return (
    <main className="page" tabIndex={0}>
      <div className="start">
        <div className="intro">
          <h2 className="title">Get feedback on your CV</h2>
          <p className="lead">
            You get a verdict, three strengths, three fixes and rewritten bullet points. Then you can ask questions.
          </p>
        </div>
        <div className="dropwrap">
          <DropZone
            upload={props.upload}
            disabled={!ready}
            pages={Math.max(1, Math.round((config?.limits.maxCvTokens ?? 3000) / 1000))}
            onFiles={choose}
          />
          {message && !props.upload && (
            <div className="alert" role="alert">
              <Icon name="warn" />
              <span>{message}</span>
              {configFailed && (
                <Button variant="line" onClick={props.onRetryConfig}>
                  Retry
                </Button>
              )}
            </div>
          )}
        </div>
        <PrivacyNotice providers={config?.providers ?? []} />
      </div>
    </main>
  );
}

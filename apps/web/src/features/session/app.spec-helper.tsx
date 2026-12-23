import type { ParseResponse, PublicConfig, ReviewResponse } from '@cvf/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';
import { getPublicConfig, requestReview, uploadCv } from '../../lib/api/client';
import { STUB_REVIEW } from './review.spec-helper';
import { ChatApp } from './chat-app';

export const config: PublicConfig = {
  providers: ['groq', 'cloudflare'],
  limits: { maxCvTokens: 3000, maxHistoryPairs: 4 },
};
export const parsed: ParseResponse = { text: 'CV TEXT', pages: 2, estimatedTokens: 3 };
export const reviewed: ReviewResponse = {
  review: STUB_REVIEW,
  provider: 'groq',
  model: 'm',
  requestId: '6f1f5c0e-0d7a-4b7e-9a53-3f3f2f6a9d10',
};
export const pdf = (name = 'cv.pdf') => new File([new Uint8Array(2048)], name, { type: 'application/pdf' });

/** The whole app over a mocked API client. The spec file must mock '../../lib/api/client'. */
export async function openApp(o: { config?: PublicConfig } = {}) {
  vi.mocked(getPublicConfig).mockResolvedValue(o.config ?? config);
  const user = userEvent.setup();
  render(<ChatApp />);
  await screen.findByText('Groq (not retained)');
  return user;
}

/** Uploads a CV and waits for its review. */
export async function openReview(o: { config?: PublicConfig } = {}) {
  vi.mocked(uploadCv).mockResolvedValue(parsed);
  vi.mocked(requestReview).mockResolvedValue(reviewed);
  const user = await openApp(o);
  await user.upload(screen.getByTestId('file-input'), pdf());
  await screen.findByText(STUB_REVIEW.verdict);
  return user;
}

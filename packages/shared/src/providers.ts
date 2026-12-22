import { z } from 'zod';

export const ProviderIdSchema = z.enum(['groq', 'cloudflare', 'gemini']);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

/** Shown in the privacy notice: who receives the CV text and what they do with it. */
export const PROVIDER_INFO: Record<ProviderId, { name: string; notice: string }> = {
  groq: { name: 'Groq', notice: 'not retained' },
  cloudflare: { name: 'Cloudflare Workers AI', notice: 'not retained or used for training' },
  gemini: {
    name: 'Google Gemini',
    notice: 'free tier: may be used to improve Google products and read by human reviewers',
  },
};

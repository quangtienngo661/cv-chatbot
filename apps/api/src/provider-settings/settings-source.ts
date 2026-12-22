import type { ProviderId } from '@cvf/shared';
import { Injectable } from '@nestjs/common';
import type { ProviderSetting } from '../ai/gateway/provider-chain.js';

export const SETTINGS_SOURCE = Symbol('SETTINGS_SOURCE');

export interface SettingsSource {
  get(): Promise<ProviderSetting[]>;
  /** Forgets anything cached, after a change. */
  clear?(): void;
}

/** The models an admin can choose from (spec §6.1). */
export const MODEL_ALLOWLIST: Record<ProviderId, readonly string[]> = {
  groq: ['openai/gpt-oss-120b', 'openai/gpt-oss-20b'],
  cloudflare: ['@cf/openai/gpt-oss-120b', '@cf/openai/gpt-oss-20b', '@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
  // Newest stable Flash model with a free tier on 2026-12-22: https://aistudio.google.com/docs/models
  gemini: ['gemini-3.8-flash'],
};

/** The model a stored setting stands for: one that is no longer offered must not be sent to the provider. */
export const modelInUse = (provider: ProviderId, stored: string): string =>
  MODEL_ALLOWLIST[provider].includes(stored) ? stored : MODEL_ALLOWLIST[provider][0]!;

export const DEFAULT_SETTINGS: ProviderSetting[] = [
  { provider: 'groq', enabled: true, priority: 1, model: 'openai/gpt-oss-120b' },
  { provider: 'cloudflare', enabled: true, priority: 2, model: '@cf/openai/gpt-oss-120b' },
  // Off by default: its free tier may use the CV to improve Google products.
  { provider: 'gemini', enabled: false, priority: 3, model: 'gemini-3.8-flash' },
];

/** The settings in the code, used when there is no database. */
@Injectable()
export class CodeSettingsSource implements SettingsSource {
  async get(): Promise<ProviderSetting[]> {
    return DEFAULT_SETTINGS;
  }
}

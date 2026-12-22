import {
  AdminCallsSchema,
  AdminPromptsSchema,
  AdminProvidersSchema,
  AdminStatsSchema,
  type AdminCalls,
  type AdminLogin,
  type AdminPrompts,
  type AdminProviders,
  type AdminProvidersUpdate,
  type AdminStats,
  type PromptKind,
} from '@cvf/shared';
import type { z } from 'zod';
import { parse, send } from './client';

/** The session cookie travels with every request: same origin, so fetch sends it by default. */
async function get<T>(schema: z.ZodType<T>, path: string): Promise<T> {
  return parse(schema, await send(`/api/admin/${path}`, { method: 'GET' }));
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify(body),
});

export async function login(body: AdminLogin): Promise<void> {
  await send('/api/admin/login', json('POST', body));
}

export async function logout(): Promise<void> {
  await send('/api/admin/logout', { method: 'POST' });
}

export const getStats = (): Promise<AdminStats> => get(AdminStatsSchema, 'stats');
export const getCalls = (): Promise<AdminCalls> => get(AdminCallsSchema, 'calls');
export const getProviders = (): Promise<AdminProviders> => get(AdminProvidersSchema, 'providers');
export const getPrompts = (kind: PromptKind): Promise<AdminPrompts> => get(AdminPromptsSchema, `prompts/${kind}`);

export async function saveProviders(body: AdminProvidersUpdate): Promise<AdminProviders> {
  return parse(AdminProvidersSchema, await send('/api/admin/providers', json('PUT', body)));
}

export async function savePrompt(kind: PromptKind, body: string): Promise<AdminPrompts> {
  return parse(AdminPromptsSchema, await send(`/api/admin/prompts/${kind}`, json('POST', { body })));
}

export async function activatePrompt(kind: PromptKind, version: number): Promise<AdminPrompts> {
  const path = `/api/admin/prompts/${kind}/${version}/activate`;
  return parse(AdminPromptsSchema, await send(path, { method: 'POST' }));
}

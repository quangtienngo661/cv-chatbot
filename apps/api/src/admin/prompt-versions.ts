// The stored versions of a prompt. A version is never edited: saving adds one, activating moves the flag.
import type { PromptVersion } from '@cvf/shared';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../db/prisma.service.js';
import type { PromptKind } from '../prompts/assemble.js';

export async function listVersions(db: PrismaService, kind: PromptKind): Promise<PromptVersion[]> {
  const rows = await db.promptVersion.findMany({ where: { kind }, orderBy: { version: 'desc' } });
  return rows.map((row) => ({
    version: row.version,
    body: row.body,
    active: row.isActive,
    createdAt: row.createdAt.toISOString(),
  }));
}

/** One change of a kind at a time, so that two admins' clicks cannot collide. The lock ends with the transaction. */
const oneAtATime = <T>(db: PrismaService, kind: PromptKind, work: (tx: Prisma.TransactionClient) => Promise<T>) =>
  db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`prompt:${kind}`}))`;
    return work(tx);
  });

export async function saveVersion(db: PrismaService, kind: PromptKind, body: string): Promise<void> {
  await oneAtATime(db, kind, async (tx) => {
    const { _max } = await tx.promptVersion.aggregate({ where: { kind }, _max: { version: true } });
    await tx.promptVersion.create({ data: { kind, version: (_max.version ?? 0) + 1, body } });
  });
}

/** false when there is no such version. */
export function activateVersion(db: PrismaService, kind: PromptKind, version: number): Promise<boolean> {
  return oneAtATime(db, kind, async (tx) => {
    const found = await tx.promptVersion.findUnique({ where: { kind_version: { kind, version } } });
    if (!found) return false;
    await tx.promptVersion.updateMany({ where: { kind, isActive: true }, data: { isActive: false } });
    await tx.promptVersion.update({ where: { id: found.id }, data: { isActive: true } });
    return true;
  });
}

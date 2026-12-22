// Fills an empty database with the defaults of the code. Rows that exist are left alone: every deploy runs this.
import { DEFAULT_PROMPTS } from '../src/prompts/prompt-source.js';
import { DEFAULT_SETTINGS } from '../src/provider-settings/settings-source.js';
import { PrismaService } from '../src/db/prisma.service.js';

const db = new PrismaService(process.env['DATABASE_URL']!);
try {
  // Not createMany({ skipDuplicates }): Postgres refuses ON CONFLICT on a table with a deferrable constraint.
  const rows = await db.providerSetting.findMany({ select: { provider: true, priority: true } });
  for (const setting of DEFAULT_SETTINGS) {
    if (rows.some((row) => row.provider === setting.provider)) continue;
    const taken = rows.map((row) => row.priority);
    const priority = taken.includes(setting.priority) ? Math.max(...taken) + 1 : setting.priority;
    rows.push(await db.providerSetting.create({ data: { ...setting, priority } }));
  }
  for (const kind of ['review', 'chat'] as const) {
    // Any version of this kind means an admin may be in charge of which one is active.
    if ((await db.promptVersion.count({ where: { kind } })) === 0) {
      await db.promptVersion.create({ data: { kind, version: 1, body: DEFAULT_PROMPTS[kind], isActive: true } });
    }
  }
} finally {
  await db.$disconnect();
}

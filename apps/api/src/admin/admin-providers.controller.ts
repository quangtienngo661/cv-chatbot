import {
  AdminProvidersUpdateSchema,
  ProviderIdSchema,
  type AdminProviders,
  type AdminProvidersUpdate,
} from '@cvf/shared';
import { Body, Controller, Get, Inject, Put, UseGuards } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { ZodBodyPipe } from '../common/zod-body.pipe.js';
import {
  DEFAULT_SETTINGS,
  MODEL_ALLOWLIST,
  modelInUse,
  SETTINGS_SOURCE,
  type SettingsSource,
} from '../provider-settings/settings-source.js';
import { AdminDb } from './admin-db.js';
import { AdminGuard } from './admin.guard.js';
import { OriginGuard } from './origin.guard.js';

@Controller('admin/providers')
@UseGuards(OriginGuard, AdminGuard)
export class AdminProvidersController {
  constructor(
    private readonly database: AdminDb,
    @Inject(SETTINGS_SOURCE) private readonly settings: SettingsSource,
  ) {}

  /** Read past the cache: the admin sees what is stored, with the model that is in use. */
  @Get()
  async read(): Promise<AdminProviders> {
    const rows = await this.database.run((db) =>
      db.providerSetting.findMany({
        orderBy: { priority: 'asc' },
        select: { provider: true, enabled: true, priority: true, model: true },
      }),
    );
    const providers = rows.flatMap((row) => {
      const provider = ProviderIdSchema.safeParse(row.provider);
      return provider.success ? [{ ...row, provider: provider.data, model: modelInUse(provider.data, row.model) }] : [];
    });
    const models = Object.fromEntries(ProviderIdSchema.options.map((id) => [id, [...MODEL_ALLOWLIST[id]]]));
    return {
      providers: providers.length > 0 ? providers : DEFAULT_SETTINGS,
      models: models as AdminProviders['models'],
    };
  }

  @Put()
  async update(@Body(new ZodBodyPipe(AdminProvidersUpdateSchema)) body: AdminProvidersUpdate): Promise<AdminProviders> {
    if (body.providers.some((s) => !MODEL_ALLOWLIST[s.provider].includes(s.model))) {
      throw new ApiError('VALIDATION_FAILED');
    }
    // One transaction: priorities are unique only once it ends, so two services can swap them.
    await this.database.run((db) =>
      db.$transaction(async (tx) => {
        // One save at a time: two that write the rows in different orders would block each other.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('providers'))`;
        for (const { provider, ...data } of body.providers) {
          await tx.providerSetting.upsert({ where: { provider }, create: { provider, ...data }, update: data });
        }
      }),
    );
    this.settings.clear?.();
    return this.read();
  }
}

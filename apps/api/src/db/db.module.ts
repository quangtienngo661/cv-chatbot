import { type DynamicModule, Global, Module } from '@nestjs/common';
import type { Env } from '../config/env.js';
import { PrismaService } from './prisma.service.js';

/** The database client, or null when no database is configured. */
export const PRISMA = Symbol('PRISMA');

@Global()
@Module({})
export class DbModule {
  static register(env: Env): DynamicModule {
    return {
      module: DbModule,
      providers: [
        { provide: PRISMA, useFactory: () => (env.DATABASE_URL ? new PrismaService(env.DATABASE_URL) : null) },
      ],
      exports: [PRISMA],
    };
  }
}

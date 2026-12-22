import { Inject, Injectable } from '@nestjs/common';
import { ApiError } from '../common/api-error.js';
import { log } from '../common/logger.js';
import { reasonOf } from '../db/cached-read.js';
import { PRISMA } from '../db/db.module.js';
import type { PrismaService } from '../db/prisma.service.js';

/**
 * The database for the admin pages. Unlike the reads behind a review, these have no default to fall back on:
 * without a database, or when it fails, the admin is told so.
 */
@Injectable()
export class AdminDb {
  constructor(@Inject(PRISMA) private readonly db: PrismaService | null) {}

  async run<T>(work: (db: PrismaService) => Promise<T>): Promise<T> {
    if (!this.db) throw new ApiError('DATABASE_UNAVAILABLE');
    try {
      return await work(this.db);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      log.warn('db_unavailable', { source: 'admin', reason: reasonOf(error) });
      throw new ApiError('DATABASE_UNAVAILABLE');
    }
  }
}

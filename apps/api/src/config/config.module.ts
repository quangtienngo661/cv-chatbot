import { type DynamicModule, Global, Module } from '@nestjs/common';
import { AI_LIMITS, ENV, type AppConfig } from './env.js';

@Global()
@Module({})
export class ConfigModule {
  static register({ env, limits }: AppConfig): DynamicModule {
    return {
      module: ConfigModule,
      providers: [
        { provide: ENV, useValue: env },
        { provide: AI_LIMITS, useValue: limits },
      ],
      exports: [ENV, AI_LIMITS],
    };
  }
}

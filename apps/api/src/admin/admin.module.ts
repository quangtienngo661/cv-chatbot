import { Module } from '@nestjs/common';
import { AdminAuthController } from './admin-auth.controller.js';
import { AdminGuard } from './admin.guard.js';
import { OriginGuard } from './origin.guard.js';
import { Passwords } from './passwords.js';

@Module({
  controllers: [AdminAuthController],
  providers: [Passwords, AdminGuard, OriginGuard],
})
export class AdminModule {}

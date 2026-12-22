import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

@Injectable()
export class Passwords {
  /** false also for a hash that can't be read. */
  matches(hash: string, password: string): Promise<boolean> {
    return argon2.verify(hash, password).catch(() => false);
  }
}

import { LIMITS, type ParseResponse } from '@cvf/shared';
import { Controller, HttpCode, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { memoryStorage } from 'multer';
import { ApiError } from '../common/api-error.js';
import { THROTTLE } from '../security/throttle-limits.js';
import { CvService } from './cv.service.js';

@Controller('cv')
export class CvController {
  constructor(private readonly cv: CvService) {}

  @Post('parse')
  @HttpCode(200)
  @Throttle({ default: THROTTLE.cvParse })
  @UseInterceptors(
    FileInterceptor('file', {
      // Memory storage: the file never reaches the disk.
      storage: memoryStorage(),
      // One byte above the maximum, so that exactly 4 MB gets through and the service decides.
      limits: { fileSize: LIMITS.maxFileBytes + 1, files: 1, fields: 0 },
    }),
  )
  parse(@UploadedFile() file?: Express.Multer.File): Promise<ParseResponse> {
    if (!file) throw new ApiError('VALIDATION_FAILED');
    return this.cv.parse(file.buffer);
  }
}

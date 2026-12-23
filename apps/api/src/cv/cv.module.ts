import { Module } from '@nestjs/common';
import { CvController } from './cv.controller.js';
import { CvService } from './cv.service.js';
import { PDF_PARSER, UnpdfParser } from './pdf-parser.js';

@Module({
  controllers: [CvController],
  providers: [CvService, { provide: PDF_PARSER, useClass: UnpdfParser }],
})
export class CvModule {}

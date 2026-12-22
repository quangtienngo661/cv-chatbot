import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { PromptsModule } from '../prompts/prompts.module.js';
import { ReviewController } from './review.controller.js';
import { ReviewService } from './review.service.js';

@Module({
  imports: [AiModule, PromptsModule],
  controllers: [ReviewController],
  providers: [ReviewService],
})
export class ReviewModule {}

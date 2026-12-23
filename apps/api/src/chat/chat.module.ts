import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module.js';
import { PromptsModule } from '../prompts/prompts.module.js';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';

@Module({
  imports: [AiModule, PromptsModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}

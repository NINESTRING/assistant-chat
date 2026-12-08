import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';
import { ConversationsService } from './conversations.service.js';
import { PromptsController } from './prompts.controller.js';

@Module({
  controllers: [ChatController, PromptsController],
  providers: [ConversationsService, ChatService],
})
export class ChatModule {}

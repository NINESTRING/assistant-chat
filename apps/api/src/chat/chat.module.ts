import { Module } from '@nestjs/common';
import { ChatController } from './chat.controller.js';
import { ConversationsService } from './conversations.service.js';

@Module({
  controllers: [ChatController],
  providers: [ConversationsService],
  exports: [ConversationsService],
})
export class ChatModule {}

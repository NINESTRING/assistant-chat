import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';
import { ConversationsService } from './conversations.service.js';
import { PromptsController } from './prompts.controller.js';
import { TurnLogInterceptor } from './turn-log.interceptor.js';

@Module({
  controllers: [ChatController, PromptsController],
  providers: [
    ConversationsService,
    ChatService,
    // Global, so it sees the calls of every module's agent functions. It does nothing outside an answer.
    { provide: APP_INTERCEPTOR, useClass: TurnLogInterceptor },
  ],
})
export class ChatModule {}

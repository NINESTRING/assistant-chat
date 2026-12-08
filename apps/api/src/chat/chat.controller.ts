import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import { createConversationSchema, type CreateConversationDto } from './chat.schemas.js';
import { ConversationsService } from './conversations.service.js';

const idSchema = z.uuid();

@Controller('conversations')
export class ChatController {
  constructor(private readonly conversations: ConversationsService) {}

  @Post()
  create(@CurrentUser('id') ownerId: string, @Body({ schema: createConversationSchema }) body: CreateConversationDto) {
    return this.conversations.create(ownerId, body.title);
  }

  @Get()
  findAll(@CurrentUser('id') ownerId: string) {
    return this.conversations.findAll(ownerId);
  }

  @Get(':id')
  findOne(@CurrentUser('id') ownerId: string, @Param('id', { schema: idSchema }) id: string) {
    return this.conversations.findOne(ownerId, id);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser('id') ownerId: string, @Param('id', { schema: idSchema }) id: string) {
    return this.conversations.remove(ownerId, id);
  }
}

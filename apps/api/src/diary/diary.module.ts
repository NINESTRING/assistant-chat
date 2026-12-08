import { Module } from '@nestjs/common';
import { DiaryService } from './diary.service.js';
import { DiaryController } from './diary.controller.js';
import { DiaryTools } from './diary.tools.js';

@Module({
  controllers: [DiaryController],
  providers: [DiaryService, DiaryTools],
  exports: [DiaryService, DiaryTools],
})
export class DiaryModule {}

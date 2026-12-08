import { Module } from '@nestjs/common';
import { SpendingService } from './spending.service.js';
import { SpendingController } from './spending.controller.js';
import { SpendingTools } from './spending.tools.js';

@Module({
  controllers: [SpendingController],
  providers: [SpendingService, SpendingTools],
  exports: [SpendingService, SpendingTools],
})
export class SpendingModule {}

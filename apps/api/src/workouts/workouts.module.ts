import { Module } from '@nestjs/common';
import { WorkoutsService } from './workouts.service.js';
import { WorkoutsController } from './workouts.controller.js';
import { WorkoutsTools } from './workouts.tools.js';

@Module({
  controllers: [WorkoutsController],
  providers: [WorkoutsService, WorkoutsTools],
  exports: [WorkoutsService, WorkoutsTools],
})
export class WorkoutsModule {}

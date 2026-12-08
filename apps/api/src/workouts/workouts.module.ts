import { Module } from '@nestjs/common';
import { WorkoutsService } from './workouts.service.js';
import { WorkoutsTools } from './workouts.tools.js';

@Module({
  providers: [WorkoutsService, WorkoutsTools],
  exports: [WorkoutsService, WorkoutsTools],
})
export class WorkoutsModule {}

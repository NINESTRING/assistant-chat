import { Module } from '@nestjs/common';
import { CLOCK, SchedulesService, type Clock } from './schedules.service.js';
import { SchedulesTools } from './schedules.tools.js';

@Module({
  providers: [SchedulesService, SchedulesTools, { provide: CLOCK, useValue: (() => new Date()) satisfies Clock }],
  exports: [SchedulesService, SchedulesTools],
})
export class SchedulesModule {}

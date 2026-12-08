import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import { parseKst } from './kst.js';
import { SchedulesService } from './schedules.service.js';
import { listSchedulesSchema } from './schedules.tools.js';

// The tool's input schema, with the limit as a number from text. Korea times as YYYY-MM-DDTHH:mm sort as text.
const listQuery = listSchedulesSchema
  .extend({ limit: z.coerce.number().int().min(1).max(200).default(50) })
  .refine(({ from, to }) => from === undefined || to === undefined || from <= to, {
    message: 'from cannot be after to',
    path: ['to'],
  });

/** The dashboard's schedule view: what list-schedules returns (same conversion, same shape), for the signed-in owner only. */
@Controller('schedules')
export class SchedulesController {
  constructor(private readonly schedules: SchedulesService) {}

  @Get()
  async list(@CurrentUser('id') ownerId: string, @Query({ schema: listQuery }) { from, to, limit }: z.output<typeof listQuery>) {
    return {
      schedules: await this.schedules.list(ownerId, {
        from: from === undefined ? undefined : parseKst(from),
        to: to === undefined ? undefined : parseKst(to),
        limit,
      }),
    };
  }
}

import { Controller, Get } from '@nestjs/common';
import { Public } from '@nestjs/authentication';

@Public()
@Controller('health')
export class HealthController {
  // Liveness only: no authentication, and it touches no database or model.
  @Get('live')
  live() {
    return { status: 'ok' };
  }
}

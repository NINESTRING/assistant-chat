import { Controller, Get } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';

@Controller('me')
export class MeController {
  /** Who the bearer token belongs to: the web app's check that it is signed in. */
  @Get()
  me(@CurrentUser('id') id: string) {
    return { id };
  }
}

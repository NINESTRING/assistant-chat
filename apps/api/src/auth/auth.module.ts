import { Module } from '@nestjs/common';
import { MeController } from './me.controller.js';
import { OidcAuth } from './oidc-auth.provider.js';

@Module({
  controllers: [MeController],
  providers: [OidcAuth],
})
export class AuthModule {}

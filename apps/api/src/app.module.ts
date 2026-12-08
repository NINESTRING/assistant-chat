import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_PIPE } from '@nestjs/core';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthModule } from './auth/auth.module.js';
import { envSchema } from './config.js';
import { HealthController } from './health/health.controller.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    // No options: this API only verifies the identity provider's tokens (OidcAuth), so it issues no
    // tokens and keeps no sessions. Its global guard makes every route need a token unless `@Public()`.
    AuthenticationModule.forRoot(),
    AuthModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_PIPE, useClass: StandardSchemaValidationPipe }],
})
export class AppModule {}

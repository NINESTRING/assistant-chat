import { createAnthropic } from '@ai-sdk/anthropic';
import { Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { AiModule } from '@nestjs/ai';
import { AuthenticationModule } from '@nestjs/authentication';
import { DrizzleModule } from '@nestjs/drizzle';
import { ThrottlerGuard, ThrottlerModule, hours, minutes } from '@nestjs/throttler';
import { drizzle } from 'drizzle-orm/node-postgres';
import { AuthModule } from './auth/auth.module.js';
import { envSchema, type Env } from './config.js';
import { ChatModule } from './chat/chat.module.js';
import { DiaryModule } from './diary/diary.module.js';
import { HealthController } from './health/health.controller.js';
import { SafeExceptionFilter } from './safe-exception.filter.js';
import { SchedulesModule } from './schedules/schedules.module.js';
import { SpendingModule } from './spending/spending.module.js';
import { WorkoutsModule } from './workouts/workouts.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validationSchema: envSchema }),
    // No options: this API only verifies the identity provider's tokens (OidcAuth), so it issues no
    // tokens and keeps no sessions. Its global guard makes every route need a token unless `@Public()`.
    AuthenticationModule.forRoot(),
    DrizzleModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        drizzle,
        connection: config.get('DATABASE_URL', { infer: true }),
      }),
    }),
    AiModule.forRootAsync({
      isGlobal: true,
      inject: [ConfigService],
      useFactory: async (config: ConfigService<Env, true>) => {
        const modelId = config.get('AI_MODEL', { infer: true });
        const model =
          modelId === 'fake'
            ? // Loaded only when configured: production never imports the testing entry point.
              (await import('./chat/fake-model.js')).createFakeModel()
            : createAnthropic({ apiKey: config.get('ANTHROPIC_API_KEY', { infer: true }) })(modelId);
        return {
          models: {
            default: { model, maxOutputTokens: config.get('AI_MAX_OUTPUT_TOKENS', { infer: true }) },
          },
          defaults: {
            // The tutorial's 30s is too short: an answer of up to 8,000 output tokens needs room before its
            // first chunk.
            timeout: '60s',
            retry: { attempts: 3 },
            // Model calls per answer: the tools' results each take one more. The tutorial's 5 is too few: a
            // 200-line statement is stored 50 lines at a time, in four calls, and then answered.
            maxSteps: 10,
            // Input and output tokens over all the model calls of one answer. The tutorial's 60,000 is too
            // few: a 30,000-character message is sent again with every step.
            budget: { maxTokens: 300_000 },
          },
        };
      },
    }),
    ThrottlerModule.forRoot([
      // Per IP address, on every route. The tutorial's 100 is too few: every request comes from the web
      // server's one address, and the home screen makes several at once.
      { name: 'default', ttl: minutes(1), limit: 300 },
      // Per user, on POST /conversations/:id/messages only: ChatThrottlerGuard, bound to that route, counts it after
      // authentication. The global ThrottlerGuard runs before authentication, finds no user and skips it (skipIf).
      {
        name: 'chat',
        ttl: hours(1),
        limit: 30,
        skipIf: (context) => !context.switchToHttp().getRequest().user,
        getTracker: (req) => req.user.id,
      },
    ]),
    AuthModule,
    SpendingModule,
    DiaryModule,
    WorkoutsModule,
    SchedulesModule,
    ChatModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_PIPE, useClass: StandardSchemaValidationPipe },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Instead of Nest's default handler, which logs a failed query's error whole: its cause holds the row's values.
    { provide: APP_FILTER, useClass: SafeExceptionFilter },
  ],
})
export class AppModule {}

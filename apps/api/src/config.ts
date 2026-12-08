import { z } from 'zod';

/**
 * A line left empty in .env, such as `ANTHROPIC_API_KEY=` of .env.example, means the same as no line:
 * @nestjs/config passes it as ''.
 */
const unsetIfEmpty = (value: unknown) => (value === '' ? undefined : value);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(3000),
    DATABASE_URL: z.url(),
    // The identity provider's issuer, exactly as the tokens' `iss` claim names it.
    OIDC_ISSUER: z.url(),
    // Its signing keys: `jwks_uri` in its /.well-known/openid-configuration.
    OIDC_JWKS_URL: z.url(),
    // The tokens' `aud`.
    OIDC_AUDIENCE: z.string().min(1),
    // The `typ` header its access tokens carry: `at+jwt` (RFC 9068). Authentik sends `JWT`.
    OIDC_TOKEN_TYPE: z.preprocess(unsetIfEmpty, z.string().min(1).default('at+jwt')),
    // An Anthropic model id, or `fake` for a scripted model that needs no API key.
    AI_MODEL: z.string().min(1).default('claude-opus-5-5'),
    ANTHROPIC_API_KEY: z.preprocess(unsetIfEmpty, z.string().min(1).optional()),
    // The most output tokens of one model call. The tutorial's 1000 is too small: a card statement of
    // 50 lines has to fit in the arguments of one `import-transactions` call.
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(1).max(16_000).default(8_000),
  })
  .superRefine((env, ctx) => {
    if (env.AI_MODEL === 'fake' && env.NODE_ENV === 'production') {
      ctx.addIssue({ code: 'custom', path: ['AI_MODEL'], message: 'The fake model is for development and tests' });
    }
    if (env.AI_MODEL !== 'fake' && !env.ANTHROPIC_API_KEY) {
      ctx.addIssue({ code: 'custom', path: ['ANTHROPIC_API_KEY'], message: `Required for the model ${env.AI_MODEL}` });
    }
  });

export type Env = z.infer<typeof envSchema>;

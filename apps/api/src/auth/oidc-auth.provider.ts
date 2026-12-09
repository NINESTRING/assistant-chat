import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationRegistry, JwksClient, JwtBearerProvider, JwtError, type JwtClaims } from '@nestjs/authentication';
import { describeError } from '../chat/safe-error.js';
import type { Env } from '../config.js';

export interface OwnerUser {
  /** The verified token's `sub`: the owner of every row this user reads or writes. */
  id: string;
}

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: OwnerUser;
  }
}

/**
 * The provider's key set, answering 503 when it has never been fetched and can't be now. `getKey()` throws a
 * `JwtError` (401) for a token no key matches, and a plain `Error` (a 500) only when it has no keys to serve and the
 * fetch failed (read in `@nestjs/authentication` 0.1.8's `jwks.client.js`); once fetched, keys are served from the
 * cache through an outage. That error's message holds the key set's URL, so only its kind and its cause's are logged.
 */
class JwksWithOutage extends JwksClient {
  private readonly logger = new Logger(OidcAuth.name);

  override async getKey(header: Parameters<JwksClient['getKey']>[0]) {
    try {
      return await super.getKey(header);
    } catch (error) {
      if (error instanceof JwtError) {
        throw error;
      }
      const cause = error instanceof Error ? error.cause : undefined;
      this.logger.error(`signing keys unavailable: ${describeError(error)} (${describeError(cause)})`);
      throw new ServiceUnavailableException();
    }
  }
}

/** Accepts the identity provider's (Authentik's) access tokens: `Authorization: Bearer <jwt>`. */
@Injectable()
export class OidcAuth extends JwtBearerProvider<OwnerUser> {
  constructor(config: ConfigService<Env, true>, registry: AuthenticationRegistry) {
    super({
      jwks: new JwksWithOutage(config.get('OIDC_JWKS_URL', { infer: true })),
      issuer: config.get('OIDC_ISSUER', { infer: true }),
      // Only tokens issued for this API: not one the user got for another of the provider's clients.
      audience: config.get('OIDC_AUDIENCE', { infer: true }),
      // An access token, not an ID token or another JWT the provider signs.
      type: config.get('OIDC_TOKEN_TYPE', { infer: true }),
      // Default is `['exp']`; without `sub` there is no owner.
      required: ['exp', 'sub'],
      // Default is 0, right for an app's own tokens; the provider's clock and ours are never quite the same.
      clockTolerance: '30s',
    });
    registry.registerProvider(this);
  }

  protected validate({ sub }: JwtClaims): OwnerUser | null {
    return sub ? { id: sub } : null;
  }
}

import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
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

/** Accepts the identity provider's (Authentik's) access tokens: `Authorization: Bearer <jwt>`. */
@Injectable()
export class OidcAuth extends JwtBearerProvider<OwnerUser> {
  constructor(config: ConfigService<Env, true>, registry: AuthenticationRegistry) {
    super({
      jwks: config.get('OIDC_JWKS_URL', { infer: true }),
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

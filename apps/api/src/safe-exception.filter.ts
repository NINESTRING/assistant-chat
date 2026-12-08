import {
  Catch,
  HttpStatus,
  IntrinsicException,
  Logger,
  type ArgumentsHost,
  type HttpServer,
} from '@nestjs/common';
import { BaseExceptionFilter } from '@nestjs/core';
import { AiExecutionContext, type AiContextType } from '@nestjs/ai';
import { describeError } from './chat/safe-error.js';

/**
 * Nest's handling of errors, on routes and agent function calls alike, except what it logs of an error that isn't an
 * `HttpException`: its kind and SQLSTATE (`describeError`) and where it happened, never the error itself. Nest's own
 * handler logs the whole error, and the error of a failed query carries, in its `cause`, the values of the row or of
 * the parameters (a diary entry, a memo, the model's tool input): measured with drizzle-orm 1.0.0-rc.6, in `detail`
 * ("Failing row contains (…)") or in the driver's message.
 *
 * What the client or the model receives is unchanged: on a route, an `HttpException`'s response, or 500
 * `Internal server error`; on an agent function call, the error is thrown on to `@nestjs/ai`, which tells the model an
 * `HttpException`'s message, or `Internal server error`.
 */
@Catch()
export class SafeExceptionFilter extends BaseExceptionFilter {
  private readonly logger = new Logger('ExceptionsHandler');

  override catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() === 'http') {
      // An HttpException is answered as Nest does, and isn't logged; anything else goes to handleUnknownError().
      return super.catch(exception, host);
    }
    // An agent function call (or any other context): as Nest's ExternalExceptionFilter, which logs and throws on.
    if (exception instanceof Error && !(exception instanceof IntrinsicException)) {
      this.logger.error(`${describeError(exception)} in ${where(host)}`);
    }
    throw exception;
  }

  /** As BaseExceptionFilter's, but logging only the kind of the error and the method and path of the request. */
  override handleUnknownError(exception: unknown, host: ArgumentsHost, applicationRef: HttpServer): void {
    const body = this.isHttpError(exception)
      ? { statusCode: exception.statusCode, message: this.getHttpErrorMessage(exception) }
      : { statusCode: HttpStatus.INTERNAL_SERVER_ERROR, message: 'Internal server error' };
    const response = host.getArgByIndex(1);
    if (!applicationRef.isHeadersSent(response)) {
      applicationRef.reply(response, body, body.statusCode);
    } else {
      applicationRef.end(response);
    }
    if (!(exception instanceof IntrinsicException)) {
      this.logger.error(`${describeError(exception)} on ${where(host)}`);
    }
  }
}

/** The method and path of a request, without its query (which holds search words); an agent function's name. */
function where(host: ArgumentsHost): string {
  if (host.getType() === 'http') {
    const request = host.switchToHttp().getRequest<{ method?: string; url?: string }>();
    return `${request.method ?? '?'} ${(request.url ?? '').split('?')[0]}`;
  }
  if (host.getType<AiContextType>() === 'ai') {
    return `agent function ${AiExecutionContext.create(host).getName() ?? '?'}`;
  }
  return host.getType();
}

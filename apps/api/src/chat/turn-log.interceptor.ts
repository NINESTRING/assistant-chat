import {
  HttpException,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { AiExecutionContext, AiToolError, type AiContextType } from '@nestjs/ai';
import { tap, type Observable } from 'rxjs';
import { turnLogOf, type TurnLog } from './turn-log.js';

/** What `@nestjs/ai` tells the model of an error that isn't an `HttpException`: never its message. */
const INTERNAL_ERROR = 'Internal server error';

/**
 * Records each agent function call of a chat answer in its request's `TurnLog` (see `ChatService`) once it ends: its
 * result, or the error the model reads. Global, so it runs on every route too: it does nothing there, nor on agent
 * function calls whose request has no log, such as calls made outside `ChatService`. It never changes what the model
 * receives: the result and the error pass through as they are.
 *
 * A call still running when the answer ends is recorded when it ends, which is too late if the turn has been saved
 * by then; one that never ends is never recorded.
 */
@Injectable()
export class TurnLogInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType<AiContextType>() !== 'ai') {
      return next.handle();
    }
    const call = AiExecutionContext.create(context);
    const log = turnLogOf(call.getRequest());
    if (!log) {
      return next.handle();
    }
    const { toolCallId } = call.getContext();
    const toolName = call.getName() ?? '';
    const input = call.getInput<unknown>();
    let last: unknown;
    return next.handle().pipe(
      tap({
        next: (value) => {
          last = value;
        },
        // `@nestjs/ai` reads the last value, as `lastValueFrom()` does.
        complete: () => recordResult(log, toolCallId, toolName, input, last),
        error: (error: unknown) => log.record({ toolCallId, toolName, input, error: modelErrorText(error) }),
      }),
    );
  }
}

/** The result as the model reads it (`toToolOutput` of `@nestjs/ai`): JSON, with `undefined` as `null`. */
function recordResult(log: TurnLog, toolCallId: string, toolName: string, input: unknown, value: unknown) {
  let output: unknown;
  try {
    output = value === undefined ? null : JSON.parse(JSON.stringify(value));
  } catch {
    // `@nestjs/ai` fails the call the same way: a result that isn't JSON reaches the model as an internal error.
    log.record({ toolCallId, toolName, input, error: INTERNAL_ERROR });
    return;
  }
  log.record({ toolCallId, toolName, input, output });
}

/**
 * The error text the model reads for a failed call (`toToolError` of `@nestjs/ai`, which it doesn't export): an
 * `HttpException`'s message as its response body carries it, `Internal server error` for anything else. A raw
 * error's message may hold personal data or SQL, and is never kept.
 */
function modelErrorText(error: unknown): string {
  if (error instanceof AiToolError) {
    return error.message;
  }
  if (!(error instanceof HttpException)) {
    return INTERNAL_ERROR;
  }
  const response = error.getResponse();
  if (typeof response === 'string') {
    return response;
  }
  const message = (response as { message?: unknown } | null)?.message;
  if (Array.isArray(message)) {
    return message.map(String).join('; ');
  }
  return typeof message === 'string' ? message : error.message;
}

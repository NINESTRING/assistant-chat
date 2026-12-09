import { kstTime } from '@/lib/kst';

/** 스트림이 오기 전에 BFF가 2xx가 아닌 상태로 답했다. 상태와 `Retry-After-chat`만 담는다: 응답 본문은 읽지 않는다. */
export class ChatHttpError extends Error {
  readonly status: number;
  readonly retryAfterSeconds?: number;

  constructor(status: number, retryAfterSeconds?: number) {
    super(`chat request failed with ${status}`);
    this.name = 'ChatHttpError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

/** 스트림 안의 `error` 청크. 문구는 apps/api가 사용자에게 보이려고 고른 것이라 그대로 보인다. */
export class ChatStreamError extends Error {
  constructor(errorText: string) {
    super(errorText);
    this.name = 'ChatStreamError';
  }
}

/** 다시 보낼 수 있는 때로 받아들이는 가장 긴 대기(24시간). 그보다 길거나 이상한 값은 시간 없이 알린다. */
const MAX_RETRY_AFTER_SECONDS = 24 * 60 * 60;

function validRetryAfter(seconds: number | undefined): number | undefined {
  return seconds !== undefined && Number.isInteger(seconds) && seconds >= 0 && seconds <= MAX_RETRY_AFTER_SECONDS
    ? seconds
    : undefined;
}

/** 응답에서 상태와 `Retry-After-chat`(초, 0~86400의 정수)만 읽어 오류로 만든다. */
export function chatHttpErrorFrom(response: Response): ChatHttpError {
  const header = response.headers.get('retry-after-chat')?.trim();
  const seconds = header !== undefined && /^\d{1,6}$/.test(header) ? validRetryAfter(Number(header)) : undefined;
  return new ChatHttpError(response.status, seconds);
}

/**
 * 서버가 아무것도 하기 전에 거절했다(4xx: 길이, 로그인, 없는 대화, 답변 중, 한도). 이때만 질문이 저장되지 않았다고 본다.
 * 5xx·네트워크 실패는 API가 질문을 저장했거나 Tool을 돌렸을 수 있다.
 */
export function isRejectedBeforeSending(error: unknown): boolean {
  return error instanceof ChatHttpError && error.status >= 400 && error.status < 500;
}

/** 로그인이 끝났다(BFF나 API의 401). 패널은 문구 옆에 `다시 로그인` 링크를 둔다. */
export function isLoginExpired(error: unknown): boolean {
  return error instanceof ChatHttpError && error.status === 401;
}

const GENERIC = '문제가 생겼습니다. 잠시 뒤에 다시 시도해 주세요.';
/** 보낸 메시지를 서버가 받았을 수 있는 실패: 다시 보내면 쓰기 Tool이 두 번 돌 수 있다. */
const MAYBE_DONE = '문제가 생겼습니다. 요청이 이미 처리됐을 수 있으니, 다시 보내기 전에 결과를 확인해 주세요.';
const TOO_LONG = '메시지가 너무 깁니다(최대 30,000자).';

export interface ChatErrorContext {
  /** 메시지를 보낸 뒤의 오류다(대화 만들기·불러오기가 아니다). 그때 서버가 거절하지 않은 실패는 `MAYBE_DONE` */
  afterSend?: boolean;
  now?: Date;
}

/** 패널에 보일 한 문장. 알 수 없는 오류의 내용(영어 메시지, 응답 본문)은 보이지 않는다. */
export function chatErrorMessage(error: unknown, { afterSend = false, now = new Date() }: ChatErrorContext = {}): string {
  const generic = afterSend && !isRejectedBeforeSending(error) ? MAYBE_DONE : GENERIC;
  if (error instanceof ChatStreamError) return error.message.trim() === '' ? generic : error.message;
  if (!(error instanceof ChatHttpError)) return generic;
  switch (error.status) {
    case 400:
    case 413:
      return TOO_LONG;
    case 401:
      return '로그인이 끝났습니다. 다시 로그인해 주세요.';
    case 404:
      return '대화를 찾을 수 없습니다.';
    case 409:
      return '이미 답변을 쓰고 있습니다. 끝난 뒤에 다시 보내 주세요.';
    case 429: {
      // 렌더 중에 부르므로 던지지 않는다: 이상한 값(무한, 음수, 24시간 초과)은 시간 없이.
      const seconds = validRetryAfter(error.retryAfterSeconds);
      const when = seconds === undefined ? '잠시 뒤에' : `${kstTime(new Date(now.getTime() + seconds * 1000))} 이후에`;
      return `한 시간에 보낼 수 있는 메시지를 다 썼습니다. ${when} 다시 보낼 수 있습니다.`;
    }
    default:
      return generic;
  }
}

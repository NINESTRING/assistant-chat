import { expect, test } from 'vitest';
import { ChatHttpError, ChatStreamError, chatErrorMessage, chatHttpErrorFrom, isLoginExpired } from './chat-error';

const GENERIC = '문제가 생겼습니다. 잠시 뒤에 다시 시도해 주세요.';
const MAYBE_DONE = '문제가 생겼습니다. 요청이 이미 처리됐을 수 있으니, 다시 보내기 전에 결과를 확인해 주세요.';

test('409는 답변 중', () => {
  expect(chatErrorMessage(new ChatHttpError(409))).toBe('이미 답변을 쓰고 있습니다. 끝난 뒤에 다시 보내 주세요.');
});

test('401은 로그인이 끝남', () => {
  expect(chatErrorMessage(new ChatHttpError(401))).toBe('로그인이 끝났습니다. 다시 로그인해 주세요.');
});

test('400과 413은 너무 긺', () => {
  expect(chatErrorMessage(new ChatHttpError(400))).toBe('메시지가 너무 깁니다(최대 30,000자).');
  expect(chatErrorMessage(new ChatHttpError(413))).toBe('메시지가 너무 깁니다(최대 30,000자).');
});

test('404는 대화가 없음', () => {
  expect(chatErrorMessage(new ChatHttpError(404))).toBe('대화를 찾을 수 없습니다.');
});

test('그 밖(502, 500, 네트워크 실패, 모르는 값)은 일반 문구', () => {
  expect(chatErrorMessage(new ChatHttpError(502))).toBe(GENERIC);
  expect(chatErrorMessage(new ChatHttpError(500))).toBe(GENERIC);
  expect(chatErrorMessage(new TypeError('Failed to fetch'))).toBe(GENERIC);
  expect(chatErrorMessage(new Error('Internal: secret details'))).toBe(GENERIC);
  expect(chatErrorMessage('x')).toBe(GENERIC);
});

test('보낸 메시지 뒤의 일반 실패(5xx, 네트워크, 모르는 값, 빈 스트림 오류)는 결과를 확인하라고 한다', () => {
  for (const error of [new ChatHttpError(502), new ChatHttpError(500), new TypeError('Failed to fetch'), new Error('x'), new ChatStreamError('')]) {
    expect(chatErrorMessage(error, { afterSend: true }), String(error)).toBe(MAYBE_DONE);
  }
});

test('보낸 메시지 뒤라도 서버가 거절한 4xx는 다시 보내도 되는 문구', () => {
  expect(chatErrorMessage(new ChatHttpError(403), { afterSend: true })).toBe(GENERIC);
  expect(chatErrorMessage(new ChatHttpError(422), { afterSend: true })).toBe(GENERIC);
  expect(chatErrorMessage(new ChatHttpError(409), { afterSend: true })).toBe('이미 답변을 쓰고 있습니다. 끝난 뒤에 다시 보내 주세요.');
  expect(chatErrorMessage(new ChatHttpError(401), { afterSend: true })).toBe('로그인이 끝났습니다. 다시 로그인해 주세요.');
});

test('isLoginExpired는 401만', () => {
  expect(isLoginExpired(new ChatHttpError(401))).toBe(true);
  for (const error of [new ChatHttpError(403), new ChatHttpError(500), new TypeError('x'), null]) {
    expect(isLoginExpired(error), String(error)).toBe(false);
  }
});

test('Retry-After-chat 1800초, 지금 14:10 KST → 14:40', () => {
  // 14:10 KST = 05:10Z. 브라우저 시간대와 상관없이 한국 시각으로 보인다.
  const now = new Date('2026-12-09T05:10:00Z');
  expect(chatErrorMessage(new ChatHttpError(429, 1800), { now })).toBe(
    '한 시간에 보낼 수 있는 메시지를 다 썼습니다. 14:40 이후에 다시 보낼 수 있습니다.',
  );
});

test('429에서 자정을 넘기면 00:xx', () => {
  const now = new Date('2026-12-09T14:50:00Z'); // 23:50 KST
  expect(chatErrorMessage(new ChatHttpError(429, 1200), { now })).toBe(
    '한 시간에 보낼 수 있는 메시지를 다 썼습니다. 00:10 이후에 다시 보낼 수 있습니다.',
  );
});

test('429에 시간이 없으면 시간 없이', () => {
  expect(chatErrorMessage(new ChatHttpError(429))).toBe('한 시간에 보낼 수 있는 메시지를 다 썼습니다. 잠시 뒤에 다시 보낼 수 있습니다.');
});

test('스트림 안의 오류 문구는 서버가 준 그대로', () => {
  expect(chatErrorMessage(new ChatStreamError('비서를 지금 쓸 수 없습니다. 잠시 뒤에 다시 시도해 주세요.'))).toBe(
    '비서를 지금 쓸 수 없습니다. 잠시 뒤에 다시 시도해 주세요.',
  );
  expect(chatErrorMessage(new ChatStreamError('문제가 생겼습니다.'))).toBe('문제가 생겼습니다.');
  expect(chatErrorMessage(new ChatStreamError(''))).toBe(GENERIC);
});

test('응답에서 상태와 Retry-After-chat만 읽는다(본문은 읽지 않는다)', () => {
  const limited = chatHttpErrorFrom(
    new Response('{"error":"secret body"}', { status: 429, headers: { 'Retry-After-chat': '1800' } }),
  );
  expect(limited.status).toBe(429);
  expect(limited.retryAfterSeconds).toBe(1800);
  expect(limited.message).not.toContain('secret');

  expect(chatHttpErrorFrom(new Response(null, { status: 429, headers: { 'Retry-After-chat': 'soon' } })).retryAfterSeconds).toBeUndefined();
  expect(chatHttpErrorFrom(new Response(null, { status: 429, headers: { 'Retry-After-chat': '-5' } })).retryAfterSeconds).toBeUndefined();
  expect(chatHttpErrorFrom(new Response(null, { status: 409 })).retryAfterSeconds).toBeUndefined();
});

test('Retry-After-chat가 이상하거나 24시간보다 길면 시간 없이 보이고 던지지 않는다', () => {
  const noTime = '한 시간에 보낼 수 있는 메시지를 다 썼습니다. 잠시 뒤에 다시 보낼 수 있습니다.';
  for (const value of ['1e15', '-5', 'abc', '86401', '9'.repeat(30), '']) {
    const error = chatHttpErrorFrom(new Response(null, { status: 429, headers: { 'Retry-After-chat': value } }));
    expect(error.retryAfterSeconds, value).toBeUndefined();
    expect(chatErrorMessage(error)).toBe(noTime);
  }
  // 생성자에 바로 넣은 값도 렌더 중에 던지지 않는다.
  for (const seconds of [1e15, -5, Number.NaN, Number.POSITIVE_INFINITY, 86401]) {
    expect(chatErrorMessage(new ChatHttpError(429, seconds)), String(seconds)).toBe(noTime);
  }
  // 상한(24시간)은 받아들인다.
  const day = chatHttpErrorFrom(new Response(null, { status: 429, headers: { 'Retry-After-chat': '86400' } }));
  expect(day.retryAfterSeconds).toBe(86400);
  expect(chatErrorMessage(day, { now: new Date('2026-12-09T05:10:00Z') })).toContain('14:10 이후에');
});

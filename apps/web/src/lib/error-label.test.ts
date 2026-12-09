import { describe, expect, it } from 'vitest';
import { errorLabel } from './error-label';

describe('errorLabel', () => {
  it('내장 오류는 이름만, 문구는 버린다', () => {
    expect(errorLabel(new TypeError('fetch failed https://idp.test?token=secret'))).toBe('TypeError');
  });

  it('openid-client의 고정 오류 코드는 붙인다', () => {
    class ResponseBodyError extends Error {
      code = 'OAUTH_RESPONSE_BODY_ERROR';
      name = 'ResponseBodyError';
    }
    expect(errorLabel(new ResponseBodyError('{"access_token":"secret"}'))).toBe('ResponseBodyError OAUTH_RESPONSE_BODY_ERROR');
  });

  it('대문자 상수가 아닌 code는 버린다(토큰이 섞일 수 있다)', () => {
    const error = Object.assign(new Error('x'), { code: 'eyJhbGciOi.secret' });
    expect(errorLabel(error)).toBe('Error');
  });

  it('Error가 아니면 타입만', () => {
    expect(errorLabel('secret-token')).toBe('string');
    expect(errorLabel({ access_token: 'secret' })).toBe('object');
  });
});

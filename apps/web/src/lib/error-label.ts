/**
 * 로그에 남길 오류 표시. 문구는 버린다: openid-client 오류의 문구에는 토큰 엔드포인트의 응답 본문이 들어 있을 수 있다.
 * `error.name`을 쓰고 `constructor.name`은 쓰지 않는다: 운영 번들에서는 라이브러리 클래스 이름이 줄여져(`hX` 같은)
 * 쓸모가 없다. 대신 openid-client/oauth4webapi가 붙이는 고정 상수 `code`(`OAUTH_RESPONSE_BODY_ERROR` 등)를 붙인다.
 * 대문자 상수 모양이 아닌 code는 토큰이 섞일 수 있어 버린다.
 */
export function errorLabel(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]*$/.test(code) ? `${error.name} ${code}` : error.name;
}

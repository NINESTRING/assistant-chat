// 브라우저 스모크 테스트가 띄우는 스택의 고정 값. 개발 서버(API 3000, 웹 3001)와 겹치지 않는 포트를 쓴다.

/** 이 DB만 쓴다. 준비 단계와 시드 함수가 `assertTestDatabase`로 다시 확인한다. */
export const DATABASE_URL = 'postgres://postgres:assistant@localhost:5432/assistant_test';

/** 시드 행과 대화의 주인(토큰의 sub). 정리할 때 이 주인의 행만 지운다. */
export const OWNER = 'e2e-web-user';

export const API_PORT = 3100;
export const WEB_PORT = 3101;
export const API_URL = `http://127.0.0.1:${API_PORT}`;
export const APP_URL = `http://127.0.0.1:${WEB_PORT}`;

/** apps/api의 OIDC_AUDIENCE이자 웹의 OIDC_CLIENT_ID. 테스트 발급자의 aud와 같다. */
export const CLIENT_ID = 'assistant-chat';

/** 스위트 동안 쓰는 액세스 토큰의 수명(초). 발급자의 기본 15분보다 길게: 빌드가 느린 날에도 만료되지 않게. */
export const ACCESS_TOKEN_TTL_SECONDS = 6 * 60 * 60;

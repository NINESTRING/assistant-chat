import 'server-only';

// 검사와 지연 로딩은 env-core.ts에 있다. 앱 코드는 이 파일로 불러와서 클라이언트 번들에 섞이면 빌드가 멈추게 한다.
// env-core.ts를 직접 부르는 곳은 Next 밖(Playwright 준비 스크립트)에서도 불러야 하는 session-cookie.ts뿐이다.
export * from './env-core';

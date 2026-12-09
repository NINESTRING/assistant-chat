import { defineConfig, devices } from '@playwright/test';
import { APP_URL } from './e2e/support/stack-config';

// 띄워서 확인하는 브라우저 스모크 테스트. 스택은 e2e/global-setup.ts가 띄우고 내린다(webServer를 쓰지 않는 이유: 테스트
// 발급자의 포트와 인증서를 먼저 정해야 API와 웹의 환경변수를 만들 수 있고, 테스트 도중에 API를 내렸다 올려야 한다).
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  // 기본(파일 안 순차, 파일끼리 병렬)과 다르게 한 워커로만: 테스트가 한 주인의 데이터와 한 API 프로세스를 같이 쓰고,
  // 한 테스트는 API를 내렸다 올린다.
  workers: 1,
  fullyParallel: false,
  // 재시도로 흔들림을 가리지 않는다.
  retries: 0,
  forbidOnly: true,
  reporter: [['list']],
  // 기본 5초보다 길게: 대화 한 턴(가짜 모델의 조각 지연)과 서버 렌더가 겹친다.
  expect: { timeout: 15_000 },
  use: {
    baseURL: APP_URL,
    trace: 'retain-on-failure',
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});

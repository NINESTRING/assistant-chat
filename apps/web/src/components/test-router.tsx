// 테스트 전용: 라우터 문맥에 가짜 `push`를 넣고 그린다. next/form이 네이티브 제출(문서 다시 불러오기) 대신 클라이언트
// 이동을 부르는지 본다.
//
// Vitest에서 `next/form`은 Pages Router 쪽 구현으로 풀린다: Next의 빌드는 app/ 코드에서만 App Router 쪽으로 바꿔 끼우고
// (next/dist/build/create-compiler-aliases.js), App Router 쪽은 RSC 클라이언트를 불러와 jsdom에서 돌지 않는다. 두 구현
// 모두 제출을 막고 폼 값을 쿼리로 붙인 주소로 라우터의 `push`를 부른다. 실제 앱(App Router)의 동작은 Playwright의
// "답변 중에 필터를 제출해도 답이 끝까지 온다"가 확인한다.
import { render } from '@testing-library/react';
import type { NextRouter } from 'next/router';
import { RouterContext } from 'next/dist/shared/lib/router-context.shared-runtime';
import type { ReactElement } from 'react';
import { vi } from 'vitest';

export function renderWithRouter(ui: ReactElement) {
  const push = vi.fn<(url: string) => Promise<boolean>>(async () => true);
  const router = { push } as unknown as NextRouter;
  return { push, ...render(<RouterContext.Provider value={router}>{ui}</RouterContext.Provider>) };
}

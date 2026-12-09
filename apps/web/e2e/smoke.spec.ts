import type { Page } from '@playwright/test';
import { insertDiary, seedFacts } from './support/db';
import { addSessionCookie, control, expect, test } from './support/fixtures';
import { APP_URL } from './support/stack-config';

// 띄워서 확인하는 시나리오. 스택(테스트 발급자, apps/api의 가짜 모델, apps/web 프로덕션 빌드)은 global-setup.ts가 띄운다.
// 가짜 모델: `일정`이 든 글은 list-schedules를 부르고 `(fake) 일정 N건`, 그 밖의 글은 `(fake) <글>`을 낱말마다 40ms 간격으로 흘린다.

const facts = seedFacts();

function monthLabel(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  return `${year}년 ${mon}월`;
}

const panelOf = (page: Page) => page.getByRole('complementary', { name: '비서와 대화' });

/** 아래 입력(AskBar)으로 새 대화를 시작한다. */
async function ask(page: Page, text: string): Promise<void> {
  const input = page.getByRole('textbox', { name: '비서에게 묻기' });
  await input.fill(text);
  await input.press('Enter');
}

/** 패널의 답변이 끝날 때까지(중단 버튼이 보내기 버튼으로 돌아올 때까지) 기다린다. */
async function waitForTurnEnd(page: Page): Promise<void> {
  await expect(panelOf(page).getByRole('button', { name: '보내기' })).toBeVisible({ timeout: 30_000 });
}

test.describe('쿠키 없이', () => {
  test.use({ session: 'none' });

  test('쿠키가 없으면 로그인 화면', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(`${APP_URL}/login`);
    await expect(page.getByRole('button', { name: '로그인' })).toBeVisible();
  });
});

test('홈에 카드 4개', async ({ page }) => {
  await page.goto('/');
  for (const title of ['이번 달 지출', '달리기', '다가오는 일정', '최근 일기']) {
    await expect(page.getByRole('link', { name: title, exact: true })).toBeVisible();
  }
  await expect(page.getByText(facts.monthTotal, { exact: true })).toBeVisible();
  await expect(page.getByText('지난달 대비 +54,300원 (+259%)')).toBeVisible();
  await expect(page.getByText('5.0km', { exact: true })).toBeVisible();
  await expect(page.getByText(facts.schedule)).toBeVisible();
  await expect(page.getByText(facts.diary)).toBeVisible();
});

test('지출 페이지의 달 이동', async ({ page }) => {
  await page.goto('/spending');
  const picker = page.getByRole('navigation', { name: '달 선택' });
  await expect(picker.getByText(monthLabel(facts.month))).toBeVisible();
  await expect(page.getByText(facts.monthTotal, { exact: true }).first()).toBeVisible();

  await picker.getByRole('link', { name: '이전 달' }).click();
  await expect(page).toHaveURL(`${APP_URL}/spending?month=${facts.lastMonth}`);
  await expect(picker.getByText(monthLabel(facts.lastMonth))).toBeVisible();
  await expect(page.getByText(facts.lastMonthTotal, { exact: true }).first()).toBeVisible();
  // 많이 쓴 가맹점 표와 거래 표
  await expect(page.getByRole('cell', { name: '교보문고' })).toHaveCount(2);

  await picker.getByRole('link', { name: '다음 달' }).click();
  await expect(page).toHaveURL(`${APP_URL}/spending?month=${facts.month}`);
  await expect(page.getByText(facts.monthTotal, { exact: true }).first()).toBeVisible();
  // 이번 달에서는 다음 달로 가는 링크가 없다.
  await expect(picker.getByRole('link', { name: '다음 달' })).toHaveCount(0);
});

test('빈 달은 기록이 없습니다', async ({ page }) => {
  await page.goto(`/spending?month=${facts.emptyMonth}`);
  await expect(page.getByRole('navigation', { name: '달 선택' }).getByText(monthLabel(facts.emptyMonth))).toBeVisible();
  // 총지출(0원이 아니라), 카테고리, 가맹점, 거래, 정기 결제 블록
  await expect(page.getByText('기록이 없습니다', { exact: true })).toHaveCount(5);
  await expect(page.getByText('0원', { exact: true })).toHaveCount(0);
});

test('일정을 물으면 답이 스트리밍되고 조회 문구가 보인다', async ({ page }) => {
  await page.goto('/');
  const streamed = page.waitForResponse(
    (response) => response.request().method() === 'POST' && /\/api\/conversations\/[^/]+\/messages$/.test(response.url()),
  );
  await ask(page, '다가오는 일정 알려줘');
  const response = await streamed;
  expect(response.status()).toBe(200);
  const headers = await response.allHeaders();
  expect(headers['content-type']).toContain('text/event-stream');
  // no-store를 더해도 no-transform이 있어 압축되지 않는다(Next의 compression은 no-transform만 본다).
  expect(headers['cache-control']).toBe('no-cache, no-store, no-transform');
  expect(headers['content-encoding']).toBeUndefined();

  const panel = panelOf(page);
  await expect(panel).toBeVisible();
  await expect(panel.getByText('다가오는 일정 알려줘')).toBeVisible();
  await expect(panel.getByText('일정 조회 완료')).toBeVisible();
  await expect(panel.getByText('(fake) 일정 1건')).toBeVisible();
  await waitForTurnEnd(page);
});

test('대화가 사이드바에 생기고 다시 열면 내용이 있다', async ({ page }) => {
  const question = `사이드바 확인 ${Date.now()}`;
  await page.goto('/');
  await ask(page, question);
  await expect(panelOf(page).getByText(`(fake) ${question}`)).toBeVisible();
  await waitForTurnEnd(page);

  const item = page.getByRole('button', { name: question, exact: true });
  await expect(item).toBeVisible();

  await page.reload();
  await expect(panelOf(page)).toBeHidden();
  await page.getByRole('button', { name: question, exact: true }).click();
  const panel = panelOf(page);
  await expect(panel.getByText(question, { exact: true })).toBeVisible();
  await expect(panel.getByText(`(fake) ${question}`)).toBeVisible();
});

test('대화 삭제', async ({ page }) => {
  const question = `지울 대화 ${Date.now()}`;
  await page.goto('/');
  await ask(page, question);
  await waitForTurnEnd(page);
  const item = page.getByRole('button', { name: question, exact: true });
  await expect(item).toBeVisible();

  page.once('dialog', (dialog) => void dialog.accept());
  await item.hover();
  await page.getByRole('button', { name: `${question} 삭제` }).click();
  await expect(item).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('link', { name: '이번 달 지출', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: question, exact: true })).toHaveCount(0);
});

// 서버가 API에 닿지 못하는 일이라 브라우저 콘솔에는 오류가 남지 않는다(재어 봄): 이 테스트도 콘솔 오류 감시를 그대로 받는다.
test('API를 내리면 오류 문구와 다시 시도', async ({ page }) => {
  await control('/api/stop');
  try {
    await page.goto('/');
    const main = page.getByRole('main');
    await expect(main.getByText('데이터를 불러오지 못했습니다.')).toHaveCount(4); // 카드 4개
    await expect(main.getByRole('button', { name: '다시 시도' })).toHaveCount(4);
    await expect(page.getByText('데이터를 불러오지 못했습니다.')).toHaveCount(5); // 그리고 사이드바의 대화 목록

    await page.goto(`/spending?month=${facts.month}`);
    // 총지출, 카테고리, 가맹점, 거래, 정기 결제
    await expect(page.getByRole('button', { name: '다시 시도' })).toHaveCount(6);
    await expect(page.getByRole('navigation', { name: '달 선택' })).toBeVisible();
  } finally {
    await control('/api/start');
  }
  // 다시 올린 뒤 다시 시도를 누르면 데이터가 보인다.
  await page.getByRole('button', { name: '다시 시도' }).first().click();
  await expect(page.getByText(facts.monthTotal, { exact: true }).first()).toBeVisible();
  await expect(page.getByText('데이터를 불러오지 못했습니다.')).toHaveCount(0);
});

test.describe('API가 토큰을 거부하면', () => {
  test.use({ session: 'none' });

  test('/api/* 경로는 401로 바로 답한다', async ({ page, context }) => {
    // 만료된 액세스 토큰인데 세션의 만료 시각은 멀다(갱신하지 않는다): API가 401을 준다.
    const { accessToken } = await control<{ accessToken: string }>('/tokens/near-expiry');
    await addSessionCookie(context, { accessToken, refreshToken: 'unused', expiresAt: Math.floor(Date.now() / 1000) + 3600 });
    for (const path of ['/api/conversations', `/api/prompts/analyze-month?month=${facts.month}`]) {
      const response = await page.request.get(path, { timeout: 5_000 });
      expect(response.status(), path).toBe(401);
      expect(await response.json()).toEqual({ error: 'unauthorized' });
    }
  });
});

test('document.cookie에 ac_session이 없다', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByText(facts.monthTotal, { exact: true })).toBeVisible();
  // 쿠키는 있다(그래서 데이터가 보인다). 스크립트에서만 보이지 않는다.
  expect((await context.cookies()).map((cookie) => cookie.name)).toContain('ac_session');
  expect(await page.evaluate(() => document.cookie)).not.toContain('ac_session');
});

test('폭 375px에서 가로 스크롤이 없다', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of ['/', `/spending?month=${facts.month}`, '/workouts', '/diary', '/schedules']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const overflowing = await page.evaluate(() => {
      // 문서 전체와, 가로로 스크롤할 수 있는 모든 상자(표처럼 일부러 가로 스크롤을 두는 곳은 뺀다).
      const boxes = [document.scrollingElement!, ...document.querySelectorAll<HTMLElement>('body *')].filter((element) => {
        if (element === document.scrollingElement) return true;
        if (element.closest('[data-slot="table-container"]')) return false;
        const { overflowX } = getComputedStyle(element);
        return overflowX === 'auto' || overflowX === 'scroll';
      });
      return boxes
        .filter((element) => element.scrollWidth > element.clientWidth + 1)
        .map((element) => `${element.tagName}.${element.className} ${element.scrollWidth}>${element.clientWidth}`);
    });
    expect(overflowing, `${path}의 가로 넘침`).toEqual([]);
  }
});

test.describe('세션 갱신', () => {
  test.use({ session: 'none' });

  test('만료가 60초 안으로 남은 세션은 첫 요청에서 갱신되어 데이터가 보인다', async ({ page, context }) => {
    const { accessToken, refreshToken } = await control<{ accessToken: string; refreshToken: string }>('/tokens/near-expiry');
    const { count: before } = await control<{ count: number }>('/issuer/refreshes');
    // 액세스 토큰은 이미 만료됐다: proxy가 갱신한 세션을 이번 요청의 렌더에 넘기지 않으면 API가 401을 주고 /login으로 간다.
    const original = await addSessionCookie(context, {
      accessToken,
      refreshToken,
      expiresAt: Math.floor(Date.now() / 1000) + 30,
    });

    const response = await page.goto('/');
    expect(response).not.toBeNull();
    expect(response!.request().redirectedFrom()).toBeNull();
    expect(response!.url()).toBe(`${APP_URL}/`);
    expect(response!.status()).toBe(200);
    // 첫 응답 본문(서버 렌더)에 시드 금액이 있다: 같은 요청 안에서 갱신한 토큰으로 API를 불렀다.
    expect(await response!.text()).toContain(facts.monthTotal);
    await expect(page.getByText(facts.monthTotal, { exact: true })).toBeVisible();

    expect((await control<{ count: number }>('/issuer/refreshes')).count).toBe(before + 1);
    const cookie = (await context.cookies()).find((c) => c.name === 'ac_session');
    expect(cookie).toBeDefined();
    expect(cookie!.value).not.toBe(original);
    expect(cookie!.httpOnly).toBe(true);
    expect(cookie!.sameSite).toBe('Lax');
  });

  test('만료가 60초 안으로 남은 세션으로 부른 /api/* 경로도 갱신된 토큰으로 API를 부른다', async ({ page, context }) => {
    const { accessToken, refreshToken } = await control<{ accessToken: string; refreshToken: string }>('/tokens/near-expiry');
    await addSessionCookie(context, { accessToken, refreshToken, expiresAt: Math.floor(Date.now() / 1000) + 30 });
    // 브라우저가 부르는 BFF 경로(Route Handler). 옛 토큰으로 부르면 API가 401을 주고 이 경로도 401이다.
    const response = await page.request.get('/api/conversations');
    expect(response.status()).toBe(200);
    expect(Array.isArray(await response.json())).toBe(true);
  });
});

test('답변이 끝나면 페이지 데이터를 새로고침 없이 다시 받는다', async ({ page }) => {
  await page.goto('/diary');
  await expect(page.getByText(facts.diary)).toBeVisible();
  // 전체 새로고침이 일어나면 이 표시가 사라진다.
  await page.evaluate(() => ((window as unknown as { e2eMarker: boolean }).e2eMarker = true));

  const added = `턴 뒤에 보일 일기 ${Date.now()}`;
  await insertDiary(added, `${facts.month}-01`);
  await expect(page.getByText(added)).toHaveCount(0); // 아직 다시 그리지 않았다

  await ask(page, '아무 말');
  await expect(panelOf(page).getByText('(fake) 아무 말')).toBeVisible();
  await waitForTurnEnd(page);
  await expect(page.getByText(added)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { e2eMarker?: boolean }).e2eMarker)).toBe(true);
});

test('답변 중에 패널을 닫아도 답변은 끝까지 온다', async ({ page }) => {
  const stamp = Date.now();
  const words = Array.from({ length: 80 }, (_, index) => `낱말${index + 1}`);
  const question = `긴 답변 ${stamp} ${words.join(' ')}`;
  const title = Array.from(question).slice(0, 40).join('');
  await page.goto('/');
  await ask(page, question);

  const panel = panelOf(page);
  // 답이 흐르기 시작했지만 끝나지 않았을 때 닫는다(80낱말 × 40ms ≈ 3초).
  await expect(panel.getByText(`(fake) 긴 답변 ${stamp}`)).toBeVisible();
  await expect(panel.getByText('낱말80', { exact: false })).toHaveCount(1); // 질문 말풍선에만 있다
  // 닫기를 누른 그 순간의 패널 글을 남긴다(캡처 단계라 닫는 처리보다 먼저 돈다).
  await page.evaluate(() => {
    document.addEventListener(
      'click',
      (event) => {
        if (!(event.target as Element).closest('button[aria-label="닫기"]')) return;
        const text = document.querySelector('aside[aria-label="비서와 대화"]')?.textContent ?? '';
        (window as unknown as { e2eTextAtClose: string }).e2eTextAtClose = text;
      },
      { capture: true },
    );
  });
  await panel.getByRole('button', { name: '닫기' }).click();
  await expect(panel).toBeHidden();
  // 닫는 순간 답은 아직 흐르는 중이었다: 답이 시작됐고, 마지막 낱말은 질문 말풍선에만 있다.
  const atClose = await page.evaluate(() => (window as unknown as { e2eTextAtClose?: string }).e2eTextAtClose ?? '');
  expect(atClose).toContain(`(fake) 긴 답변 ${stamp}`);
  expect(atClose.split('낱말80').length - 1, '닫을 때 답이 이미 끝나 있었다').toBe(1);

  // 턴이 끝나면 사이드바 목록이 다시 그려진다. 그 대화를 누르면 같은 패널이 다시 열린다.
  const item = page.getByRole('button', { name: title, exact: true });
  await expect(item).toBeVisible({ timeout: 30_000 });
  await item.click();
  await expect(panel).toBeVisible();
  await expect(panel.getByText(`(fake) ${question}`, { exact: true })).toBeVisible();
  await expect(panel.getByText('끊긴 답변')).toHaveCount(0);
  await expect(panel.getByText('답변이 끝까지 작성되지 않았습니다.')).toHaveCount(0);

  // 저장된 턴도 끝까지 있다: 새로 불러와도 같다.
  await page.reload();
  await page.getByRole('button', { name: title, exact: true }).click();
  await expect(panelOf(page).getByText(`(fake) ${question}`, { exact: true })).toBeVisible();
});

test('Enter는 보내고 Shift+Enter는 줄을 바꾼다', async ({ page }) => {
  // 한글 조합(IME) 중의 Enter는 자동화로 만들 수 없어 여기서 확인하지 않는다.
  await page.goto('/');
  await ask(page, '첫 질문');
  await waitForTurnEnd(page);

  const panel = panelOf(page);
  const textarea = panel.getByRole('textbox', { name: '메시지' });
  await textarea.click();
  await page.keyboard.type('첫 줄');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('둘째 줄');
  await expect(textarea).toHaveValue('첫 줄\n둘째 줄');
  await expect(panel.getByText('(fake) 첫 줄')).toHaveCount(0);

  await page.keyboard.press('Enter');
  await expect(textarea).toHaveValue('');
  await expect(panel.getByText('(fake) 첫 줄\n둘째 줄')).toBeVisible();
  await waitForTurnEnd(page);
});

test('지출과 운동 차트가 막대를 그린다', async ({ page }) => {
  for (const [path, label] of [
    [`/spending?month=${facts.month}`, '카테고리별 지출 막대 그래프'],
    ['/workouts', '월별 운동 횟수 누적 막대 그래프'],
  ] as const) {
    await page.goto(path);
    const chart = page.getByRole('img', { name: label });
    const bars = chart.locator('svg .recharts-bar-rectangle path');
    // 막대는 애니메이션으로 자라며 다시 그려진다: 크기가 있는 막대가 2개 이상이 될 때까지 기다린다.
    await expect
      .poll(() =>
        bars.evaluateAll(
          (paths) =>
            paths.filter((path) => {
              const { width, height } = path.getBoundingClientRect();
              return width > 0 && height > 0;
            }).length,
        ),
      )
      .toBeGreaterThanOrEqual(2);
  }
});

test('답변 중에 필터를 제출해도 답이 끝까지 온다', async ({ page }) => {
  const stamp = Date.now();
  const words = Array.from({ length: 80 }, (_, index) => `낱말${index + 1}`);
  const question = `필터 중 답변 ${stamp} ${words.join(' ')}`;
  await page.goto(`/spending?month=${facts.month}`);
  await expect(page.getByText(facts.monthTotal, { exact: true }).first()).toBeVisible();
  // 문서를 다시 불러오면 이 표시가 사라진다.
  await page.evaluate(() => ((window as unknown as { e2eMarker: boolean }).e2eMarker = true));

  await ask(page, question);
  const panel = panelOf(page);
  await expect(panel.getByText(`(fake) 필터 중 답변 ${stamp}`)).toBeVisible();
  await expect(panel.getByText('낱말80', { exact: false })).toHaveCount(1); // 아직 답이 끝나지 않았다

  const search = page.getByRole('search');
  await search.getByLabel('가맹점').fill('스타벅스');
  await search.getByRole('button', { name: '검색' }).click();
  await expect(page).toHaveURL((url) => url.pathname === '/spending' && url.searchParams.get('text') === '스타벅스');
  // 거래 내역 표만 걸러진다(많이 쓴 가맹점 표는 이 달 전체라 그대로다).
  const transactions = page.locator('[data-slot="card"]', { has: page.getByText('거래 내역', { exact: true }) });
  await expect(transactions.getByRole('cell', { name: '이마트' })).toHaveCount(0);
  await expect(transactions.getByRole('cell', { name: /^스타벅스/ })).toHaveCount(2);
  expect(await page.evaluate(() => (window as unknown as { e2eMarker?: boolean }).e2eMarker)).toBe(true);

  await expect(panel.getByText(`(fake) ${question}`, { exact: true })).toBeVisible({ timeout: 30_000 });
  await waitForTurnEnd(page);
  await expect(panel.getByText('끊긴 답변')).toHaveCount(0);
  await expect(panel.getByText('답변이 끝까지 작성되지 않았습니다.')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { e2eMarker?: boolean }).e2eMarker)).toBe(true);
});

test('아래 입력에 붙여 넣은 여러 줄이 줄바꿈 그대로 간다', async ({ page }) => {
  const lines = [`카드 명세 ${Date.now()}`, '12/01 이마트 58,300', '12/02 스타벅스 4,500'];
  const text = lines.join('\n');
  await page.goto('/');
  const input = page.getByRole('textbox', { name: '비서에게 묻기' });
  await input.click();
  // 붙여 넣기처럼 한 번에 넣는다(줄마다 Enter를 누르지 않는다).
  await page.keyboard.insertText(text);
  await expect(input).toHaveValue(text);
  await input.press('Enter');

  const panel = panelOf(page);
  const bubble = panel.locator('p.self-end', { hasText: lines[0] });
  await expect(bubble).toBeVisible();
  expect(await bubble.evaluate((element) => element.textContent)).toBe(text);
  // 화면에서도 세 줄이다(whitespace-pre-wrap).
  expect(await bubble.evaluate((element) => (element as HTMLElement).innerText.split('\n'))).toEqual(lines);
  await expect(panel.getByText(`(fake) ${lines[0]}`)).toBeVisible();
  await waitForTurnEnd(page);
});

test('페이지와 /api/*의 보안 헤더와 캐시 지시', async ({ page }) => {
  const response = await page.goto('/');
  expect(response).not.toBeNull();
  const security = {
    'x-frame-options': 'DENY',
    'content-security-policy': "frame-ancestors 'none'",
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'same-origin',
  };
  expect(await response!.allHeaders()).toMatchObject(security);

  const api = await page.request.get('/api/conversations');
  expect(api.status()).toBe(200);
  expect(api.headers()).toMatchObject({ ...security, 'cache-control': 'no-store' });
});

test('로그아웃하면 /login으로 가고 쿠키가 없으며 뒤로 가도 데이터가 보이지 않는다', async ({ page, context }) => {
  await page.goto('/');
  await expect(page.getByText(facts.monthTotal, { exact: true })).toBeVisible();

  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page).toHaveURL(`${APP_URL}/login`);
  await expect(page.getByRole('button', { name: '로그인' })).toBeVisible();
  expect((await context.cookies()).map((cookie) => cookie.name)).not.toContain('ac_session');

  await page.goBack();
  await expect(page).toHaveURL(`${APP_URL}/login`);
  await expect(page.getByRole('button', { name: '로그인' })).toBeVisible();
  await expect(page.getByText(facts.monthTotal, { exact: true })).toHaveCount(0);
});

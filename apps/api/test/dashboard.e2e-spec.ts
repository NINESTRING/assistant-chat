import { DiaryService } from '../src/diary/diary.service.js';
import { SchedulesService } from '../src/schedules/schedules.service.js';
import { SpendingService } from '../src/spending/spending.service.js';
import { WorkoutsService } from '../src/workouts/workouts.service.js';
import { startTestApp, type TestApp } from './support/app.js';

type Headers = Record<string, string>;

const NINE = [
  '/spending/summary?month=2026-11',
  '/spending/compare?month=2026-11',
  '/spending/transactions',
  '/spending/recurring',
  '/diary',
  '/workouts',
  '/workouts/summary',
  '/workouts/records',
  '/schedules',
];

describe.skipIf(!process.env.TEST_DATABASE_URL)('대시보드 조회 API (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  const get = (path: string, headers: Headers = {}) => t.app.inject({ method: 'GET', url: path, headers });
  const getAs = async (sub: string, path: string) => get(path, await t.as(sub));
  const FUTURE = new Date(Date.UTC(2030, 5, 10, 5, 0)); // 2030-06-10T14:00 KST

  describe('데이터가 없는 주인', () => {
    it('지출 요약은 0과 빈 배열이다', async () => {
      const res = await getAs('empty-1', '/spending/summary?month=2026-11');
      expect(res.statusCode).toBe(200);
      expect(res.json()).toEqual({ month: '2026-11', total: 0, count: 0, byCategory: [], topMerchants: [] });
    });

    it('지출 비교는 0과 빈 배열이다', async () => {
      const res = await getAs('empty-2', '/spending/compare?month=2026-11');
      expect(res.json()).toEqual({
        month: '2026-11',
        baseMonth: '2026-10',
        total: 0,
        baseTotal: 0,
        difference: 0,
        categories: [],
      });
    });

    it('반복 결제, 일기, 운동, 일정은 빈 값이다', async () => {
      const sub = 'empty-3';
      expect((await getAs(sub, '/spending/recurring')).json()).toEqual({ from: null, through: null, recurring: [] });
      expect((await getAs(sub, '/spending/transactions')).json()).toEqual([]);
      expect((await getAs(sub, '/diary')).json()).toEqual([]);
      expect((await getAs(sub, '/workouts')).json()).toEqual([]);
      expect((await getAs(sub, '/workouts/summary?from=2026-11-01&to=2026-11-30')).json()).toEqual({
        from: '2026-11-01',
        to: '2026-11-30',
        byKind: [],
        running: null,
        byMonth: [],
      });
      expect((await getAs(sub, '/schedules')).json()).toEqual({ schedules: [] });
      const records = (await getAs(sub, '/workouts/records')).json();
      expect(records).toHaveLength(4);
      expect(records.every((r: { record: unknown }) => r.record === null)).toBe(true);
    });

    it.each(NINE.concat('/workouts/summary?from=2026-11-01&to=2026-11-30'))('%s는 200이다', async (path) => {
      expect((await getAs('empty-4', path)).statusCode).toBe(200);
    });
  });

  describe('잘못된 쿼리는 400', () => {
    it.each([
      '/spending/summary',
      '/spending/summary?month=2026-13',
      '/spending/summary?month=202611',
      '/spending/compare',
      '/spending/compare?month=2026-11&baseMonth=2026-00',
      '/spending/transactions?limit=abc',
      '/spending/transactions?limit=0',
      '/spending/transactions?limit=201',
      '/spending/transactions?limit=1.5',
      '/spending/transactions?from=2026-11-31',
      '/spending/transactions?from=2026-11-10&to=2026-11-01',
      '/spending/transactions?category=없는카테고리',
      '/spending/recurring?months=3&minMonths=5',
      '/spending/recurring?months=2',
      '/spending/recurring?through=2026-13',
      '/diary?keywords=',
      '/diary?from=2026-11-10&to=2026-11-01',
      '/diary?limit=101',
      '/workouts?kind=swimming',
      '/workouts?from=2026-11-10&to=2026-11-01',
      '/workouts?limit=0',
      '/workouts/summary?from=2026-11-10&to=2026-11-01',
      '/schedules?from=2026-11-01',
      '/schedules?from=2030-06-10T14:00&to=2030-06-10T13:00',
      '/schedules?limit=201',
    ])('%s', async (path) => {
      const res = await getAs('invalid', path);
      expect(res.statusCode).toBe(400);
      expect(res.json().message).toBeTruthy();
    });
  });

  it('토큰이 없으면 모든 경로가 401', async () => {
    for (const path of NINE) {
      expect((await get(path)).statusCode, path).toBe(401);
    }
  });

  it('쿼리의 owner는 무시되고 토큰의 주인만 보인다', async () => {
    await t.app.get(DiaryService).write('q-b', { date: '2026-11-02', content: '남의 일기', tags: [] });
    const res = await getAs('q-a', '/diary?owner=q-b&ownerId=q-b');
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([]);
  });

  it('다른 주인의 데이터는 보이지 않는다', async () => {
    const spending = t.app.get(SpendingService);
    const diary = t.app.get(DiaryService);
    const workouts = t.app.get(WorkoutsService);
    const schedules = t.app.get(SchedulesService);
    await spending.import('iso-a', [
      { date: '2026-11-03', merchant: '에이마트', amount: 12000, category: '생활' },
      { date: '2026-11-04', merchant: '에이식당', amount: 8000, category: '식비' },
    ]);
    await diary.write('iso-a', { date: '2026-11-03', content: '에이 일기', tags: ['에이'] });
    await workouts.log('iso-a', { kind: 'running', date: '2026-11-03', distanceM: 5000, durationS: 1500 });
    await schedules.add('iso-a', { title: '에이 일정', startsAt: FUTURE });
    await spending.import('iso-b', [{ date: '2026-11-03', merchant: '비마트', amount: 99000, category: '생활' }]);
    await diary.write('iso-b', { date: '2026-11-03', content: '비 일기', tags: ['비'] });
    await workouts.log('iso-b', { kind: 'running', date: '2026-11-03', distanceM: 10000, durationS: 3000, memo: '비 메모' });
    await schedules.add('iso-b', { title: '비 일정', startsAt: FUTURE });

    const seen = await Promise.all(NINE.map(async (path) => (await getAs('iso-a', path)).body));
    const all = seen.join('\n');
    expect(all).toContain('에이마트');
    expect(all).toContain('에이 일기');
    expect(all).toContain('에이 일정');
    for (const secret of ['비마트', '비 일기', '비 일정', '비 메모', '99000']) {
      expect(all).not.toContain(secret);
    }
  });

  describe('지출', () => {
    it('summary는 합계, 카테고리, 가맹점을 돌려준다', async () => {
      await t.app.get(SpendingService).import('sp-1', [
        { date: '2026-11-03', merchant: '스타벅스 강남점', amount: 4500, category: '카페·간식' },
        { date: '2026-11-05', merchant: '스타벅스 강남점', amount: 5500, category: '카페·간식' },
        { date: '2026-11-07', merchant: '쿠팡', amount: 20000, category: '쇼핑' },
      ]);
      const res = await getAs('sp-1', '/spending/summary?month=2026-11');
      expect(res.json()).toEqual({
        month: '2026-11',
        total: 30000,
        count: 3,
        byCategory: [
          { category: '쇼핑', total: 20000, count: 1 },
          { category: '카페·간식', total: 10000, count: 2 },
        ],
        topMerchants: [
          { merchant: '쿠팡', total: 20000, count: 1 },
          { merchant: '스타벅스 강남점', total: 10000, count: 2 },
        ],
      });
    });

    it('compare는 baseMonth가 없으면 전월과 비교한다', async () => {
      await t.app.get(SpendingService).import('sp-2', [
        { date: '2026-12-03', merchant: '쿠팡', amount: 7000, category: '쇼핑' },
        { date: '2027-01-03', merchant: '쿠팡', amount: 10000, category: '쇼핑' },
      ]);
      const body = (await getAs('sp-2', '/spending/compare?month=2027-01')).json();
      expect(body.baseMonth).toBe('2026-12');
      expect(body).toMatchObject({ month: '2027-01', total: 10000, baseTotal: 7000, difference: 3000 });
      expect(body.categories).toEqual([{ category: '쇼핑', total: 10000, baseTotal: 7000, difference: 3000 }]);
      const explicit = (await getAs('sp-2', '/spending/compare?month=2027-01&baseMonth=2026-11')).json();
      expect(explicit).toMatchObject({ baseMonth: '2026-11', baseTotal: 0 });
    });

    it('transactions는 필터와 limit을 적용하고 최신순이다', async () => {
      await t.app.get(SpendingService).import('sp-3', [
        { date: '2026-11-03', merchant: '스타벅스 강남점', amount: 4500, category: '카페·간식' },
        { date: '2026-11-09', merchant: '쿠팡', amount: 20000, category: '쇼핑' },
        { date: '2026-11-20', merchant: '스타벅스 역삼점', amount: 5000, category: '카페·간식' },
      ]);
      const all = (await getAs('sp-3', '/spending/transactions')).json();
      expect(all.map((r: { date: string }) => r.date)).toEqual(['2026-11-20', '2026-11-09', '2026-11-03']);
      expect(all[0]).toEqual({
        id: expect.any(Number),
        date: '2026-11-20',
        merchant: '스타벅스 역삼점',
        amount: 5000,
        category: '카페·간식',
        card: null,
        memo: null,
      });
      const text = (await getAs('sp-3', `/spending/transactions?text=${encodeURIComponent('스타벅스')}`)).json();
      expect(text).toHaveLength(2);
      const cat = (await getAs('sp-3', `/spending/transactions?category=${encodeURIComponent('쇼핑')}`)).json();
      expect(cat.map((r: { merchant: string }) => r.merchant)).toEqual(['쿠팡']);
      const range = (await getAs('sp-3', '/spending/transactions?from=2026-11-04&to=2026-11-10')).json();
      expect(range).toHaveLength(1);
      expect((await getAs('sp-3', '/spending/transactions?limit=2')).json()).toHaveLength(2);
    });

    it('recurring은 months, through, minMonths를 따른다', async () => {
      const rows = ['2026-09-05', '2026-10-05', '2026-11-05'].map((date) => ({
        date,
        merchant: '넷플릭스',
        amount: 17000,
        category: '구독' as const,
      }));
      await t.app.get(SpendingService).import('sp-4', rows);
      const body = (await getAs('sp-4', '/spending/recurring?months=3&minMonths=3')).json();
      expect(body).toEqual({
        from: '2026-09',
        through: '2026-11',
        recurring: [
          {
            merchant: '넷플릭스',
            category: '구독',
            amount: 17000,
            months: ['2026-09', '2026-10', '2026-11'],
            lastChargedOn: '2026-11-05',
          },
        ],
      });
      const narrow = (await getAs('sp-4', '/spending/recurring?months=3&minMonths=3&through=2026-10')).json();
      expect(narrow).toMatchObject({ through: '2026-10', recurring: [] });
    });
  });

  describe('일기', () => {
    it('쉼표로 나눈 키워드 중 하나만 맞아도 찾는다', async () => {
      const diary = t.app.get(DiaryService);
      await diary.write('di-1', { date: '2026-11-02', content: '미용실에 갔다', tags: ['미용실'] });
      await diary.write('di-1', { date: '2026-11-03', content: '머리를 잘랐다', tags: [] });
      await diary.write('di-1', { date: '2026-11-04', content: '영화를 봤다', tags: ['영화'] });
      const q = encodeURIComponent('미용실, 머리');
      const body = (await getAs('di-1', `/diary?keywords=${q}`)).json();
      expect(body).toEqual([
        { id: expect.any(Number), date: '2026-11-03', content: '머리를 잘랐다', tags: [] },
        { id: expect.any(Number), date: '2026-11-02', content: '미용실에 갔다', tags: ['미용실'] },
      ]);
      expect((await getAs('di-1', '/diary')).json()).toHaveLength(3);
      expect((await getAs('di-1', '/diary?from=2026-11-04&to=2026-11-04&limit=5')).json()).toHaveLength(1);
    });
  });

  describe('운동', () => {
    it('list, summary, records는 서비스 값을 돌려준다', async () => {
      const w = t.app.get(WorkoutsService);
      await w.log('wo-1', { kind: 'running', date: '2026-11-03', distanceM: 5000, durationS: 1500 });
      await w.log('wo-1', { kind: 'yoga', date: '2026-11-04', durationS: 3600 });
      const list = (await getAs('wo-1', '/workouts')).json();
      expect(list[1]).toEqual({
        id: expect.any(Number),
        date: '2026-11-03',
        kind: 'running',
        distanceM: 5000,
        durationS: 1500,
        memo: null,
        duration: '25:00',
        pace: expect.any(String),
      });
      expect((await getAs('wo-1', '/workouts?kind=yoga')).json()).toHaveLength(1);
      const summary = (await getAs('wo-1', '/workouts/summary')).json();
      expect(summary).toMatchObject({ from: null, to: null, running: { count: 1, totalDistanceM: 5000 } });
      expect(summary.byKind.map((k: { kind: string }) => k.kind)).toEqual(['running', 'yoga']);
      expect(summary.byMonth).toEqual([
        { month: '2026-11', kind: 'running', count: 1 },
        { month: '2026-11', kind: 'yoga', count: 1 },
      ]);
      const records = (await getAs('wo-1', '/workouts/records')).json();
      expect(records[0]).toMatchObject({ distance: '5K', meters: 5000, record: { kind: 'running', distanceM: 5000 } });
      expect(records[1]).toEqual({ distance: '10K', meters: 10000, record: null });
    });
  });

  describe('일정', () => {
    it('schedules는 Tool과 같은 모양을 돌려준다', async () => {
      await t.app.get(SchedulesService).add('sc-1', { title: '진료', startsAt: FUTURE, place: '강남역' });
      const res = await getAs('sc-1', '/schedules');
      expect(res.json()).toEqual({
        schedules: [
          {
            id: expect.any(Number),
            title: '진료',
            startsAt: '2030-06-10T14:00',
            place: '강남역',
            memo: null,
            reminders: { dayBefore: 'pending', hourBefore: 'pending' },
          },
        ],
      });
    });

    it('from과 to는 한국 시간으로 해석한다', async () => {
      await t.app.get(SchedulesService).add('sc-2', { title: '진료', startsAt: FUTURE });
      const hit = (await getAs('sc-2', '/schedules?from=2030-06-10T14:00&to=2030-06-10T14:00')).json();
      expect(hit.schedules).toHaveLength(1);
      // 05:00 UTC is 14:00 KST: reading the bound as UTC would let 2030-06-10T06:00 pass.
      const miss = (await getAs('sc-2', '/schedules?from=2030-06-10T14:01')).json();
      expect(miss.schedules).toHaveLength(0);
      const before = (await getAs('sc-2', '/schedules?to=2030-06-10T13:59')).json();
      expect(before.schedules).toHaveLength(0);
    });
  });
});

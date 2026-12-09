import pg from 'pg';
import { assertTestDatabase } from '../../../api/src/database/local-only';
import { kstMonth, monthRange, previousMonth } from '../../src/lib/kst';
import { DATABASE_URL, OWNER } from './stack-config';

// 시드와 정리. 테이블을 비우지 않는다(API의 e2e 스위트가 같은 DB를 쓴다): OWNER의 행만 넣고 지운다.

async function withDb<T>(run: (client: pg.Client) => Promise<T>): Promise<T> {
  // 연결하기 전에 매번 확인한다: 이 파일을 다른 곳에서 불러도 _test가 아닌 DB에는 닿지 않는다.
  assertTestDatabase(DATABASE_URL);
  const client = new pg.Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return await run(client);
  } finally {
    await client.end();
  }
}

/** 지금(한국 시간) 기준으로 계산한 시드의 날짜와 화면에 보일 값. 테스트가 같은 값으로 확인한다. */
export function seedFacts(now: Date = new Date()) {
  const month = kstMonth(now);
  const lastMonth = previousMonth(month);
  return {
    month,
    lastMonth,
    /** 이 달의 지출 합계: 58,300 + 17,000 + 4,500 - 4,500 */
    monthTotal: '75,300원',
    lastMonthTotal: '21,000원',
    /** 거래가 없는 달 */
    emptyMonth: '2020-01',
    diary: '미용실에 갔다 (e2e 시드)',
    schedule: '치과 진료 (e2e 시드)',
  };
}

export async function seed(now: Date = new Date()): Promise<void> {
  const { month, lastMonth, diary, schedule } = seedFacts(now);
  const first = monthRange(month).from; // 이 달 1일: 오늘보다 늦지 않다
  const lastMonthDay = `${lastMonth}-15`;
  // 열흘 뒤 14:00(한국 시간): 홈 카드와 일정 페이지의 "다가오는 일정"에 든다.
  const soon = new Date(now.getTime() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  await withDb(async (db) => {
    await db.query('begin');
    try {
      const tx = `insert into transactions (owner_id, spent_on, merchant, merchant_key, amount, category, memo, dedupe_key)
                  values ($1, $2, $3, $4, $5, $6, $7, $8)`;
      const rows: [string, string, number, string, string | null][] = [
        [first, '이마트', 58300, '생활', null],
        [first, '넷플릭스', 17000, '구독', null],
        [first, '스타벅스', 4500, '카페·간식', null],
        [first, '스타벅스', -4500, '카페·간식', '취소'],
        [lastMonthDay, '교보문고', 21000, '쇼핑', null],
      ];
      for (const [index, [day, merchant, amount, category, memo]] of rows.entries()) {
        await db.query(tx, [OWNER, day, merchant, merchant, amount, category, memo, `e2e-web-${index}`]);
      }
      await db.query(
        `insert into workouts (owner_id, done_on, kind, distance_m, duration_s, dedupe_key)
         values ($1, $2, 'running', 5000, 1500, 'e2e-web-run'), ($1, $2, 'yoga', null, 3600, 'e2e-web-yoga')`,
        [OWNER, first],
      );
      await db.query(`insert into diary_entries (owner_id, happened_on, content, tags) values ($1, $2, $3, '{e2e}')`, [
        OWNER,
        first,
        diary,
      ]);
      await db.query(`insert into schedules (owner_id, title, starts_at, place) values ($1, $2, $3, '강남역')`, [
        OWNER,
        schedule,
        `${soon}T14:00:00+09:00`,
      ]);
      await db.query('commit');
    } catch (error) {
      await db.query('rollback');
      throw error;
    }
  });
}

/** 테스트 도중에 일기 한 줄을 더한다(페이지를 다시 그렸을 때 보이는지 확인용). */
export async function insertDiary(content: string, day: string): Promise<void> {
  await withDb((db) =>
    db.query(`insert into diary_entries (owner_id, happened_on, content) values ($1, $2, $3)`, [OWNER, day, content]),
  );
}

/** OWNER의 행과 대화(메시지는 cascade)를 지운다. 지운 행 수를 돌려준다. */
export async function cleanup(): Promise<Record<string, number>> {
  return withDb(async (db) => {
    const counts: Record<string, number> = {};
    for (const table of ['transactions', 'merchant_categories', 'workouts', 'diary_entries', 'schedules', 'chat.conversations']) {
      const result = await db.query(`delete from ${table} where owner_id = $1`, [OWNER]);
      counts[table] = result.rowCount ?? 0;
    }
    return counts;
  });
}

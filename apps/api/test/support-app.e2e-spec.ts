import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { conversations } from '../src/database/chat.schema.js';
import { startTestApp, type TestApp } from './support/app.js';

const countConversations = async (t: TestApp) =>
  Number((await t.db.execute<{ n: string }>(sql`SELECT count(*) AS n FROM ${conversations}`)).rows[0].n);

/** startTestApp() itself, against the real PostgreSQL of TEST_DATABASE_URL, before the chat tests rely on it. */
describe.skipIf(!process.env.TEST_DATABASE_URL)('startTestApp (e2e)', () => {
  it('앱을 띄우고, 토큰으로 주인을 정하고, 닫는다', async () => {
    const t = await startTestApp();
    try {
      const live = await fetch(`${t.baseUrl}/health/live`);
      expect(live.status).toBe(200);
      expect(await live.json()).toEqual({ status: 'ok' });

      const me = await fetch(`${t.baseUrl}/me`, { headers: await t.as('user-x') });
      expect(me.status).toBe(200);
      expect(await me.json()).toEqual({ id: 'user-x' });

      expect(await countConversations(t)).toBe(0);
      await t.db.insert(conversations).values({ ownerId: 'user-x', title: '남는 대화' });
      expect(await countConversations(t)).toBe(1);
    } finally {
      await t.close();
    }
    // The pool is closed once, whether or not the Drizzle module closed it on shutdown.
    expect((t.db as unknown as { $client: Pool }).$client.ended).toBe(true);
  });

  it('다시 띄우면 앞의 테스트가 남긴 행이 없다', async () => {
    const t = await startTestApp();
    try {
      expect(await countConversations(t)).toBe(0);
      // A token from this app's issuer, not the first one's.
      const me = await fetch(`${t.baseUrl}/me`, { headers: await t.as('user-y') });
      expect(me.status).toBe(200);
      expect(await me.json()).toEqual({ id: 'user-y' });
    } finally {
      await t.close();
    }
  });
});

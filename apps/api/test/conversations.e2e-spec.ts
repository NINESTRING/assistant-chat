import { startTestApp, type TestApp } from './support/app.js';

interface ConversationBody {
  id: string;
  ownerId: string;
  title: string;
  messages?: unknown[];
}

describe.skipIf(!process.env.TEST_DATABASE_URL)('대화 CRUD (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await startTestApp();
  });
  afterAll(async () => {
    await t.close();
  });

  const call = async (sub: string, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) =>
    t.app.inject({ method, url, headers: await t.as(sub), ...(payload ? { payload } : {}) });

  it('만들고, 목록에 보이고, 읽고, 지운다', async () => {
    const created = await call('crud-owner', 'POST', '/conversations', { title: '첫 대화' });
    expect(created.statusCode).toBe(201);
    const conversation = created.json() as ConversationBody;
    expect(conversation).toMatchObject({ title: '첫 대화', ownerId: 'crud-owner' });

    const list = await call('crud-owner', 'GET', '/conversations');
    expect(list.statusCode).toBe(200);
    expect((list.json() as ConversationBody[]).map((c) => c.id)).toEqual([conversation.id]);

    const read = await call('crud-owner', 'GET', `/conversations/${conversation.id}`);
    expect(read.statusCode).toBe(200);
    expect(read.json()).toMatchObject({ id: conversation.id, title: '첫 대화', messages: [] });

    const removed = await call('crud-owner', 'DELETE', `/conversations/${conversation.id}`);
    expect(removed.statusCode).toBe(204);

    const gone = await call('crud-owner', 'GET', `/conversations/${conversation.id}`);
    expect(gone.statusCode).toBe(404);
  });

  it('제목이 없으면 "새 대화"다', async () => {
    const created = await call('title-owner', 'POST', '/conversations', {});
    expect(created.statusCode).toBe(201);
    expect((created.json() as ConversationBody).title).toBe('새 대화');
  });

  it('제목이 200자를 넘거나 비어 있으면 400이다', async () => {
    expect((await call('title-owner', 'POST', '/conversations', { title: 'a'.repeat(201) })).statusCode).toBe(400);
    expect((await call('title-owner', 'POST', '/conversations', { title: '' })).statusCode).toBe(400);
  });

  it('다른 주인의 대화는 404다', async () => {
    const created = await call('owner-a', 'POST', '/conversations', { title: 'a의 대화' });
    const { id } = created.json() as ConversationBody;

    const read = await call('owner-b', 'GET', `/conversations/${id}`);
    expect(read.statusCode).toBe(404);
    expect(read.json()).toMatchObject({ message: '대화를 찾을 수 없습니다' });
    expect((await call('owner-b', 'DELETE', `/conversations/${id}`)).statusCode).toBe(404);

    const still = await call('owner-a', 'GET', `/conversations/${id}`);
    expect(still.statusCode).toBe(200);
    expect(still.json()).toMatchObject({ id, title: 'a의 대화' });
  });

  it('목록에는 내 대화만 있다', async () => {
    await call('list-a', 'POST', '/conversations', { title: '하나' });
    await call('list-a', 'POST', '/conversations', { title: '둘' });
    await call('list-b', 'POST', '/conversations', { title: 'b의 것' });

    const list = (await call('list-a', 'GET', '/conversations')).json() as ConversationBody[];
    expect(list).toHaveLength(2);
    expect(list.every((c) => c.ownerId === 'list-a')).toBe(true);
  });

  it('id가 uuid가 아니면 400이다', async () => {
    expect((await call('uuid-owner', 'GET', '/conversations/abc')).statusCode).toBe(400);
    expect((await call('uuid-owner', 'DELETE', '/conversations/abc')).statusCode).toBe(400);
  });
});

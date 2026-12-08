import { Injectable } from '@nestjs/common';
import { AgentFunction, AiModule, AiService } from '@nestjs/ai';
import { Test, type TestingModule } from '@nestjs/testing';
import { createFakeModel } from './fake-model.js';

@Injectable()
class StubSchedules {
  calls: unknown[] = [];

  @AgentFunction({ name: 'list-schedules' })
  list(input: unknown) {
    this.calls.push(input);
    return { schedules: [{ id: 1 }, { id: 2 }] };
  }
}

describe('createFakeModel', () => {
  let moduleRef: TestingModule;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AiModule.forRoot({ models: { default: createFakeModel() } })],
      providers: [StubSchedules],
    }).compile();
    await moduleRef.init();
  });

  afterAll(() => moduleRef.close());

  it('"일정"이 있으면 list-schedules를 {}로 부르고 건수를 말한다', async () => {
    const { text } = await moduleRef
      .get(AiService)
      .generateText({ prompt: '이번 주 일정 알려 줘', tools: ['list-schedules'] });
    expect(moduleRef.get(StubSchedules).calls).toEqual([{}]);
    expect(text).toBe('(fake) 일정 2건');
  });

  it('그 밖에는 메시지를 되돌려 준다', async () => {
    const { text } = await moduleRef.get(AiService).generateText({ prompt: '안녕', tools: ['list-schedules'] });
    expect(text).toBe('(fake) 안녕');
  });
});

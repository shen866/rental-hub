import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { businessToday } from '../../common/utils/date.util';
import { ask, ImportModelService } from '../ai';
import { User } from '../identity/entities/user.entity';
import { OperatingScopeService } from '../operating-scope';
import { WorkspaceService } from './workspace.service';
import { AssistantService } from './assistant.service';

jest.mock('../ai', () => ({ ask: jest.fn(), ImportModelService: class {} }));
const decide = jest.mocked(ask);
const businessDay = businessToday();

async function fixture(maxCalls = 3) {
  decide.mockReset();
  const summary = jest.fn().mockResolvedValue({
    businessDay,
    scopeCount: 2,
    roomScopeCount: 2,
    billScopeCount: 1,
    leaseScopeCount: 1,
    vacant: 0,
    rooms: 4,
    collectibleCount: 1,
    collectibleAmount: 12.34,
  });
  const leases = jest.fn().mockResolvedValue({
    businessDay,
    items: [{ checkoutDate: businessDay, endDate: businessDay }],
  });
  const resolve = jest
    .fn()
    .mockResolvedValue({ scopes: [{ permissions: ['*'] }] });
  const active = jest
    .fn()
    .mockResolvedValue({ timeoutSeconds: 10, maxOutputTokens: 1024, maxCalls });
  const module = await Test.createTestingModule({
    providers: [
      AssistantService,
      { provide: ImportModelService, useValue: { active } },
      { provide: WorkspaceService, useValue: { summary, leases } },
      { provide: OperatingScopeService, useValue: { resolve } },
    ],
  }).compile();
  const run = (context?: { tools: string[] }[]) =>
    module
      .get(AssistantService)
      .run(new User(), { type: 'ALL', question: '经营简报', context });
  return { run, summary, leases, resolve };
}

describe('小栖工作台只读查询', () => {
  it('先查空房再查简报，复用快照，按技能顺序展示真实零值，忽略模型断言', async () => {
    const { run, summary, leases } = await fixture();
    decide
      .mockResolvedValueOnce({ tool: 'vacancy' })
      .mockResolvedValueOnce({ skill: 'briefing' })
      .mockResolvedValue({ answer: '全部已收齐' });
    const result = await run();
    expect(result.sources).toEqual(['待收账款', '空房', '今日待办']);
    expect(result.cards).toMatchObject([
      {
        id: 'receivables',
        covered: 1,
        total: 2,
        metrics: [{ value: 1 }, { value: 12.34, unit: '元' }],
      },
      { id: 'vacancy', businessDay, metrics: [{ value: 0 }, { value: 4 }] },
      { id: 'today', status: 'ok', metrics: [{ value: 1 }] },
    ]);
    expect(result.answer).toContain('1/2 栋 · 可收账单 1 笔，共 12.34 元');
    expect(result.answer).toContain('2/2 栋 · 空置 0 间');
    expect(result.answer).toContain('今日到期或退房 1 份');
    expect(result.answer).not.toContain('全部已收齐');
    for (const [, prompt] of decide.mock.calls) {
      expect(prompt).not.toContain(businessDay);
      expect(prompt).not.toMatch(
        /12\.34|覆盖|空置 0|2 家|2 栋|metrics|covered|total/,
      );
    }
    expect(summary).toHaveBeenCalledTimes(1);
    expect(leases).toHaveBeenCalledTimes(1);
  });
  it('单项回答使用服务端标题和数字，模型只能结束本轮', async () => {
    const { run } = await fixture();
    decide
      .mockResolvedValueOnce({ tool: 'vacancy' })
      .mockResolvedValueOnce({ answer: '已经收款' });
    const { answer } = await run();
    expect(answer).toMatch(/已核对空房情况.*空置 0 间/s);
    expect(answer).not.toContain('已经收款');
  });
  it('一次模型调用可跑完整技能，请求之间不共享数据', async () => {
    const { run, summary } = await fixture(1);
    decide.mockResolvedValue({ skill: 'briefing' });
    expect((await run()).sources).toHaveLength(3);
    await run();
    expect(summary).toHaveBeenCalledTimes(2);
    expect(decide).toHaveBeenCalledTimes(2);
  });
  it('追问仅使用主题提示，重新查询最新值，不带入上次结果', async () => {
    const { run, summary } = await fixture(1);
    decide.mockResolvedValue({ tool: 'vacancy' });
    const first = await run();
    expect(first.answer).toContain('空置 0 间');
    summary.mockResolvedValueOnce({
      businessDay,
      scopeCount: 1,
      roomScopeCount: 1,
      vacant: 2,
      rooms: 4,
    });
    const next = await run([{ tools: ['vacancy'] }]);
    expect(next.answer).toContain('空置 2 间');
    expect(decide.mock.calls[1][1]).toContain('"previous":[["空房"]]');
    expect(decide.mock.calls[1][1]).not.toContain('空置 0 间');
  });
  it('后续分页失败只保留独立事实，跨日则拒绝整轮', async () => {
    const { run, leases } = await fixture(1);
    decide.mockResolvedValue({ skill: 'briefing' });
    leases
      .mockResolvedValueOnce({
        businessDay,
        nextCursor: 'next',
        items: [{ endDate: businessDay }],
      })
      .mockRejectedValueOnce(new ServiceUnavailableException());
    const { answer } = await run();
    expect(answer).toContain('空置 0 间');
    expect(answer).toContain('读取不完整');
    expect(answer).not.toContain('今日到期或退房 1 份');
    leases.mockResolvedValueOnce({ businessDay: '2000-01-01', items: [] });
    await expect(run()).rejects.toThrow(ConflictException);
  });
  it('模型异常时仅展示已核验的事实', async () => {
    const { run } = await fixture();
    decide
      .mockResolvedValueOnce({ tool: 'vacancy' })
      .mockRejectedValueOnce(new Error('模型异常'));
    const { answer } = await run();
    expect(answer).toContain('仅返回已查询的项目');
    expect(answer).toContain('空置 0 间');
  });
});

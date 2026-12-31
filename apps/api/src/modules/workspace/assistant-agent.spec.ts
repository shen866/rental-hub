import {
  registerCapabilities,
  runAgent,
  type Observation,
} from './assistant-agent';

function fixture() {
  const read = jest.fn<Promise<Observation>, []>().mockResolvedValue({
    status: 'ok',
    businessDay: '2026-01-01',
    covered: 1,
    total: 1,
    metrics: [{ label: '测试', value: 0, unit: '条' }],
  });
  const tool = {
    id: 'fixture',
    name: '测试',
    usage: '只用于单测',
    permission: 'room:view' as const,
    read,
  };
  const skill = {
    id: 'pair',
    name: '组合',
    usage: '测试组合',
    steps: ['fixture', 'other'],
  };
  const registry = registerCapabilities(
    [tool, { ...tool, id: 'other', permission: 'bill:view' }],
    [skill],
  );
  const decide = jest.fn();
  const verify = jest.fn().mockResolvedValue(undefined);
  const run = () =>
    runAgent({
      registry,
      context: {},
      allowed: (p) => p === 'room:view',
      verify,
      deadline: Date.now() + 1000,
      maxCalls: 3,
      decide,
    });
  return { tool, skill, decide, verify, read, run };
}

describe('助手能力注册和调度', () => {
  it('注册时拒绝重名、空技能、重复步骤和未知引用', () => {
    const { tool, skill } = fixture();
    expect(() => registerCapabilities([tool, tool], [])).toThrow('标识');
    for (const steps of [[], ['fixture', 'fixture'], ['missing']])
      expect(() => registerCapabilities([tool], [{ ...skill, steps }])).toThrow(
        '步骤',
      );
  });
  it('新技能从授权目录发现，受限步骤不可执行，重复选择停止', async () => {
    const { run, decide, read } = fixture();
    decide.mockResolvedValue({ skill: 'pair' });
    const result = await run();
    expect(decide.mock.calls[0][0]).toContain('pair');
    expect(decide.mock.calls[0][0]).not.toContain('other');
    expect(result.stop).toBe('repeat');
    expect(result.findings.map((f) => f.result.status)).toEqual([
      'ok',
      'unavailable',
    ]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(decide).toHaveBeenCalledTimes(2);
  });
  it.each([
    { tool: 'other' },
    { tool: 'toString' },
    { skill: 'fixture' },
    { tool: 'fixture', id: 1 },
    { tool: 'fixture', skill: 'pair' },
  ])('拒绝未授权或无效动作 %j', async (action) => {
    const { run, decide, read } = fixture();
    decide.mockResolvedValue(action);
    expect(await run()).toEqual({ stop: 'invalid', findings: [] });
    expect(read).not.toHaveBeenCalled();
  });
  it('在发送观察前和最终回答前复核权限，变化时不返回旧结果', async () => {
    const { run, decide, verify } = fixture();
    decide
      .mockResolvedValueOnce({ tool: 'fixture' })
      .mockResolvedValue({ answer: '结束' });
    verify.mockRejectedValueOnce(new Error('撤权'));
    await expect(run()).rejects.toThrow('撤权');
    expect(decide).toHaveBeenCalledTimes(1);
    decide.mockResolvedValueOnce({ tool: 'fixture' });
    verify
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('范围改变'));
    await expect(run()).rejects.toThrow('范围改变');
  });
  it('超时停止等待工具，丢弃迟到的结果', async () => {
    jest.useFakeTimers();
    try {
      const { run, decide, read } = fixture();
      decide.mockResolvedValue({ tool: 'fixture' });
      read.mockImplementation(() => new Promise(() => {}));
      const pending = run();
      await jest.advanceTimersByTimeAsync(1000);
      expect(await pending).toEqual({ stop: 'budget', findings: [] });
      expect(read).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

import { DailyBillingJob } from './daily-billing.job';

const today = new Date('2026-11-24T00:00:00Z');

function setup() {
  const steps: string[] = [];
  const step = (name: string) =>
    jest.fn((_date: unknown) => {
      steps.push(name);
      return Promise.resolve({ failedIds: [] as string[] });
    });
  const renew = step('续租');
  const expire = step('租约到期');
  const expireMaster = step('拿房合同到期');
  const bills = step('应收出账');
  const expenses = step('应付出账');
  const completed = new Set<string>();
  const failures = new Map<string, string[]>();
  const db = {
    manager: { query: () => [{ apartmentId: 'a', accessVersion: 0 }] },
    /** 模拟阶段领取与完成，真实锁与重启另由 PostgreSQL 测试。 */
    query: (sql: string, args: unknown[]) => {
      if (sql.includes('generate_series')) return [{ day: args[1] }];
      const key = String(args[1]) + String(args[2]);
      if (sql.includes('RETURNING "failedIds"'))
        return completed.has(key) ? [] : [{ failedIds: failures.get(key) }];
      if (sql.includes('WITH finished')) {
        if (args[4]) completed.add(key);
        else failures.set(key, args[5] as string[]);
        return [{}];
      }
      return completed.has(key) || sql.includes('HAVING') ? [{}] : [];
    },
  };
  const job = new DailyBillingJob(
    {
      expireLeases: expire,
      completeDueHandovers: step('房间交接'),
    } as never,
    { expireMasterLeases: expireMaster } as never,
    { generateCurrentBills: bills } as never,
    { generateExpenses: expenses } as never,
    { autoRenewExpiredLeases: renew } as never,
    db as never,
  );
  return { job, steps, renew, expire, expireMaster, bills, expenses };
}

describe('DailyBillingJob', () => {
  it('合并并发触发，并按同一业务日期先处理到期再出账', async () => {
    const { job, steps, renew, expire, expireMaster, bills, expenses } =
      setup();
    const first = job.run(today);
    expect(job.run(today)).toBe(first);
    await first;
    expect(steps).toEqual([
      '房间交接',
      '续租',
      '租约到期',
      '拿房合同到期',
      '应收出账',
      '应付出账',
    ]);
    expect(bills).toHaveBeenCalledWith(today, undefined);
    for (const stage of [renew, expire, expireMaster]) {
      expect(stage).toHaveBeenCalledWith(today);
    }
    expect(expenses).toHaveBeenCalledWith(today, undefined);
  });

  it('同日第二次只补失败目标，成功后不再重试', async () => {
    const { job, bills, expenses } = setup();
    bills.mockResolvedValueOnce({ failedIds: ['a'] });
    expenses.mockResolvedValueOnce({ failedIds: ['b'] });
    await job.run(today);
    await job.run(today);
    await job.run(today);
    expect(bills).toHaveBeenCalledTimes(2);
    expect(expenses).toHaveBeenCalledTimes(2);
    expect(bills).toHaveBeenLastCalledWith(today, new Set(['a']));
    expect(expenses).toHaveBeenLastCalledWith(today, new Set(['b']));
  });

  it('启动即补跑，关闭等到在途出账完成后再返回', async () => {
    const { job, renew, expenses } = setup();
    let finishRenewal!: () => void;
    renew.mockReturnValueOnce(
      new Promise<{ failedIds: string[] }>((resolve) => {
        finishRenewal = () => resolve({ failedIds: [] });
      }),
    );
    const starting = job.onApplicationBootstrap();
    await new Promise((resolve) => setImmediate(resolve));
    expect(renew).toHaveBeenCalledTimes(1);

    let stopped = false;
    const closing = job.beforeApplicationShutdown().then(() => {
      stopped = true;
    });
    await job.run(today);
    expect(stopped).toBe(false);

    finishRenewal();
    await starting;
    await closing;
    expect(expenses).toHaveBeenCalledTimes(1);
  });

  it('到期失败只阻塞相应出账，当日补跑后补齐缺失阶段', async () => {
    const { job, expire, expireMaster, bills, expenses } = setup();
    expire.mockRejectedValueOnce(new Error('到期更新失败'));
    await job.run(today);
    expect(bills).not.toHaveBeenCalled();
    expect(expenses).toHaveBeenCalledTimes(1);

    await job.run(today);
    await job.run(today);
    expect(bills).toHaveBeenCalledTimes(1);
    expect(expireMaster).toHaveBeenCalledTimes(1);
    expect(expenses).toHaveBeenCalledTimes(1);

    await job.run(new Date('2026-11-25T00:00:00Z'));
    expect(expenses).toHaveBeenCalledTimes(2);
  });
});

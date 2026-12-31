import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { PERMISSIONS } from '../identity/permissions.constants';
import type { User } from '../identity/entities/user.entity';
import type { ScopeSelectionDto } from '../operating-scope';
import type { WorkspaceService } from './workspace.service';
import { registerCapabilities, type Observation } from './assistant-agent';
import type { WorkspaceSummaryDto } from './workspace.dto';

type Context = ReturnType<typeof workspaceContext>;

/** 摘要只在本次提问内共享，租约分页不向模型暴露原始记录。 */
export function workspaceContext(
  workspace: WorkspaceService,
  user: User,
  selection: ScopeSelectionDto,
  businessDay: string,
  deadline: number,
) {
  const query = { ...selection, requireComplete: true };
  let snapshot: ReturnType<WorkspaceService['summary']> | undefined;
  function checkDay(day: string) {
    if (day !== businessDay)
      throw new ConflictException('业务日已变化，请重新提问');
  }
  return {
    async summary() {
      const result = await (snapshot ??= workspace.summary(user, query));
      checkDay(result.businessDay);
      return result;
    },
    async today() {
      let cursor: string | undefined;
      let count = 0;
      do {
        if (Date.now() >= deadline) throw new ServiceUnavailableException();
        const page = await workspace.leases(user, {
          ...query,
          view: 'URGENT',
          limit: 100,
          cursor,
        });
        checkDay(page.businessDay);
        count += page.items.filter(
          (row) =>
            row.checkoutDate === businessDay || row.endDate === businessDay,
        ).length;
        cursor = page.nextCursor;
      } while (cursor);
      return count;
    },
  };
}

type Fact = Extract<Observation, { status: 'ok' }>;
function readSummary(
  coverage: 'billScopeCount' | 'roomScopeCount' | 'leaseScopeCount',
  measure: (
    summary: WorkspaceSummaryDto,
    context: Context,
  ) => Promise<Fact['metrics']> | Fact['metrics'],
) {
  return async (context: Context): Promise<Observation> => {
    try {
      const s = await context.summary();
      const covered = s[coverage];
      if (!covered) return { status: 'unavailable' };
      const metrics = await measure(s, context);
      if (!metrics.length || metrics.some((m) => !Number.isFinite(m.value)))
        return { status: 'failed' };
      return {
        status: 'ok',
        businessDay: s.businessDay,
        covered,
        total: s.scopeCount,
        metrics,
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException)
        return { status: 'incomplete' };
      throw error;
    }
  };
}

export const workspaceCapabilities = registerCapabilities<Context>(
  [
    {
      id: 'receivables',
      name: '待收账款',
      usage: '当前待收笔数和金额，不含逾期分析',
      permission: PERMISSIONS.BILL_VIEW,
      read: readSummary('billScopeCount', (s) => [
        { label: '可收账单', value: s.collectibleCount, unit: '笔' },
        { label: '共', value: s.collectibleAmount, unit: '元' },
      ]),
    },
    {
      id: 'vacancy',
      name: '空房',
      usage: '当前空房数量，不判断可签约性',
      permission: PERMISSIONS.ROOM_VIEW,
      read: readSummary('roomScopeCount', (s) => [
        { label: '空置', value: s.vacant, unit: '间' },
        { label: '共', value: s.rooms, unit: '间' },
      ]),
    },
    {
      id: 'today',
      name: '今日待办',
      usage: '仅今日到期或退房租约数',
      permission: PERMISSIONS.LEASE_VIEW,
      read: readSummary('leaseScopeCount', async (_, context) => [
        { label: '今日到期或退房', value: await context.today(), unit: '份' },
      ]),
    },
  ],
  [
    {
      id: 'briefing',
      name: '经营简报',
      usage: '综合概览，按待收、空房、今日待办顺序展示',
      steps: ['receivables', 'vacancy', 'today'],
    },
  ],
);

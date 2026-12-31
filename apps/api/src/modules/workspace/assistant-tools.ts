import { ServiceUnavailableException } from '@nestjs/common';
import type { User } from '../identity/entities/user.entity';
import type { ScopeSelectionDto } from '../operating-scope';
import type { WorkspaceService } from './workspace.service';

export const tools = {
  receivables: '待收账款',
  vacancy: '空房',
  today: '今日待办',
} as const;
export type Tool = keyof typeof tools;
export const skills = {
  briefing: {
    name: '经营简报',
    instructions:
      '按待收、空房、今日到期或退房的顺序逐项概述，注明各项覆盖范围。无权的项目不做推断。',
    steps: ['receivables', 'vacancy', 'today'],
  },
} as const satisfies Record<
  string,
  { name: string; instructions: string; steps: readonly Tool[] }
>;

/** 参数与权限来自会话和请求，不允许模型指定用户、公寓或查询条件。 */
export function workspaceTools(
  workspace: WorkspaceService,
  user: User,
  selection: ScopeSelectionDto,
) {
  const query = { ...selection, requireComplete: true };
  let snapshot: ReturnType<WorkspaceService['summary']> | undefined;
  return async (tool: Tool) => {
    const s = await (snapshot ??= workspace.summary(user, query));
    const coverage = (n: number) =>
      s.businessDay + ' · ' + n + '/' + s.scopeCount + ' 栋';
    const unavailable = '当前范围无可查看数据';
    if (tool === 'receivables')
      return s.billScopeCount
        ? coverage(s.billScopeCount) +
            ' · 可收账单 ' +
            s.collectibleCount +
            ' 笔，共 ' +
            s.collectibleAmount +
            ' 元'
        : unavailable;
    if (tool === 'vacancy')
      return s.roomScopeCount
        ? coverage(s.roomScopeCount) +
            ' · 空置 ' +
            s.vacant +
            ' 间，共 ' +
            s.rooms +
            ' 间'
        : unavailable;
    if (!s.leaseScopeCount) return unavailable;
    let cursor: string | undefined;
    let count = 0;
    do {
      const page = await workspace.leases(user, {
        ...query,
        view: 'URGENT',
        limit: 100,
        cursor,
      });
      if (page.businessDay !== s.businessDay)
        throw new ServiceUnavailableException('业务日已变化，请重新提问');
      count += page.items.filter(
        (row) =>
          row.checkoutDate === page.businessDay ||
          row.endDate === page.businessDay,
      ).length;
      cursor = page.nextCursor;
    } while (cursor);
    return coverage(s.leaseScopeCount) + ' · 今日到期或退房 ' + count + ' 份';
  };
}

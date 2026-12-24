import {
  meterReadingsControllerList,
  type MeterReadingResponseDto,
} from '@rental-hub/api-client';
import { allPages } from '../../lib/allPages';

function previousMonth(month: string) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 2, 1)).toISOString().slice(0, 7);
}

const meterTypes = ['WATER', 'POWER'] as const;

/** 只比较同租约同表的相邻自然月，累计读数包含换表、回零的衔接量。 */
function monthlyUsage(
  current: MeterReadingResponseDto,
  prior: MeterReadingResponseDto[] | undefined,
) {
  const previous = prior?.find(
    (m) =>
      m.meterType === current.meterType &&
      m.meterCode === current.meterCode &&
      m.leaseId === current.leaseId,
  );
  if (!previous) return null;
  const delta =
    Math.round((current.value + current.usageOffset) * 100) -
    Math.round((previous.value + previous.usageOffset) * 100);
  return delta / 100;
}

/** 先合并当前房间的读数，再按月分页，保留跨页计算用量需要的上月记录。 */
function groupByMonth(readings: MeterReadingResponseDto[]) {
  const latest = new Map<string, string>();
  for (const row of readings) {
    const key = row.meterType + ':' + row.meterCode;
    if (row.month > (latest.get(key) ?? '')) latest.set(key, row.month);
  }
  const groups = Map.groupBy(readings, (m) => m.month.slice(0, 7));
  return Array.from(groups, ([month, items]) => {
    const prior = groups.get(previousMonth(month));
    return {
      month,
      cells: meterTypes.map((type) => ({
        type,
        readings: items
          .filter((m) => m.meterType === type)
          .map((m) => ({
            ...m,
            latest: latest.get(m.meterType + ':' + m.meterCode) === m.month,
            usage: monthlyUsage(m, prior),
          })),
      })),
    };
  });
}

/** 仅查询指定房间的分表，按月合并后由房间记录抽屉筛选和分页。 */
export async function loadReadingMonths(request: RequestInit, roomId: string) {
  const rows = await allPages((page, pageSize) =>
    meterReadingsControllerList(
      { page, pageSize, meterScope: 'ROOM', roomId },
      request,
    ),
  );
  return groupByMonth(rows).sort((a, b) => b.month.localeCompare(a.month));
}
export type ReadingMonth = ReturnType<typeof groupByMonth>[number];

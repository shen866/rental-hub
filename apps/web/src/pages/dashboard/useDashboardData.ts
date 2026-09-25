import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useMemo, useState } from 'react';
import {
  useApartmentsControllerList,
  useBillsControllerList,
  useBillsControllerOverdueSummary,
  useBillsControllerPendingSummary,
  useLedgerControllerOverview,
  useMasterLeasesControllerExpiring,
  useMeterReadingsControllerListTasks,
} from '@rental-hub/api-client';
import type {
  ApartmentPeriodResultDto,
  LedgerOverviewResponseDto,
  Room,
} from '@rental-hub/api-client';
import { MAX_PAGE_SIZE } from '../../constants/pagination';
import { daysUntilBilling } from '../../lib/meter-reading';

/** 即将出账摘要：3 天内出账的待抄任务数 */
export interface UpcomingBillingSummary {
  total: number;
}

/** 房间状态计数 */
export interface RoomStatusCounts {
  occupied: number;
  vacant: number;
  maintenance: number;
  selfUse: number;
}

/** 分公寓统计卡片数据：账期收支利润 + 公寓名称 + 房间状态计数 */
export interface ApartmentCardData {
  apartmentId: string;
  name: string;
  period: string;
  receivable: number;
  payable: number;
  grossProfit: number;
  occupancy: number;
  roomCounts: RoomStatusCounts;
}

/** 按状态统计房间数量（入参为后端已过滤的对外可见房间） */
export function countRoomsByStatus(
  rooms: Pick<Room, 'status'>[],
): RoomStatusCounts {
  const counts: RoomStatusCounts = {
    occupied: 0,
    vacant: 0,
    maintenance: 0,
    selfUse: 0,
  };
  for (const room of rooms) {
    switch (room.status) {
      case 'OCCUPIED':
        counts.occupied += 1;
        break;
      case 'VACANT':
        counts.vacant += 1;
        break;
      case 'MAINTENANCE':
        counts.maintenance += 1;
        break;
      case 'SELF_USE':
        counts.selfUse += 1;
        break;
    }
  }
  return counts;
}

/** 合并单个公寓的账期结果与房间状态计数（无账期数据时按 0 处理） */
function toCardData(
  apartment: { id: string; name: string; rooms?: Room[] },
  period: string,
  row: ApartmentPeriodResultDto | undefined,
): ApartmentCardData {
  return {
    apartmentId: apartment.id,
    name: apartment.name,
    period: row?.period ?? period,
    receivable: row?.receivable ?? 0,
    payable: row?.payable ?? 0,
    grossProfit: row?.grossProfit ?? 0,
    occupancy: row?.occupancy ?? 0,
    roomCounts: countRoomsByStatus(apartment.rooms ?? []),
  };
}

/**
 * 工作台数据源：账期切换 + 台账概览（汇总与逐公寓收支利润）/ 全量公寓
 * （名称与房间状态计数）/ 账单逾期与待收 / 拿房合同到期 / 抄表任务，
 * 统一在此聚合，页面与各区组件只消费派生结果
 */
export function useDashboardData() {
  const [month, setMonth] = useState<Dayjs>(() => dayjs());
  const period = month.format('YYYY-MM');

  // 台账概览：组织级合计（汇总统计）+ 逐公寓明细（分公寓收支利润）
  const overviewQuery = useLedgerControllerOverview({ period });
  const overview: LedgerOverviewResponseDto | null =
    overviewQuery.data?.data ?? null;
  const rows = overview?.rows ?? [];

  // 全量公寓：列表内嵌对外可见房间，用于卡片名称与房间状态计数
  const apartmentsQuery = useApartmentsControllerList({
    pageSize: MAX_PAGE_SIZE,
  });
  const apartmentCards = useMemo<ApartmentCardData[]>(() => {
    const rowByApartment = new Map(rows.map((row) => [row.apartmentId, row]));
    return (apartmentsQuery.data?.data?.items ?? []).map((apartment) =>
      toCardData(apartment, period, rowByApartment.get(apartment.id)),
    );
  }, [apartmentsQuery.data, rows, period]);

  // 逾期汇总
  const overdueQuery = useBillsControllerOverdueSummary();
  const overdueSummary = overdueQuery.data?.data ?? null;

  // 待收汇总（本月待收 / 今日到期）：服务端聚合，替代全量拉账单
  const pendingSummaryQuery = useBillsControllerPendingSummary();
  const pendingSummary = pendingSummaryQuery.data?.data ?? null;
  const dueTodayCount = pendingSummary?.dueTodayCount ?? 0;
  const dueTodayTotal = pendingSummary?.dueTodayAmount ?? 0;

  // 最早逾期账单：列表按「逾期在前、截止日升序」排序，第一条即最早逾期
  const earliestOverdueQuery = useBillsControllerList({
    overdue: true,
    pageSize: 1,
  });
  const earliestOverdue = earliestOverdueQuery.data?.data?.items[0];

  // 拿房合同到期（待办）：未来 30 天内到期 + 已到期仍未处置
  const expiringMasterLeasesQuery = useMasterLeasesControllerExpiring();
  const expiringMasterLeases = useMemo(() => {
    const expiringSoon =
      expiringMasterLeasesQuery.data?.data?.expiringSoon ?? [];
    const expired = expiringMasterLeasesQuery.data?.data?.expired ?? [];
    return { expiringSoon, expired };
  }, [expiringMasterLeasesQuery.data]);

  // 抄表任务（口径同「抄表任务」页，含未来 3 天内出账的任务）。接口需 bill:view 权限，
  // 失败（如 403）时静默降级：tasks 为空，抄表相关待办自动隐藏
  const meterTasksQuery = useMeterReadingsControllerListTasks(
    { pageSize: MAX_PAGE_SIZE, upcomingDays: 3 },
    { query: { retry: false, meta: { silentError: true } } },
  );
  const meterTasks = useMemo(
    () => meterTasksQuery.data?.data?.items ?? [],
    [meterTasksQuery.data],
  );

  // 待处理抄表任务：出账日已到或已逾期（未到期任务不计入，避免长期堆积）
  const meterTodoCount = meterTasks.filter(
    (task) => (daysUntilBilling(task.billingDate) ?? 0) <= 0,
  ).length;

  // 即将出账摘要：未来 3 天内出账、尚待抄录的任务数（无则返回 null）
  const upcomingSummary = useMemo<UpcomingBillingSummary | null>(() => {
    const total = meterTasks.filter((task) => {
      const days = daysUntilBilling(task.billingDate);
      return days !== null && days > 0 && days <= 3;
    }).length;
    return total > 0 ? { total } : null;
  }, [meterTasks]);

  return {
    month,
    setMonth,
    period,
    overviewQuery,
    overview,
    apartmentCards,
    apartmentsLoading: apartmentsQuery.isLoading,
    overdueSummary,
    earliestOverdue,
    dueTodayCount,
    dueTodayTotal,
    expiringMasterLeases,
    meterTodoCount,
    upcomingSummary,
  };
}

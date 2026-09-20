import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useMemo, useState } from 'react';
import {
  useApartmentsControllerListOptions,
  useBillsControllerList,
  useBillsControllerOverdueSummary,
  useBillsControllerPendingSummary,
  useLedgerControllerOverview,
  useMasterLeasesControllerExpiring,
  useMeterReadingsControllerListRooms,
  usePaymentsControllerList,
} from '@rental-hub/api-client';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import {
  DICTIONARY_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from '../../constants/pagination';
import { withinBillingWindow } from '../../lib/meter-reading';

/** 即将出账摘要：3 天内待出账房间的读数齐备情况 */
export interface UpcomingBillingSummary {
  total: number;
  ready: number;
  pending: number;
}

/**
 * 工作台数据源：账期切换 + 台账概览 / 账单逾期与待收 / 拿房合同到期 /
 * 抄表任务 / 本月实收，统一在此聚合，页面与横幅组件只消费派生结果
 */
export function useDashboardData() {
  const [month, setMonth] = useState<Dayjs>(() => dayjs());
  const period = month.format('YYYY-MM');

  // 台账概览（含逐公寓明细）
  const overviewQuery = useLedgerControllerOverview({ period });
  const overview: LedgerOverviewResponseDto | null =
    overviewQuery.data?.data ?? null;
  const rows = overview?.rows ?? [];

  // 公寓 id → 名称（明细表 / 抽屉展示用）
  const apartmentsQuery = useApartmentsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const apartmentNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const apartment of apartmentsQuery.data?.data?.items ?? []) {
      map.set(apartment.id, apartment.name);
    }
    return map;
  }, [apartmentsQuery.data]);

  // 逾期汇总
  const overdueQuery = useBillsControllerOverdueSummary();
  const overdueSummary = overdueQuery.data?.data ?? null;

  // 待收汇总（本月待收 / 今日到期）：服务端聚合，替代全量拉账单
  const pendingSummaryQuery = useBillsControllerPendingSummary();
  const pendingSummary = pendingSummaryQuery.data?.data ?? null;
  const pendingTotal = pendingSummary?.pendingAmount ?? 0;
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

  // 抄表任务全量（口径同「抄表任务」页）。接口需 bill:view 权限，
  // 失败（如 403）时静默降级：rooms 为空，抄表相关待办自动隐藏
  const meterRoomsQuery = useMeterReadingsControllerListRooms(
    { pageSize: MAX_PAGE_SIZE },
    { query: { retry: false, meta: { silentError: true } } },
  );
  const meterRooms = useMemo(
    () => meterRoomsQuery.data?.data?.items ?? [],
    [meterRoomsQuery.data],
  );

  // 本月待抄表：非「本月已抄」即本月尚无齐全读数的房间
  const meterTodoCount = meterRooms.filter(
    (room) => room.readingStatus !== 'READ',
  ).length;

  // 即将出账摘要：3 天内待出账房间的读数齐备情况（无房间则返回 null）
  const upcomingSummary = useMemo<UpcomingBillingSummary | null>(() => {
    const upcoming = meterRooms.filter((room) =>
      withinBillingWindow(room.nextBillingDate, 3),
    );
    if (upcoming.length === 0) return null;
    const ready = upcoming.filter((room) => room.readingsReady).length;
    return {
      total: upcoming.length,
      ready,
      pending: upcoming.length - ready,
    };
  }, [meterRooms]);

  // 本月已收：按收款记录的实收时间归集（含押金实收）
  const paymentsQuery = usePaymentsControllerList({ pageSize: 1000 });
  const monthCollected = useMemo(() => {
    const start = month.startOf('month');
    const end = month.endOf('month');
    return (paymentsQuery.data?.data?.items ?? []).reduce((sum, payment) => {
      const paidAt = payment.paidAt ? dayjs(payment.paidAt) : null;
      return paidAt && !paidAt.isBefore(start) && !paidAt.isAfter(end, 'day')
        ? sum + (payment.amount ?? 0)
        : sum;
    }, 0);
  }, [paymentsQuery.data, month]);

  return {
    month,
    setMonth,
    period,
    overviewQuery,
    overview,
    rows,
    apartmentNames,
    overdueSummary,
    earliestOverdue,
    pendingTotal,
    dueTodayCount,
    dueTodayTotal,
    expiringMasterLeases,
    meterTodoCount,
    upcomingSummary,
    monthCollected,
  };
}

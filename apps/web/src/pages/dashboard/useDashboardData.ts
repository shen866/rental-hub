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
  useMeterReadingsControllerListTasks,
  usePaymentsControllerList,
} from '@rental-hub/api-client';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import {
  DICTIONARY_PAGE_SIZE,
  MAX_PAGE_SIZE,
} from '../../constants/pagination';
import { daysUntilBilling } from '../../lib/meter-reading';

/** 即将出账摘要：3 天内出账的待抄任务数 */
export interface UpcomingBillingSummary {
  total: number;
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

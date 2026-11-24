import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useMemo, useState } from 'react';
import {
  useApartmentsControllerListOptions,
  useBillsControllerList,
  useBillsControllerOverdueSummary,
  useBillsControllerPendingSummary,
  useLedgerControllerOverview,
  usePaymentsControllerList,
  useRemindersControllerList,
} from '@rental-hub/api-client';
import type { LedgerOverviewResponseDto } from '@rental-hub/api-client';
import { DICTIONARY_PAGE_SIZE } from '../../constants/pagination';
/**
 * 工作台数据源：经营月份切换 + 台账概览 / 账单逾期与待收 / 拿房合同到期 /
 * 业务待办 / 本月实收，统一在此聚合，页面与横幅组件只消费派生结果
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

  // 最早逾期账单：列表按「逾期在前、截止日升序」排序，第一条即最早逾期
  const earliestOverdueQuery = useBillsControllerList({
    overdue: true,
    pageSize: 1,
  });
  const earliestOverdue = earliestOverdueQuery.data?.data?.items[0];

  // 本月已收：按收款记录的实收时间归集（含押金实收）
  const paymentsQuery = usePaymentsControllerList({
    paidFrom: month.startOf('month').format('YYYY-MM-DD'),
    paidTo: month.endOf('month').format('YYYY-MM-DD'),
    pageSize: 1000,
  });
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
  const remindersQuery = useRemindersControllerList();
  const reminders = useMemo(
    () => remindersQuery.data?.data ?? [],
    [remindersQuery.data],
  );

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
    monthCollected,
    reminders,
  };
}

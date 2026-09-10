import { useEffect, useMemo, useState } from 'react';
import { App } from 'antd';
import dayjs from 'dayjs';
import { useSearchParams } from 'react-router-dom';
import { BillStatus, type Bill } from '@rental-hub/api-client';
import {
  isOverdueBill,
  isUnsettled,
  isUnverifiedBill,
  overdueDays,
} from '../lib/bill';

export type BillSegment = 'all' | 'overdue' | 'unpaid' | 'unverified' | 'paid';
export type BillViewMode = 'bill' | 'room';

/** 分段筛选按钮文案（原型风格：全部 / 仅看逾期 / 待收 / 待核实 / 已结清） */
export const BILL_SEGMENT_LABELS: Record<BillSegment, string> = {
  all: '全部',
  overdue: '仅看逾期',
  unpaid: '待收',
  unverified: '待核实',
  paid: '已结清',
};

/**
 * 账单列表筛选：分段状态 / 视图模式 / 公寓 / 租约 / 关键词 / 仅看逾期，
 * 客户端过滤 + 排序（逾期行置顶，按逾期天数降序），并消费入口 URL 参数。
 */
export function useBillFilters(bills: Bill[]) {
  const { message } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [segment, setSegmentState] = useState<BillSegment>('all');
  const [viewMode, setViewModeState] = useState<BillViewMode>('room');
  const [apartmentId, setApartmentIdState] = useState<string>();
  const [keyword, setKeywordState] = useState('');
  const [overdueOnly, setOverdueOnlyState] = useState(false);
  const [leaseId, setLeaseIdState] = useState<string>();
  const [page, setPage] = useState(1);

  // 处理 URL 参数：?overdue=1 / ?unverified=1 / ?due=today / ?q=关键词 / ?collect=1 / ?leaseId=租约
  useEffect(() => {
    const overdue = searchParams.get('overdue');
    const unverified = searchParams.get('unverified');
    const due = searchParams.get('due');
    const q = searchParams.get('q');
    const leaseIdParam = searchParams.get('leaseId');
    if (overdue === '1') {
      setSegmentState('overdue');
      setOverdueOnlyState(true);
    } else if (unverified === '1') {
      setSegmentState('unverified');
      setViewModeState('bill');
    } else if (due === 'today') {
      setSegmentState('unpaid');
    }
    if (q) setKeywordState(q);
    if (leaseIdParam) setLeaseIdState(leaseIdParam);
    if (searchParams.get('collect') === '1') {
      setSegmentState('unpaid');
      message.info('请选择一笔待收账单后点击「收款」');
    }
    if (
      overdue ||
      unverified ||
      due ||
      q ||
      leaseIdParam ||
      searchParams.get('collect')
    ) {
      const next = new URLSearchParams(searchParams);
      ['overdue', 'unverified', 'due', 'q', 'leaseId', 'collect'].forEach((k) =>
        next.delete(k),
      );
      setSearchParams(next, { replace: true });
    }
    // 仅在首次挂载时消费 URL 参数（react-hooks 插件未启用，无需禁用注释）
  }, []);

  const changeSegment = (next: BillSegment) => {
    setSegmentState(next);
    setOverdueOnlyState(next === 'overdue');
    setPage(1);
  };
  const setViewMode = (next: BillViewMode) => {
    setViewModeState(next);
    setPage(1);
  };
  const setApartmentId = (id: string | undefined) => {
    setApartmentIdState(id);
    setPage(1);
  };
  const setKeyword = (kw: string) => {
    setKeywordState(kw);
    setPage(1);
  };
  const setLeaseId = (id: string | undefined) => {
    setLeaseIdState(id);
    setPage(1);
  };
  const toggleOverdueOnly = (next: boolean) => {
    setOverdueOnlyState(next);
    if (next) setSegmentState('overdue');
    else if (segment === 'overdue') setSegmentState('all');
    setPage(1);
  };

  const counts = useMemo(() => {
    const overdue = bills.filter(isOverdueBill);
    const unpaid = bills.filter(isUnsettled);
    const unverified = bills.filter(isUnverifiedBill);
    const paid = bills.filter((b) => b.status === BillStatus.PAID);
    return {
      all: bills.length,
      overdue: overdue.length,
      unpaid: unpaid.length,
      unverified: unverified.length,
      paid: paid.length,
    };
  }, [bills]);

  const filtered = useMemo(() => {
    let list = bills;
    if (segment === 'overdue') list = list.filter(isOverdueBill);
    else if (segment === 'unpaid') list = list.filter(isUnsettled);
    else if (segment === 'unverified') list = list.filter(isUnverifiedBill);
    else if (segment === 'paid')
      list = list.filter((b) => b.status === BillStatus.PAID);

    if (overdueOnly && segment !== 'overdue') list = list.filter(isOverdueBill);

    if (apartmentId) {
      list = list.filter((b) => b.lease?.room?.apartment?.id === apartmentId);
    }
    if (leaseId) {
      list = list.filter((b) => b.leaseId === leaseId);
    }
    if (keyword.trim()) {
      const kw = keyword.trim();
      list = list.filter(
        (b) =>
          (b.lease?.room?.roomNo ?? '').includes(kw) ||
          (b.lease?.tenant?.name ?? '').includes(kw),
      );
    }
    // 排序：逾期在前（按逾期天数降序），其后按截止日升序；无截止日的排最后
    return [...list].sort((a, b) => {
      const aOd = isOverdueBill(a);
      const bOd = isOverdueBill(b);
      if (aOd && !bOd) return -1;
      if (!aOd && bOd) return 1;
      if (aOd && bOd) return overdueDays(b) - overdueDays(a);
      if (!a.dueDate) return b.dueDate ? 1 : 0;
      if (!b.dueDate) return -1;
      return dayjs(a.dueDate).valueOf() - dayjs(b.dueDate).valueOf();
    });
  }, [bills, segment, overdueOnly, apartmentId, keyword, leaseId]);

  // 按账单空态区分：无任何筛选时的空列表可引导生成账单；有筛选时仅提示无匹配
  const hasActiveFilter =
    segment !== 'all' ||
    overdueOnly ||
    apartmentId !== undefined ||
    leaseId !== undefined ||
    keyword.trim() !== '';

  return {
    segment,
    viewMode,
    apartmentId,
    keyword,
    overdueOnly,
    leaseId,
    page,
    counts,
    filtered,
    hasActiveFilter,
    setPage,
    changeSegment,
    setViewMode,
    setApartmentId,
    setKeyword,
    setLeaseId,
    toggleOverdueOnly,
  };
}

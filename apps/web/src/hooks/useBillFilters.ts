import { useEffect, useMemo, useState } from 'react';
import { App } from 'antd';
import { useSearchParams } from 'react-router-dom';
import { BillStatus } from '@rental-hub/api-client';
import type {
  BillsControllerLeaseGroupsParams,
  BillsControllerListParams,
  BillsControllerStatusCountsParams,
} from '@rental-hub/api-client';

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

/** 关键词输入防抖间隔（服务端筛选，避免逐字符发请求） */
const KEYWORD_DEBOUNCE_MS = 300;

/**
 * 分段 + 仅看逾期开关 → 账单列表的状态维度筛选参数。
 * 叠加语义与旧客户端过滤一致：如「已结清 + 仅看逾期」结果为空。
 */
function segmentToStatusParams(
  segment: BillSegment,
  overdueOnly: boolean,
): Pick<BillsControllerListParams, 'status' | 'overdue' | 'unsettled'> {
  const params: Pick<
    BillsControllerListParams,
    'status' | 'overdue' | 'unsettled'
  > = {};
  if (segment === 'overdue') params.overdue = true;
  else if (segment === 'unpaid') params.unsettled = true;
  else if (segment === 'unverified') params.status = BillStatus.UNVERIFIED;
  else if (segment === 'paid') params.status = BillStatus.PAID;
  if (overdueOnly && segment !== 'overdue') params.overdue = true;
  return params;
}

/**
 * 账单列表筛选状态：分段 / 视图模式 / 公寓 / 租约 / 关键词（防抖）/ 仅看逾期，
 * 输出服务端查询参数（列表、分组、计数三类），并消费入口 URL 参数。
 * 过滤、计数、排序全部由服务端完成，不再拉全量客户端处理。
 */
export function useBillFilters() {
  const { message } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [segment, setSegmentState] = useState<BillSegment>('all');
  const [viewMode, setViewModeState] = useState<BillViewMode>('room');
  const [apartmentId, setApartmentIdState] = useState<string>();
  const [keyword, setKeywordState] = useState('');
  const [overdueOnly, setOverdueOnlyState] = useState(false);
  const [leaseId, setLeaseIdState] = useState<string>();
  const [page, setPage] = useState(1);
  const [debouncedKeyword, setDebouncedKeyword] = useState('');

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
    if (q) {
      setKeywordState(q);
      setDebouncedKeyword(q.trim());
    }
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

  // 关键词防抖：输入停顿后再触发服务端查询
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(keyword.trim());
      setPage(1);
    }, KEYWORD_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [keyword]);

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

  /**
   * 三类查询共用的内容筛选参数（关键词/公寓/租约，不含状态维度）。
   * 账单收款页只面向周期收款：退租结算单归属退房结算页，统一排除。
   */
  const filterParams = useMemo(
    (): BillsControllerStatusCountsParams => ({
      keyword: debouncedKeyword || undefined,
      apartmentId,
      leaseId,
      excludeSource: 'SETTLEMENT',
    }),
    [debouncedKeyword, apartmentId, leaseId],
  );

  /** 按账单视图：列表查询参数（状态维度 + 内容筛选，分页由页面补充） */
  const listParams = useMemo(
    (): Omit<BillsControllerListParams, 'page' | 'pageSize'> => ({
      ...segmentToStatusParams(segment, overdueOnly),
      ...filterParams,
    }),
    [segment, overdueOnly, filterParams],
  );

  /** 按房间视图：分组查询参数（仅逾期时组内只统计逾期账单） */
  const groupParams = useMemo(
    (): Omit<BillsControllerLeaseGroupsParams, 'page' | 'pageSize'> => ({
      ...filterParams,
      overdue: segment === 'overdue' || overdueOnly ? true : undefined,
    }),
    [segment, overdueOnly, filterParams],
  );

  // 按房间视图只聚合未结账单：已结清/待核实分段下分组恒为空，不发请求
  const roomSegmentVoid = segment === 'paid' || segment === 'unverified';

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
    filterParams,
    listParams,
    groupParams,
    roomSegmentVoid,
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

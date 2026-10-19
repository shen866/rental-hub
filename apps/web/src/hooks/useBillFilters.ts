import { useEffect, useMemo, useRef, useState } from 'react';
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

/** 一次收齐深链提示的消息 key：相同 key 的连续弹出会复用同一条消息 */
const COLLECT_DEEPLINK_MESSAGE_KEY = 'collect-deeplink';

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
  /** 一次收齐深链（?collect=1&leaseId=xx）：待账单分组查询加载后自动打开收款弹窗 */
  const [collectLeaseId, setCollectLeaseIdState] = useState<string>();
  /** 出账失败横幅自动展开（?failures=1，工作台深链跳转而来） */
  const [failuresAutoOpen, setFailuresAutoOpenState] = useState(false);
  const [page, setPage] = useState(1);
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  /** 深链消费幂等标记：StrictMode 开发期 effect 双调用时提示与状态只生效一次 */
  const deepLinkConsumedRef = useRef(false);

  // 处理 URL 参数：?overdue=1 / ?unverified=1 / ?due=today / ?q=关键词 / ?collect=1 / ?leaseId=租约
  useEffect(() => {
    if (deepLinkConsumedRef.current) return;
    deepLinkConsumedRef.current = true;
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
      // key 去重：StrictMode 开发期 effect 双调用时只保留一条提示
      if (leaseIdParam) {
        // 带租约的一次收齐深链（租约列表/租约详情/退房结算跳转而来）
        setCollectLeaseIdState(leaseIdParam);
        message.info({
          content: '已定位该租约的待收账单，确认金额后即可一次收齐',
          key: COLLECT_DEEPLINK_MESSAGE_KEY,
        });
      } else {
        message.info({
          content: '请选择一笔待收账单后点击「收款」',
          key: COLLECT_DEEPLINK_MESSAGE_KEY,
        });
      }
    }
    if (searchParams.get('failures') === '1') {
      setFailuresAutoOpenState(true);
    }
    if (
      overdue ||
      unverified ||
      due ||
      q ||
      leaseIdParam ||
      searchParams.get('collect') ||
      searchParams.get('failures')
    ) {
      const next = new URLSearchParams(searchParams);
      [
        'overdue',
        'unverified',
        'due',
        'q',
        'leaseId',
        'collect',
        'failures',
      ].forEach((k) => next.delete(k));
      setSearchParams(next, { replace: true });
    }
    // 仅在首次挂载时消费 URL 参数（react-hooks 插件未启用，无需禁用注释）
  }, []);

  // 关键词防抖：仅在关键词实际变化时延迟提交并回到第 1 页。
  // 挂载时 keyword 与 debouncedKeyword 都是空串，不能无条件起定时器，
  // 否则 300ms 后会把用户刚点的页码重置回 1。
  useEffect(() => {
    const nextKeyword = keyword.trim();
    if (nextKeyword === debouncedKeyword) return;
    const timer = setTimeout(() => {
      setDebouncedKeyword(nextKeyword);
      setPage(1);
    }, KEYWORD_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [keyword, debouncedKeyword]);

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
  /** 深链弹窗打开后清除标记，避免页内操作触发 re-render 时重复打开 */
  const setCollectLeaseId = (id: string | undefined) => {
    setCollectLeaseIdState(id);
  };
  const toggleOverdueOnly = (next: boolean) => {
    setOverdueOnlyState(next);
    if (next) setSegmentState('overdue');
    else if (segment === 'overdue') setSegmentState('all');
    setPage(1);
  };

  /**
   * 三类查询共用的内容筛选参数（关键词/公寓/租约，不含状态维度）。
   * 退租结算单也在本页展示：正净额收款、负净额登记退付，
   * 与工作台待收/逾期汇总口径一致。
   */
  const filterParams = useMemo(
    (): BillsControllerStatusCountsParams => ({
      keyword: debouncedKeyword || undefined,
      apartmentId,
      leaseId,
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
    collectLeaseId,
    failuresAutoOpen,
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
    setCollectLeaseId,
    toggleOverdueOnly,
  };
}

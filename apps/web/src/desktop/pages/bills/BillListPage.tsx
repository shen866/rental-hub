import { useQueryClient } from '@tanstack/react-query';
import BillingPeriods from './BillingPeriods';
import { useEffect, useMemo, useState } from 'react';
import {
  App,
  Button,
  Select,
  Space,
  Switch,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { Link } from 'react-router-dom';
import {
  BillStatus,
  billTitle,
  useApartmentsControllerListOptions,
  useBillsControllerLeaseGroups,
  useBillsControllerList,
  useBillsControllerRecordPayment,
  useBillsControllerStatusCounts,
  useLeasePaymentsControllerRecordLeasePayment,
  useLeasesControllerList,
} from '@rental-hub/api-client';
import type {
  Bill,
  LeaseBillGroupDto,
  RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import { BILL_STATUS } from '../../constants/enums';
import RefundButton from '../../components/RefundButton';
import {
  DICTIONARY_PAGE_SIZE,
  DEFAULT_PAGE_SIZE,
} from '../../constants/pagination';
import { buildPagination } from '../../hooks/usePagination';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { buildBillShareText } from '../../lib/bill-share';
import {
  EmptyState,
  EnumStatusTag,
  LeaseCollectSummary,
  MoneyText,
  PageCard,
  PageHeader,
  PaymentModal,
  ResizableTable,
  RoomTenantCell,
  SearchInput,
  SegmentedFilter,
  StatusTag,
  type ResizableColumnType,
} from '../../components';
import {
  billName,
  billBillingPeriodName,
  billRemaining,
  isBackfillablePendingBill,
  isOverdueBill,
  isRefundDueBill,
  overdueDays,
  pendingReadingReason,
  renderBillContent,
} from '../../lib/bill';
import { formatAmount, formatDate } from '../../lib/format';
import { useErrorMessage } from '../../lib/http';
import {
  BILL_SEGMENT_LABELS,
  useBillFilters,
  type BillSegment,
} from '../../hooks/useBillFilters';
import { BillDetailDrawer } from './BillDetailDrawer';
import { GenerateBillsModal } from './GenerateBillsModal';
import { WriteOffBillModal } from './WriteOffBillModal';
import { BillingFailuresBanner } from '../../components/BillingFailures';

/** 浏览账单，按租约收款或查看只读账期。 */
export default function BillListPage() {
  const tableSticky = useStickyTable();
  const queryClient = useQueryClient();
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const {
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
  } = useBillFilters();
  const pageSize = DEFAULT_PAGE_SIZE;
  // 页码状态由 useBillFilters 持有（筛选变化时自动回到第 1 页），这里只生成表格配置
  const pagination = buildPagination(page, pageSize, (nextPage) =>
    setPage(nextPage),
  );

  // 服务端分页 + 筛选：按账单 / 按房间两视图各取当前页，分段计数独立查询
  const billsQuery = useBillsControllerList(
    { ...listParams, page, pageSize },
    { query: { enabled: viewMode === 'bill' } },
  );
  const groupsQuery = useBillsControllerLeaseGroups(
    { ...groupParams, page, pageSize },
    { query: { enabled: viewMode === 'room' && !roomSegmentVoid } },
  );
  const countsQuery = useBillsControllerStatusCounts(filterParams);

  const bills = billsQuery.data?.data?.items ?? [];
  const billsTotal = billsQuery.data?.data?.total ?? 0;
  // 已结清/待核实分段下按房间视图恒为空（分组只聚合未结账单），不发请求
  const roomGroups = roomSegmentVoid
    ? []
    : (groupsQuery.data?.data?.items ?? []);
  const roomGroupsTotal = roomSegmentVoid
    ? 0
    : (groupsQuery.data?.data?.total ?? 0);
  const counts = countsQuery.data?.data;
  const isLoading =
    viewMode === 'room' ? groupsQuery.isLoading : billsQuery.isLoading;

  /** 收款/补读数/作废等操作后刷新当前页数据与分段计数 */
  const refresh = () => {
    void billsQuery.refetch();
    void groupsQuery.refetch();
    void countsQuery.refetch();
    void queryClient.invalidateQueries({
      predicate: (query) =>
        typeof query.queryKey[0] === 'string' &&
        query.queryKey[0].startsWith('/api/v1/staff/bills'),
    });
  };

  /** Copy the room's complete collectible balance as a WeChat message. */
  const handleCopyBill = async (group: LeaseBillGroupDto) => {
    try {
      await navigator.clipboard.writeText(buildBillShareText(group));
      message.success('微信账单已复制');
    } catch {
      message.error('复制失败，请检查浏览器剪贴板权限');
    }
  };

  // 生成账单弹窗里的租约选项
  const { data: leasesData } = useLeasesControllerList({ pageSize: 1000 });
  const leaseOptions = useMemo(
    () =>
      (leasesData?.data?.items ?? []).map((lease) => ({
        value: lease.id,
        label: `${lease.room?.roomNo ?? lease.roomId} - ${lease.tenant?.name ?? lease.tenantId}`,
      })),
    [leasesData],
  );

  // 公寓名选项（走字典接口，避免为下拉拉取整页公寓实体与房间）
  const { data: apartmentsData } = useApartmentsControllerListOptions({
    pageSize: DICTIONARY_PAGE_SIZE,
  });
  const apartmentOptions = useMemo(
    () =>
      (apartmentsData?.data?.items ?? []).map((apartment) => ({
        value: apartment.id,
        label: apartment.name,
      })),
    [apartmentsData],
  );

  const [generateOpen, setGenerateOpen] = useState(false);
  const [paymentBill, setPaymentBill] = useState<Bill | null>(null);
  const [paymentGroup, setPaymentGroup] = useState<LeaseBillGroupDto | null>(
    null,
  );
  const [writeOffBill, setWriteOffBill] = useState<Bill | null>(null);
  const [detailBill, setDetailBill] = useState<Bill | null>(null);

  // 一次收齐深链（?collect=1&leaseId=xx）：按租约取账单分组，加载后自动打开收款弹窗。
  // 收款操作只存在于本页，租约列表/租约详情/退房结算的「去收款」都是跳转到这里的深链。
  const collectGroupQuery = useBillsControllerLeaseGroups(
    { leaseId: collectLeaseId ?? '', pageSize: 1 },
    { query: { enabled: collectLeaseId !== undefined } },
  );
  useEffect(() => {
    if (collectLeaseId === undefined || collectGroupQuery.isLoading) return;
    const group = collectGroupQuery.data?.data?.items?.[0] ?? null;
    if (group) {
      if (viewMode !== 'room') setViewMode('room');
      setPaymentGroup(group);
    } else {
      message.info({
        content: '该租约暂无待收账单',
        key: 'collect-empty-lease',
      });
    }
    setCollectLeaseId(undefined);
    // 仅在深链标记或分组数据变化时消费一次
  }, [collectLeaseId, collectGroupQuery.data, collectGroupQuery.isLoading]);

  const paymentMutation = useBillsControllerRecordPayment({
    mutation: {
      onSuccess: () => {
        message.success('收款成功');
        setPaymentBill(null);
        refresh();
      },
      onError: showError,
    },
  });
  // 租约级合并收款：一笔金额按账期从旧到新自动分摊到该租约全部未结账单
  const leasePaymentMutation = useLeasePaymentsControllerRecordLeasePayment({
    mutation: {
      onSuccess: () => {
        message.success('收款成功，已按账期自动分摊销账');
        setPaymentGroup(null);
        refresh();
      },
      onError: showError,
    },
  });

  const roomColumns: ResizableColumnType<LeaseBillGroupDto>[] = [
    {
      title: '房间 · 租客',
      key: 'room',
      width: 160,
      minWidth: 120,
      render: (_, group) => (
        <RoomTenantCell
          title={group.roomNo}
          tenant={group.tenantName}
          sub={group.apartmentName}
        />
      ),
    },
    {
      title: '未结账单',
      key: 'bills',
      width: 220,
      minWidth: 160,
      render: (_, group) => {
        const allPending = group.pendingCount === group.unsettled.length;
        const refundDueCount = group.unsettled.filter(isRefundDueBill).length;
        return (
          <div>
            <div>
              {group.unsettled.length} 笔未结
              {group.pendingCount > 0 && (
                <StatusTag tone="gray">
                  含 {group.pendingCount} 张待抄表
                </StatusTag>
              )}
              {refundDueCount > 0 && (
                <StatusTag tone="amber">含 {refundDueCount} 笔待退付</StatusTag>
              )}
            </div>
            <div className="ux-note" style={{ marginTop: 2, fontSize: 12 }}>
              {group.unsettled.map((b) => billName(b)).join('、')}
            </div>
            {allPending && (
              <div style={{ marginTop: 2 }}>
                <StatusTag tone="gray">待抄表</StatusTag>
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '最早截止日',
      key: 'due',
      width: 115,
      minWidth: 100,
      align: 'right',
      render: (_, group) => formatDate(group.earliestDueDate),
    },
    {
      title: '合计待收',
      key: 'remaining',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (_, group) => (
        <MoneyText
          value={group.totalRemaining}
          tone={group.hasOverdue ? 'red' : 'plain'}
        />
      ),
    },
    {
      title: '状态',
      key: 'status',
      width: 120,
      minWidth: 80,
      align: 'center',
      render: (_, group) =>
        group.hasOverdue ? (
          <StatusTag tone="red">逾期 {group.maxOverdueDays} 天</StatusTag>
        ) : null,
    },
    {
      title: '操作',
      key: 'actions',
      width: 250,
      minWidth: 220,
      align: 'right',
      fixed: 'right',
      render: (_, group) => (
        <div style={{ display: 'inline-flex', gap: 6 }}>
          {group.unsettled.some(isBackfillablePendingBill) && (
            <Tooltip title="该房间有待抄表账单，去抄表台补录读数后自动计算金额并转待收">
              <Link to={`/meter-readings?leaseId=${group.leaseId}`}>
                <Button size="small">去补录</Button>
              </Link>
            </Tooltip>
          )}
          <Tooltip
            title={
              group.pendingCount > 0
                ? '请先完成本期抄表，再复制完整账单'
                : '复制账单明细，可直接粘贴到微信发送'
            }
          >
            <span>
              <Button
                size="small"
                disabled={
                  group.pendingCount > 0 || group.collectibleRemaining <= 0
                }
                onClick={() => void handleCopyBill(group)}
              >
                复制账单
              </Button>
            </span>
          </Tooltip>
          <Button
            type="primary"
            size="small"
            disabled={group.collectibleRemaining <= 0}
            title={
              group.collectibleRemaining <= 0
                ? '该房间暂无可收金额'
                : '一键收款该房间全部未结账单'
            }
            onClick={() => setPaymentGroup(group)}
          >
            一键收款
          </Button>
        </div>
      ),
    },
  ];

  const billColumns: ResizableColumnType<Bill>[] = [
    {
      title: '账单',
      key: 'name',
      width: 300,
      minWidth: 120,
      render: (_, record) => (
        <Typography.Text strong>{billTitle(record)}</Typography.Text>
      ),
    },
    {
      title: '账单金额',
      key: 'totalAmount',
      width: 130,
      minWidth: 110,
      align: 'right',
      render: (_, record) =>
        record.confirmation === 'CONFIRMED' ? (
          <MoneyText value={record.totalAmount} />
        ) : (
          <Typography.Text type="secondary">待确认</Typography.Text>
        ),
    },
    {
      title: '待收金额',
      key: 'remaining',
      width: 110,
      minWidth: 100,
      align: 'right',
      render: (_, record) => {
        const overdue = isOverdueBill(record);
        const settled = record.status === BillStatus.PAID;
        if (record.status === BillStatus.UNVERIFIED) {
          return <StatusTag tone="amber">待核实</StatusTag>;
        }
        if (isRefundDueBill(record)) {
          return (
            <StatusTag tone="amber">
              待退付 {formatAmount(Math.abs(billRemaining(record)))}
            </StatusTag>
          );
        }
        return (
          <MoneyText
            value={billRemaining(record)}
            strong={false}
            tone={overdue ? 'red' : settled ? 'green' : 'plain'}
          />
        );
      },
    },
    {
      title: '房间 · 租客',
      key: 'room',
      width: 200,
      minWidth: 150,
      render: (_, record) => (
        <Typography.Text type="secondary" ellipsis>
          {[
            record.lease?.room?.apartment?.name,
            record.lease?.room?.roomNo,
            record.lease?.tenant?.name,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Typography.Text>
      ),
    },
    {
      title: '账期',
      key: 'billingPeriod',
      width: 130,
      minWidth: 110,
      render: (_, record) => billBillingPeriodName(record),
    },
    {
      title: '状态',
      key: 'status',
      width: 120,
      minWidth: 100,
      align: 'center',
      render: (_, record) => {
        const overdue = isOverdueBill(record);
        const refundDue = isRefundDueBill(record);
        return (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 3,
            }}
          >
            <EnumStatusTag map={BILL_STATUS} value={record.status} />
            {refundDue && record.status !== BillStatus.REFUND_PENDING && (
              <StatusTag tone="amber">待退付</StatusTag>
            )}
            {overdue && (
              <StatusTag tone="red">已逾期 {overdueDays(record)} 天</StatusTag>
            )}
          </div>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 150,
      minWidth: 100,
      align: 'right',
      fixed: 'right',
      render: (_, record) => {
        const invalid = pendingReadingReason(record) === 'INVALID_READING';
        return (
          <div style={{ display: 'inline-flex', gap: 6 }}>
            {isRefundDueBill(record) ? (
              <RefundButton billId={record.id} onSuccess={refresh} />
            ) : record.status === BillStatus.PENDING ? (
              <Space>
                {billRemaining(record) > 0 && (
                  <Button size="small" onClick={() => setPaymentBill(record)}>
                    收款
                  </Button>
                )}
                <Tooltip
                  title={
                    invalid
                      ? '这张账单水电读数异常（本期小于上期），待更正读数后自动重算金额'
                      : '这张账单还没有水电读数，去抄表台补录后自动重算金额'
                  }
                >
                  <Link
                    to={`/meter-readings?leaseId=${record.leaseId}&month=${dayjs(record.billingCycleStart).format('YYYY-MM')}`}
                  >
                    <Button type="primary" size="small">
                      {invalid ? '去更正' : '去补录'}
                    </Button>
                  </Link>
                </Tooltip>
              </Space>
            ) : record.status === BillStatus.UNPAID ||
              record.status === BillStatus.PARTIAL ||
              record.status === BillStatus.WRITTEN_OFF ? (
              <Button
                type="primary"
                size="small"
                onClick={() => setPaymentBill(record)}
              >
                收款
              </Button>
            ) : null}
            <Button size="small" onClick={() => setDetailBill(record)}>
              明细
            </Button>
          </div>
        );
      },
    },
  ];

  return (
    <div>
      {/* 页面头：统一 PageHeader */}
      <PageHeader
        title="账单 · 收款"
        sub="按房间查看账单，逾期账单会置顶并标红提醒。收款只需两步：选账单 → 记金额；缺读数的账单去抄表台补录。"
        actions={
          <Tooltip title="按在住租约批量生成本期账单，已生成的不会重复">
            <Button type="primary" onClick={() => setGenerateOpen(true)}>
              生成账单
            </Button>
          </Tooltip>
        }
      />

      <BillingFailuresBanner side="RECEIVABLE" autoOpen={failuresAutoOpen} />

      <PageCard>
        {/* 筛选栏：视图切换 + 分段状态 + 公寓 + 关键词 + 仅看逾期 */}
        <div className="ux-filterbar">
          {/* 视图切换：按账单逐张 / 按房间一次收齐 */}
          <Tooltip title="按房间：每个房间合并显示；按账单：每张账单逐条列出">
            <span>
              <SegmentedFilter
                items={[
                  { key: 'room', label: '按房间' },
                  { key: 'bill', label: '账单' },
                  { key: 'billingPeriod', label: '账期' },
                ]}
                value={viewMode}
                onChange={(key) =>
                  setViewMode(key as 'bill' | 'room' | 'billingPeriod')
                }
              />
            </span>
          </Tooltip>
          {viewMode !== 'billingPeriod' && (
            <SegmentedFilter
              items={(Object.keys(BILL_SEGMENT_LABELS) as BillSegment[]).map(
                (s) => ({
                  key: s,
                  label: BILL_SEGMENT_LABELS[s],
                  count: counts?.[s],
                }),
              )}
              value={segment}
              onChange={(key) => changeSegment(key as BillSegment)}
            />
          )}
          <Select
            allowClear
            placeholder="请选择公寓"
            style={{ width: 160 }}
            options={apartmentOptions}
            value={apartmentId}
            onChange={(v) => setApartmentId(v)}
          />
          <SearchInput
            placeholder="请输入房间号或租客姓名"
            value={keyword}
            onChange={(value) => setKeyword(value)}
          />
          {leaseId && (
            <Tag
              closable
              onClose={() => setLeaseId(undefined)}
              style={{ marginInlineEnd: 0 }}
            >
              仅显示该租约的账单
            </Tag>
          )}
          {viewMode !== 'billingPeriod' && (
            <Space style={{ marginLeft: 'auto' }}>
              <Switch
                id="bill-overdue-only"
                checked={overdueOnly}
                onChange={(next) => toggleOverdueOnly(next)}
              />
              <label htmlFor="bill-overdue-only">仅看逾期</label>
            </Space>
          )}
        </div>

        {/* 按账单 / 按房间两种视图（均为服务端分页） */}
        {viewMode === 'billingPeriod' ? (
          <BillingPeriods
            filters={filterParams}
            page={page}
            onPageChange={setPage}
            onSelect={setDetailBill}
          />
        ) : viewMode === 'room' ? (
          <ResizableTable<LeaseBillGroupDto>
            rowKey="leaseId"
            columns={roomColumns}
            dataSource={roomGroups}
            loading={isLoading}
            sticky={tableSticky}
            scroll={{ x: 'max-content' }}
            locale={{
              emptyText: (
                <EmptyState text="没有待收的房间（按房间视图仅展示未结清账单）" />
              ),
            }}
            pagination={{ ...pagination, total: roomGroupsTotal }}
          />
        ) : (
          <ResizableTable<Bill>
            size="small"
            rowKey="id"
            columns={billColumns}
            dataSource={bills}
            loading={isLoading}
            sticky={tableSticky}
            scroll={{ x: 'max-content' }}
            locale={{
              emptyText: hasActiveFilter ? (
                <EmptyState text="没有符合条件的账单" />
              ) : (
                <EmptyState
                  text="还没有账单"
                  action={
                    <Button
                      type="primary"
                      onClick={() => setGenerateOpen(true)}
                    >
                      生成账单
                    </Button>
                  }
                />
              ),
            }}
            pagination={{ ...pagination, total: billsTotal }}
          />
        )}
      </PageCard>

      {/* 收款弹窗：顶部摘要 + 方式按钮组 + 默认全额 */}
      <PaymentModal
        open={paymentBill !== null}
        direction="collect"
        title="收款登记"
        okText="✓ 确认收款"
        initialAmount={paymentBill ? billRemaining(paymentBill) : undefined}
        initialMethod="WECHAT"
        confirmLoading={paymentMutation.isPending}
        hint={
          <span>
            支持部分收款：输入少于待收金额即记为部分收款，余款保留待收。
          </span>
        }
        summary={
          paymentBill && (
            <div
              style={{
                border: '1px solid var(--border)',
                borderRadius: 8,
                background: '#fafafa',
                padding: '14px 16px',
                marginBottom: 16,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <b>
                    {paymentBill.lease?.room?.apartment?.name ?? ''}{' '}
                    {paymentBill.lease?.room?.roomNo ?? ''} ·{' '}
                    {paymentBill.lease?.tenant?.name ?? ''}
                  </b>
                  <div className="ux-note" style={{ marginTop: 2 }}>
                    {billName(paymentBill)} · {renderBillContent(paymentBill)}
                  </div>
                </div>
                {isOverdueBill(paymentBill) && (
                  <StatusTag tone="red">
                    逾期 {overdueDays(paymentBill)} 天
                  </StatusTag>
                )}
              </div>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'baseline',
                  marginTop: 12,
                }}
              >
                <span style={{ fontSize: 13, color: 'var(--text-2)' }}>
                  待收金额
                </span>
                <span
                  style={{
                    fontSize: 26,
                    fontWeight: 800,
                    fontVariantNumeric: 'tabular-nums',
                    color: isOverdueBill(paymentBill)
                      ? 'var(--danger)'
                      : 'var(--text-1)',
                  }}
                >
                  {formatAmount(billRemaining(paymentBill))}
                </span>
              </div>
            </div>
          )
        }
        onCancel={() => setPaymentBill(null)}
        onSubmit={(values) => {
          if (!paymentBill) return;
          paymentMutation.mutate({
            id: paymentBill.id,
            data: {
              requestId: values.requestId,
              amount: values.amount,
              discountAmount: values.discountAmount || 0,
              method: values.method as RecordPaymentDtoMethod,
              note: values.note,
              paidAt: values.paidAt?.format('YYYY-MM-DD'),
            },
          });
        }}
      />

      {/* 合并收款弹窗：按房间一次收齐（租约级收款，按账期从旧到新自动分摊） */}
      <PaymentModal
        open={paymentGroup !== null}
        direction="collect"
        title="一次收齐"
        okText="✓ 确认收款"
        initialAmount={paymentGroup ? paymentGroup.totalRemaining : undefined}
        initialMethod="WECHAT"
        confirmLoading={leasePaymentMutation.isPending}
        hint={
          <span>
            一笔收款将按账期从旧到新自动分摊到该房间全部未结账单；支持部分收款，余款保留待收。
          </span>
        }
        summary={paymentGroup && <LeaseCollectSummary group={paymentGroup} />}
        onCancel={() => setPaymentGroup(null)}
        onSubmit={(values) => {
          if (!paymentGroup) return;
          leasePaymentMutation.mutate({
            id: paymentGroup.leaseId,
            data: {
              requestId: values.requestId,
              amount: values.amount,
              discountAmount: values.discountAmount || 0,
              method: values.method as RecordPaymentDtoMethod,
              note: values.note,
              paidAt: values.paidAt?.format('YYYY-MM-DD'),
            },
          });
        }}
      />

      <BillDetailDrawer
        bill={detailBill}
        onClose={() => setDetailBill(null)}
        onRefresh={refresh}
        onWriteOff={(bill) => setWriteOffBill(bill)}
      />

      <GenerateBillsModal
        open={generateOpen}
        leaseOptions={leaseOptions}
        onClose={() => setGenerateOpen(false)}
        onSaved={refresh}
      />

      <WriteOffBillModal
        bill={writeOffBill}
        onClose={() => setWriteOffBill(null)}
        onSaved={refresh}
      />
    </div>
  );
}

import { useMemo, useState } from 'react';
import { App, Button, Select, Space, Switch, Table, Tag, Tooltip } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import {
  BillSource,
  BillStatus,
  useApartmentsControllerListOptions,
  useBillsControllerLeaseGroups,
  useBillsControllerList,
  useBillsControllerRecordPayment,
  useBillsControllerStatusCounts,
  useLeasePaymentsControllerRecordLeasePayment,
  useLeasesControllerList,
  usePaymentsControllerReverse,
} from '@rental-hub/api-client';
import type {
  Bill,
  LeaseBillGroupDto,
  Payment,
  RecordPaymentDtoMethod,
} from '@rental-hub/api-client';
import {
  BILL_SOURCE,
  BILL_STATUS,
  PAYMENT_METHOD,
  enumLabel,
} from '../../constants/enums';
import {
  DICTIONARY_PAGE_SIZE,
  DEFAULT_PAGE_SIZE,
} from '../../constants/pagination';
import { buildPagination } from '../../hooks/usePagination';
import {
  EmptyState,
  EnumStatusTag,
  LeaseCollectSummary,
  MoneyText,
  PageCard,
  PageHeader,
  PaymentModal,
  RoomTenantCell,
  ReverseFlowModal,
  SearchInput,
  SegmentedFilter,
  StatusTag,
  VerifyOpeningBillModal,
} from '../../components';
import {
  billRemaining,
  depositBillName,
  isBackfillablePendingBill,
  isOverdueBill,
  overdueDays,
  renderBillContent,
} from '../../lib/bill';
import { formatAmount, formatDate } from '../../lib/format';
import { joinSubject } from '../../lib/flow';
import { useErrorMessage } from '../../lib/http';
import {
  BILL_SEGMENT_LABELS,
  useBillFilters,
  type BillSegment,
} from '../../hooks/useBillFilters';
import { BillDetailDrawer } from './BillDetailDrawer';
import { GenerateBillsModal } from './GenerateBillsModal';
import { ReadingBackfillModal } from './ReadingBackfillModal';
import { RoomReadingBackfillModal } from './RoomReadingBackfillModal';
import { WriteOffBillModal } from './WriteOffBillModal';

export default function BillListPage() {
  const { message } = App.useApp();
  const showError = useErrorMessage();

  const {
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
  const [readingBill, setReadingBill] = useState<Bill | null>(null);
  const [readingGroup, setReadingGroup] = useState<LeaseBillGroupDto | null>(
    null,
  );
  const [writeOffBill, setWriteOffBill] = useState<Bill | null>(null);
  const [verifyBill, setVerifyBill] = useState<Bill | null>(null);
  const [detailBill, setDetailBill] = useState<Bill | null>(null);
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);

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
  // 收款冲正：生成等额负向红冲流水并重算账单，成功后关闭明细抽屉避免展示过期流水
  const reversePaymentMutation = usePaymentsControllerReverse({
    mutation: {
      onSuccess: () => {
        message.success('收款流水已冲正');
        setReverseTarget(null);
        setDetailBill(null);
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

  const roomColumns: ColumnsType<LeaseBillGroupDto> = [
    {
      title: '房间 · 租客',
      key: 'room',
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
      render: (_, group) => {
        const allPending = group.pendingCount === group.unsettled.length;
        return (
          <div>
            <div>
              {group.unsettled.length} 笔未结
              {group.pendingCount > 0 && (
                <StatusTag tone="gray">
                  含 {group.pendingCount} 笔待抄表
                </StatusTag>
              )}
            </div>
            <div className="ux-note" style={{ marginTop: 2, fontSize: 12 }}>
              {group.unsettled
                .map((b) =>
                  b.source === BillSource.DEPOSIT
                    ? (depositBillName(b) ?? enumLabel(BILL_SOURCE, b.source))
                    : `${dayjs(b.billingDate).format('YYYY-MM')}账期`,
                )
                .join('、')}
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
      align: 'right',
      render: (_, group) => formatDate(group.earliestDueDate),
    },
    {
      title: '合计待收',
      key: 'remaining',
      width: 110,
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
      align: 'center',
      render: (_, group) =>
        group.hasOverdue ? (
          <StatusTag tone="red">逾期 {group.maxOverdueDays} 天</StatusTag>
        ) : null,
    },
    {
      title: '操作',
      key: 'actions',
      width: 180,
      align: 'right',
      fixed: 'right',
      render: (_, group) => (
        <div style={{ display: 'inline-flex', gap: 6 }}>
          {group.unsettled.some(isBackfillablePendingBill) && (
            <Tooltip title="该房间有待抄表账单，补录水电读数后自动计算金额并转待收">
              <Button size="small" onClick={() => setReadingGroup(group)}>
                补读数
              </Button>
            </Tooltip>
          )}
          <Button
            type="primary"
            size="small"
            disabled={group.collectibleRemaining <= 0}
            title={
              group.collectibleRemaining <= 0
                ? '账单均待抄表，补录读数后才能收款'
                : '一键收款该房间全部未结费用'
            }
            onClick={() => setPaymentGroup(group)}
          >
            一键收款
          </Button>
        </div>
      ),
    },
  ];

  const billColumns: ColumnsType<Bill> = [
    {
      title: '房间 · 租客',
      key: 'room',
      render: (_, record) => (
        <RoomTenantCell
          title={
            record.lease?.room?.roomNo ?? `租约 ${record.leaseId?.slice(0, 8)}`
          }
          tenant={record.lease?.tenant?.name ?? ''}
          sub={record.lease?.room?.apartment?.name ?? ''}
        />
      ),
    },
    {
      title: '账单内容',
      key: 'content',
      render: (_, record) => {
        const overdue = isOverdueBill(record);
        return (
          <div>
            <div>{renderBillContent(record)}</div>
            {overdue && (
              <div style={{ fontSize: 12, color: 'var(--danger)' }}>
                已逾期 {overdueDays(record)} 天
              </div>
            )}
          </div>
        );
      },
    },
    {
      title: '账期',
      key: 'period',
      width: 100,
      align: 'right',
      render: (_, record) => dayjs(record.billingDate).format('YYYY-MM'),
    },
    {
      title: '截止日',
      key: 'due',
      width: 115,
      align: 'right',
      render: (_, record) => formatDate(record.dueDate),
    },
    {
      title: '待收金额',
      key: 'remaining',
      width: 110,
      align: 'right',
      render: (_, record) => {
        const overdue = isOverdueBill(record);
        const settled = record.status === BillStatus.PAID;
        if (record.status === BillStatus.UNVERIFIED) {
          return <StatusTag tone="amber">待核实</StatusTag>;
        }
        return (
          <MoneyText
            value={billRemaining(record)}
            tone={overdue ? 'red' : settled ? 'green' : 'plain'}
          />
        );
      },
    },
    {
      title: '状态',
      key: 'status',
      width: 100,
      align: 'center',
      render: (_, record) => {
        const overdue = isOverdueBill(record);
        return (
          <div
            style={{
              display: 'inline-flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 3,
            }}
          >
            <EnumStatusTag map={BILL_STATUS} value={record.status} />
            {overdue && <StatusTag tone="red">逾期</StatusTag>}
          </div>
        );
      },
    },
    {
      title: '操作',
      key: 'actions',
      width: 150,
      align: 'right',
      fixed: 'right',
      render: (_, record) => (
        <div style={{ display: 'inline-flex', gap: 6 }}>
          {record.status === BillStatus.UNVERIFIED ? (
            <Tooltip title="该历史账单的期初已收尚未核实，核实后才能收款或催收">
              <Button
                type="primary"
                size="small"
                onClick={() => setVerifyBill(record)}
              >
                核实已收
              </Button>
            </Tooltip>
          ) : record.status === BillStatus.PENDING ? (
            <Space>
              {billRemaining(record) > 0 && (
                <Button size="small" onClick={() => setPaymentBill(record)}>
                  收款
                </Button>
              )}
              <Tooltip title="这张账单还没有水电读数，补录后才能算出金额">
                <Button
                  type="primary"
                  size="small"
                  onClick={() => setReadingBill(record)}
                >
                  补读数
                </Button>
              </Tooltip>
            </Space>
          ) : record.status === BillStatus.UNPAID ? (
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
      ),
    },
  ];

  // 冲正对象摘要取自明细抽屉对应的账单（嵌套在账单里的流水不带 bill 反向关联）
  const reverseSubject = detailBill
    ? joinSubject(
        `账单 ${detailBill.id.slice(0, 8)}`,
        detailBill.lease?.room?.roomNo,
        detailBill.lease?.tenant?.name,
      )
    : '';

  return (
    <div>
      {/* 页面头：统一 PageHeader */}
      <PageHeader
        title="账单 · 收款"
        sub="按房间查看应收账单，逾期账单会置顶并标红提醒。收款只需两步：选账单 → 记金额。"
        actions={
          <Tooltip title="按在住租约批量生成本期账单，已生成的不会重复">
            <Button type="primary" onClick={() => setGenerateOpen(true)}>
              生成账单
            </Button>
          </Tooltip>
        }
      />

      <PageCard>
        {/* 筛选栏：视图切换 + 分段状态 + 公寓 + 关键词 + 仅看逾期 */}
        <div className="ux-filterbar">
          {/* 视图切换：按账单逐张 / 按房间一次收齐 */}
          <Tooltip title="按房间：每个房间合并显示；按账单：每张账单逐条列出">
            <span>
              <SegmentedFilter
                items={[
                  { key: 'room', label: '按房间' },
                  { key: 'bill', label: '按账单' },
                ]}
                value={viewMode}
                onChange={(key) => setViewMode(key as 'bill' | 'room')}
              />
            </span>
          </Tooltip>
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
          <Space style={{ marginLeft: 'auto' }}>
            <Switch
              id="bill-overdue-only"
              checked={overdueOnly}
              onChange={(next) => toggleOverdueOnly(next)}
            />
            <label htmlFor="bill-overdue-only">仅看逾期</label>
          </Space>
        </div>

        {/* 按账单 / 按房间两种视图（均为服务端分页） */}
        {viewMode === 'room' ? (
          <Table<LeaseBillGroupDto>
            rowKey="leaseId"
            columns={roomColumns}
            dataSource={roomGroups}
            loading={isLoading}
            scroll={{ x: 'max-content' }}
            locale={{
              emptyText: (
                <EmptyState text="没有待收的房间（按房间视图仅展示未结清账单）" />
              ),
            }}
            pagination={{ ...pagination, total: roomGroupsTotal }}
          />
        ) : (
          <Table<Bill>
            rowKey="id"
            columns={billColumns}
            dataSource={bills}
            loading={isLoading}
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
        initialAmount={
          paymentBill
            ? paymentBill.totalAmount - paymentBill.paidAmount
            : undefined
        }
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
                    {dayjs(paymentBill.billingDate).format('YYYY-MM')} 账期 ·{' '}
                    {renderBillContent(paymentBill)}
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
        initialAmount={
          paymentGroup ? paymentGroup.collectibleRemaining : undefined
        }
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
        onEditReading={(bill) => setReadingBill(bill)}
        onWriteOff={(bill) => setWriteOffBill(bill)}
        onVerify={(bill) => setVerifyBill(bill)}
        onReverse={(payment) => setReverseTarget(payment)}
      />

      <VerifyOpeningBillModal
        bill={verifyBill}
        onClose={() => setVerifyBill(null)}
        onVerified={refresh}
      />

      <GenerateBillsModal
        open={generateOpen}
        leaseOptions={leaseOptions}
        onClose={() => setGenerateOpen(false)}
        onSaved={refresh}
      />

      <ReadingBackfillModal
        bill={readingBill}
        onClose={() => setReadingBill(null)}
        onSaved={refresh}
      />

      <RoomReadingBackfillModal
        group={readingGroup}
        onClose={() => setReadingGroup(null)}
        onSaved={refresh}
      />

      <WriteOffBillModal
        bill={writeOffBill}
        onClose={() => setWriteOffBill(null)}
        onSaved={refresh}
      />

      <ReverseFlowModal
        open={reverseTarget !== null}
        title="收款流水冲正"
        subject={reverseSubject}
        amountLabel="实收金额"
        amount={reverseTarget?.amount ?? 0}
        amountTone="green"
        methodLabel={enumLabel(PAYMENT_METHOD, reverseTarget?.method)}
        paidAt={reverseTarget?.paidAt ?? ''}
        confirmLoading={reversePaymentMutation.isPending}
        onCancel={() => setReverseTarget(null)}
        onSubmit={(reason) => {
          if (!reverseTarget) return;
          reversePaymentMutation.mutate({
            id: reverseTarget.id,
            data: { note: reason },
          });
        }}
      />
    </div>
  );
}

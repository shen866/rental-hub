import {
  AlertOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  ExportOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import {
  Alert,
  Button,
  DatePicker,
  Descriptions,
  Drawer,
  Spin,
  Table,
} from 'antd';
import type { TableProps } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useId, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  useApartmentsControllerList,
  useBillsControllerList,
  useBillsControllerOverdueSummary,
  useCheckoutsControllerList,
  useImportsControllerHandovers,
  useLedgerControllerApartmentPeriod,
  useLedgerControllerOverview,
  useLeasesControllerList,
  useMeterReadingsControllerListRooms,
  usePaymentsControllerList,
} from '@rental-hub/api-client';
import type {
  ApartmentPeriodResultDto,
  LedgerOverviewResponseDto,
} from '@rental-hub/api-client';
import { formatAmount, formatPercent } from '../../lib/format';
import { handoverMissingItems } from '../../lib/handover';
import {
  MoneyText,
  PageCard,
  PageHeader,
  StatCard,
  type StatTone,
} from '../../components';
import TodoItem from './components/TodoItem';

/** 毛利为负时红色 */
function profitTone(value: number | undefined): StatTone {
  return value !== undefined && value < 0 ? 'red' : 'green';
}

/** 工作台：任务导向首页 —— 1:1 还原原型（KPI 6 列 / 待办列表 / 逾期提醒 / 公寓明细表） */
export default function DashboardPage() {
  const navigate = useNavigate();
  const [month, setMonth] = useState<Dayjs>(() => dayjs());
  const period = month.format('YYYY-MM');
  const [selected, setSelected] = useState<ApartmentPeriodResultDto | null>(
    null,
  );
  const monthPickerId = useId();

  const overviewQuery = useLedgerControllerOverview({ period });
  const overview: LedgerOverviewResponseDto | null =
    overviewQuery.data?.data ?? null;
  const rows = overview?.rows ?? [];

  const apartmentsQuery = useApartmentsControllerList();
  const apartmentNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const apartment of apartmentsQuery.data?.data ?? []) {
      map.set(apartment.id, apartment.name);
    }
    return map;
  }, [apartmentsQuery.data]);

  const detailQuery = useLedgerControllerApartmentPeriod(
    selected?.apartmentId ?? '',
    { period },
    { query: { enabled: selected !== null } },
  );
  const detail: ApartmentPeriodResultDto | null =
    detailQuery.data?.data ?? null;

  // 逾期汇总
  const overdueQuery = useBillsControllerOverdueSummary();
  const overdueSummary = overdueQuery.data?.data ?? null;

  // 全量账单：用于「最早逾期」与「今日到期」待办
  const billsQuery = useBillsControllerList({ pageSize: 1000 });
  const bills = billsQuery.data?.data?.items ?? [];

  const today = dayjs().format('YYYY-MM-DD');

  const pendingTotal = useMemo(
    () =>
      bills
        .filter((b) => b.status === 'UNPAID' || b.status === 'PENDING')
        .reduce((sum, b) => sum + (b.totalAmount - b.paidAmount), 0),
    [bills],
  );

  const earliestOverdue = useMemo(() => {
    const overdue = bills
      .filter((b) => b.status === 'UNPAID' || b.status === 'PENDING')
      .filter((b) => dayjs(b.dueDate).isBefore(dayjs(today)));
    return overdue.sort(
      (a, b) => dayjs(a.dueDate).valueOf() - dayjs(b.dueDate).valueOf(),
    )[0];
  }, [bills, today]);

  const dueTodayTotal = useMemo(() => {
    return bills
      .filter(
        (b) =>
          b.dueDate === today &&
          (b.status === 'UNPAID' || b.status === 'PENDING'),
      )
      .reduce((sum, b) => sum + (b.totalAmount - b.paidAmount), 0);
  }, [bills, today]);
  const dueTodayCount = useMemo(
    () =>
      bills.filter(
        (b) =>
          b.dueDate === today &&
          (b.status === 'UNPAID' || b.status === 'PENDING'),
      ).length,
    [bills, today],
  );

  // 待验收退房（待办）
  const pendingCheckoutQuery = useCheckoutsControllerList({
    status: 'PENDING',
    pageSize: 1000,
  });
  const pendingCheckouts = pendingCheckoutQuery.data?.data?.items ?? [];

  // 待接管租约（待办）：导入在住租约完成接管检查后才启用出账
  const handoverQuery = useImportsControllerHandovers();
  const pendingHandovers = useMemo(
    () =>
      (handoverQuery.data?.data ?? []).filter(
        (item) =>
          item.lease.importHandover &&
          handoverMissingItems(
            item.lease.importHandover,
            item.unverifiedBillCount,
          ).length > 0,
      ),
    [handoverQuery.data],
  );

  // 本月待抄表：以生效租约数作为需抄表房间数近似
  const leasesQuery = useLeasesControllerList({ status: 'ACTIVE' });
  const meterTodoCount = leasesQuery.data?.data?.total ?? 0;

  // 即将出账摘要：3 天内出账房间的读数齐备情况
  // 接口需 bill:view 权限，失败（如 403）时静默降级，不渲染该待办
  const meterRoomsQuery = useMeterReadingsControllerListRooms({
    query: { retry: false },
  });
  const upcomingSummary = useMemo(() => {
    if (!meterRoomsQuery.isSuccess) return null;
    const upcoming = (meterRoomsQuery.data?.data ?? []).filter(
      (room) => room.upcoming,
    );
    if (upcoming.length === 0) return null;
    const ready = upcoming.filter((room) => room.readingsReady).length;
    return {
      total: upcoming.length,
      ready,
      pending: upcoming.length - ready,
    };
  }, [meterRoomsQuery.data, meterRoomsQuery.isSuccess]);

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

  // 原型 KPI 定义（6 列）
  const receivable = overview?.receivable;
  const grossProfit = overview?.grossProfit;
  const overviewRec = overview as unknown as
    Record<string, number | undefined> | null | undefined;
  interface StatDef {
    title: string;
    value?: number | string | null;
    amount?: boolean;
    tone?: StatTone;
    small?: boolean;
    sub?: string;
  }
  const stats: StatDef[] = [
    {
      title: '本月应收',
      value: receivable,
      amount: true,
      sub: `覆盖 ${rows.reduce((s, r) => s + ((r as unknown as Record<string, number>).effectiveLeaseCount ?? 0), 0)} 个生效租约`,
    },
    {
      title: '本月已收',
      value: monthCollected,
      amount: true,
      tone: 'green',
      sub:
        receivable != null && receivable > 0
          ? `收款率 ${formatPercent(Math.min(1, monthCollected / receivable))}`
          : '—',
    },
    {
      title: '本月待收',
      value: pendingTotal,
      amount: true,
      tone: 'red',
      sub: overdueSummary
        ? `含逾期 ${formatAmount((overdueSummary as unknown as Record<string, number>).totalAmount ?? 0)}`
        : undefined,
    },
    {
      title: '本月毛利',
      value: grossProfit,
      amount: true,
      tone: grossProfit != null && grossProfit < 0 ? 'red' : 'green',
      sub: '租金差 − 水电差后',
    },
    {
      title: '出租率',
      value: overviewRec?.totalRoomCount
        ? formatPercent(
            (overviewRec.occupiedRoomCount ?? 0) / overviewRec.totalRoomCount,
          )
        : '-',
      small: true,
      sub:
        overviewRec != null
          ? `空置 ${
              (overviewRec.totalRoomCount ?? 0) -
              (overviewRec.occupiedRoomCount ?? 0)
            } / 共 ${overviewRec.totalRoomCount ?? 0} 间`
          : '—',
    },
    {
      title: '押金净头寸',
      value: overview?.depositNetPosition,
      amount: true,
      sub: '租客押金 − 房东押金',
    },
  ];

  const columns: TableProps<ApartmentPeriodResultDto>['columns'] = [
    {
      title: '公寓',
      dataIndex: 'apartmentId',
      render: (_: unknown, r: ApartmentPeriodResultDto) => {
        const name = apartmentNames.get(r.apartmentId) ?? r.apartmentId;
        const rr = r as unknown as Record<string, number | undefined>;
        return (
          <div>
            <b style={{ color: 'var(--text-1)' }}>{name}</b>
            <div className="ux-note">
              {rr.effectiveLeaseCount ?? 0} 间 · 已租{' '}
              {rr.occupiedRoomCount ?? 0}
            </div>
          </div>
        );
      },
    },
    {
      title: '应收',
      dataIndex: 'receivable',
      align: 'right',
      render: (value: number) => (
        <span className="amount">{formatAmount(value)}</span>
      ),
    },
    {
      title: '已收',
      align: 'right',
      render: (_: unknown, r: ApartmentPeriodResultDto) => {
        const rr = r as unknown as Record<string, number | undefined>;
        return (
          <span className="num">
            {formatAmount(
              (rr.receivable ?? 0) - (rr.tenantReceivableRemaining ?? 0),
            )}
          </span>
        );
      },
    },
    {
      title: '待收',
      dataIndex:
        'tenantReceivableRemaining' as unknown as keyof ApartmentPeriodResultDto,
      align: 'right',
      render: (value: number) => (
        <span className={`amount${value > 0 ? ' red' : ''}`}>
          {formatAmount(value)}
        </span>
      ),
    },
    {
      title: '毛利',
      dataIndex: 'grossProfit',
      align: 'right',
      render: (value: number) => (
        <MoneyText value={value} tone={profitTone(value)} plusSign />
      ),
    },
    {
      title: '出租率',
      dataIndex: 'occupancy',
      align: 'right',
      render: (value: number) => (
        <span className="num">{formatPercent(value)}</span>
      ),
    },
    {
      title: '空置成本',
      dataIndex: 'vacancyCost',
      align: 'right',
      render: (value: number) => (
        <span className="num">{formatAmount(value)}</span>
      ),
    },
    {
      title: '操作',
      key: 'actions',
      align: 'right',
      render: (_: unknown, record: ApartmentPeriodResultDto) => (
        <Button size="small" onClick={() => setSelected(record)}>
          对账
        </Button>
      ),
    },
  ];

  const selectedName = selected
    ? (apartmentNames.get(selected.apartmentId) ?? selected.apartmentId)
    : '';

  const hour = dayjs().hour();
  const greeting = hour < 11 ? '早上好' : hour < 18 ? '下午好' : '晚上好';

  return (
    <Spin spinning={overviewQuery.isLoading}>
      {/* 页面头：统一 PageHeader */}
      <PageHeader
        title="工作台"
        sub={
          <>
            {greeting}
            {overdueSummary && overdueSummary.totalCount > 0 && (
              <>
                ，今天有{' '}
                <b style={{ color: 'var(--danger)' }}>
                  {overdueSummary.totalCount} 笔逾期
                </b>
              </>
            )}
            {overdueSummary &&
              overdueSummary.totalCount > 0 &&
              pendingCheckouts.length > 0 &&
              '、'}
            {pendingCheckouts.length > 0 && (
              <b style={{ color: 'var(--warn)' }}>
                {pendingCheckouts.length} 单待验收退房
              </b>
            )}
            {((overdueSummary?.totalCount ?? 0) > 0 ||
              pendingCheckouts.length > 0) &&
              ' 需要处理。'}
          </>
        }
        actions={
          <>
            <DatePicker
              id={monthPickerId}
              picker="month"
              value={month}
              allowClear={false}
              onChange={(value) => value && setMonth(value)}
            />
            <Button
              icon={<ReloadOutlined />}
              onClick={() => void overviewQuery.refetch()}
            >
              刷新
            </Button>
          </>
        }
      />

      {overdueSummary && overdueSummary.totalCount > 0 && (
        <Alert
          type="error"
          showIcon
          style={{ cursor: 'pointer', marginBottom: 14 }}
          onClick={() => void navigate('/bills?overdue=1')}
          icon={<AlertOutlined />}
          message={
            <>
              <strong>
                {overdueSummary.totalCount} 笔账单逾期，合计{' '}
                {formatAmount(overdueSummary.totalAmount)}
              </strong>
              ，建议尽快催收。
              {earliestOverdue && (
                <>
                  {' 最早逾期：'}
                  {earliestOverdue.lease?.tenant?.name ?? '未知租客'}（
                  {earliestOverdue.lease?.room?.apartment?.name ?? ''}
                  {earliestOverdue.lease?.room?.roomNo
                    ? ` ${earliestOverdue.lease.room.roomNo}`
                    : ''}
                  ，已逾期 {dayjs().diff(dayjs(earliestOverdue.dueDate), 'day')}{' '}
                  天）
                </>
              )}
            </>
          }
          action={<Button type="link">去催收 →</Button>}
        />
      )}

      {/* 今日待办：PageCard + TodoItem */}
      <PageCard
        title="今日待办"
        extra={
          <a
            style={{ cursor: 'pointer', color: 'var(--primary)' }}
            onClick={() => void navigate('/checkouts')}
          >
            查看全部 →
          </a>
        }
        bodyStyle={{ padding: 0 }}
      >
        <div className="ux-todo-list">
          <TodoItem
            tone="amber"
            icon={<ExportOutlined />}
            title={`${pendingHandovers.length} 份在住租约待接管`}
            sub="补齐收费规则、起算读数与期初已收后，系统才自动出账"
            goText="去办理 →"
            onClick={() => void navigate('/imports/handover')}
            hidden={pendingHandovers.length === 0}
          />
          <TodoItem
            tone="amber"
            icon={<ExportOutlined />}
            title={`${pendingCheckouts.length} 单退房待验收`}
            sub={
              pendingCheckouts.length > 0
                ? pendingCheckouts
                    .slice(0, 2)
                    .map((c) =>
                      c.lease
                        ? `${c.lease.tenant?.name ?? ''}（${c.lease.room?.roomNo ?? ''}）`
                        : `${c.masterLease?.apartment?.name ?? ''}（房东：${c.masterLease?.landlord?.name ?? ''}）`,
                    )
                    .join(' · ')
                    .concat(' —— 点击进入验收流程')
                : '暂无待验收退房'
            }
            goText="去办理 →"
            onClick={() => void navigate('/checkouts?status=PENDING')}
            hidden={pendingCheckouts.length === 0}
          />
          <TodoItem
            tone="red"
            icon={<ClockCircleOutlined />}
            title={`${overdueSummary?.totalCount ?? 0} 笔账单已逾期，合计 ${formatAmount(
              overdueSummary?.totalAmount,
            )}`}
            sub={
              earliestOverdue
                ? `优先处理金额最大的 ${earliestOverdue.lease?.tenant?.name ?? ''}（${formatAmount(
                    earliestOverdue.totalAmount - earliestOverdue.paidAmount,
                  )}）`
                : '建议尽快催收'
            }
            goText="去催收 →"
            onClick={() => void navigate('/bills?overdue=1')}
            hidden={!overdueSummary || overdueSummary.totalCount === 0}
          />
          <TodoItem
            tone="blue"
            icon={<CalendarOutlined />}
            title={`${dueTodayCount} 笔应收今日到期，合计 ${formatAmount(
              dueTodayTotal,
            )}`}
            sub="到期未收将自动标记逾期"
            goText="去收款 →"
            onClick={() => void navigate('/bills?due=today')}
            hidden={dueTodayCount === 0}
          />
          <TodoItem
            tone="blue"
            icon={<SearchOutlined />}
            title={`${meterTodoCount} 间房本月待抄表`}
            sub="建议在 27 号前完成，避免影响水电账单生成"
            goText="去抄表 →"
            onClick={() => void navigate('/meter-readings')}
            hidden={meterTodoCount === 0}
          />
          <TodoItem
            tone="amber"
            icon={<CalendarOutlined />}
            title={`3 天内 ${upcomingSummary?.total ?? 0} 间房即将出账，${upcomingSummary?.ready ?? 0} 间已录 / ${upcomingSummary?.pending ?? 0} 间待抄表`}
            sub="提前录读数，出账当天账单直接带水电金额"
            goText="去抄表 →"
            onClick={() => void navigate('/meter-readings')}
            hidden={upcomingSummary === null}
          />
        </div>
      </PageCard>

      {/* KPI 指标卡：StatCard */}
      <div className="ux-kpi-grid">
        {stats.map((stat) => (
          <StatCard
            key={stat.title}
            title={stat.title}
            value={stat.value}
            amount={stat.amount}
            tone={stat.tone ?? 'plain'}
            small={stat.small}
            sub={stat.sub}
          />
        ))}
      </div>

      {/* 公寓本月经营明细：PageCard + Table */}
      <PageCard title="各公寓本月经营明细" extra={<>{period} 账期</>}>
        <Table<ApartmentPeriodResultDto>
          rowKey="apartmentId"
          columns={columns}
          dataSource={rows}
          loading={overviewQuery.isLoading}
          pagination={false}
        />
      </PageCard>

      <Drawer
        title={`对账：${selectedName}（${period}）`}
        open={selected !== null}
        onClose={() => setSelected(null)}
        styles={{ wrapper: { width: 480 } }}
      >
        <Spin spinning={detailQuery.isLoading}>
          <Descriptions
            column={1}
            bordered
            size="small"
            items={[
              { key: 'period', label: '账期', children: detail?.period ?? '-' },
              {
                key: 'receivable',
                label: '应收',
                children: formatAmount(detail?.receivable),
              },
              {
                key: 'payable',
                label: '应付',
                children: formatAmount(detail?.payable),
              },
              {
                key: 'grossProfit',
                label: '毛利',
                children: (
                  <span
                    style={{
                      color:
                        detail?.grossProfit !== undefined &&
                        detail.grossProfit < 0
                          ? 'var(--danger)'
                          : 'var(--text-1)',
                      fontWeight: 600,
                    }}
                  >
                    {formatAmount(detail?.grossProfit)}
                  </span>
                ),
              },
              {
                key: 'utilityDiff',
                label: '水电差价',
                children: formatAmount(detail?.utilityDiff),
              },
              {
                key: 'vacancyCost',
                label: '空置成本',
                children: formatAmount(detail?.vacancyCost),
              },
              {
                key: 'occupancy',
                label: '出租率',
                children: formatPercent(detail?.occupancy),
              },
              {
                key: 'rentCoverage',
                label: '租金覆盖度',
                children: formatPercent(detail?.rentCoverage),
              },
              {
                key: 'tenantDepositNet',
                label: '租客押金净额',
                children: formatAmount(detail?.tenantDepositNet),
              },
              {
                key: 'landlordDepositNet',
                label: '房东押金净额',
                children: formatAmount(detail?.landlordDepositNet),
              },
              {
                key: 'depositNetPosition',
                label: '押金净头寸',
                children: formatAmount(detail?.depositNetPosition),
              },
              {
                key: 'effectiveLeaseCount',
                label: '生效租约数',
                children: detail?.effectiveLeaseCount ?? '-',
              },
            ]}
          />
        </Spin>
      </Drawer>
    </Spin>
  );
}

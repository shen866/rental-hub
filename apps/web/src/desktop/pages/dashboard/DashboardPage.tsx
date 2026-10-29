import { AlertOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, Button, DatePicker, Spin } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { ApartmentPeriodResultDto } from '@rental-hub/api-client';
import { BillingFailureAlerts } from '../../components/BillingFailures';
import { PageHeader } from '../../components';
import { formatAmount } from '../../lib/format';
import { useStickyTable } from '../../hooks/useStickyScroll';
import { useDashboardData } from './useDashboardData';
import OverviewBanner from './components/OverviewBanner';
import OperationsProgressCard from './components/OperationsProgressCard';
import TodoSection from './components/TodoSection';
import ApartmentTable from './components/ApartmentTable';
import ReconcileDrawer from './components/ReconcileDrawer';

/** 工作台：经营概览横幅 + 进度/待办双栏 + 公寓明细表 + 对账抽屉 */
export default function DashboardPage() {
  const tableSticky = useStickyTable();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<ApartmentPeriodResultDto | null>(
    null,
  );
  const monthPickerId = useId();

  const data = useDashboardData();
  const {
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
  } = data;

  const selectedName = selected
    ? (apartmentNames.get(selected.apartmentId) ?? selected.apartmentId)
    : '';

  const hour = dayjs().hour();
  const greeting = hour < 11 ? '早上好' : hour < 18 ? '下午好' : '晚上好';

  const handleMonthChange = (value: Dayjs | null) => {
    if (value) setMonth(value);
  };

  return (
    <Spin spinning={overviewQuery.isLoading}>
      {/* 出账失败只读告警：重试在账单页 / 应付页执行 */}
      <BillingFailureAlerts />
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
            {overdueSummary && overdueSummary.totalCount > 0 && ' 需要处理。'}
          </>
        }
        actions={
          <>
            <DatePicker
              id={monthPickerId}
              picker="month"
              value={month}
              allowClear={false}
              onChange={handleMonthChange}
            />
            <Button
              icon={<ReloadOutlined />}
              onClick={() => {
                void queryClient.invalidateQueries();
              }}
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

      <OverviewBanner
        overview={overview}
        monthCollected={monthCollected}
        pendingTotal={pendingTotal}
        overdueSummary={overdueSummary}
      />

      <div className="ux-dash-grid">
        <OperationsProgressCard
          overview={overview}
          monthCollected={monthCollected}
        />
        <TodoSection
          overdueCount={overdueSummary?.totalCount ?? 0}
          overdueAmount={overdueSummary?.totalAmount ?? 0}
          earliestOverdue={earliestOverdue}
          dueTodayCount={dueTodayCount}
          dueTodayTotal={dueTodayTotal}
          expiringSoonCount={expiringMasterLeases.expiringSoon.length}
          expiredCount={expiringMasterLeases.expired.length}
          meterTodoCount={meterTodoCount}
          upcomingSummary={upcomingSummary}
        />
      </div>

      <ApartmentTable
        rows={rows}
        apartmentNames={apartmentNames}
        loading={overviewQuery.isLoading}
        sticky={tableSticky}
        period={period}
        onReconcile={setSelected}
      />

      <ReconcileDrawer
        apartmentId={selected?.apartmentId ?? null}
        apartmentName={selectedName}
        period={period}
        onClose={() => setSelected(null)}
      />
    </Spin>
  );
}

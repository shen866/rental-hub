import { AlertOutlined, ReloadOutlined } from '@ant-design/icons';
import { Alert, Button, DatePicker, Spin } from 'antd';
import dayjs from 'dayjs';
import type { Dayjs } from 'dayjs';
import { useId } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { BillingFailureAlerts } from '../../components/BillingFailures';
import { PageHeader } from '../../components';
import { formatAmount } from '../../lib/format';
import { useDashboardData } from './useDashboardData';
import SummaryStats from './components/SummaryStats';
import ApartmentCardGrid from './components/ApartmentCardGrid';
import TodoSection from './components/TodoSection';

/** 工作台：汇总统计 + 分公寓统计 / 待办双栏 + 逾期提醒 */
export default function DashboardPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const monthPickerId = useId();

  const data = useDashboardData();
  const {
    month,
    setMonth,
    period,
    overviewQuery,
    overview,
    apartmentCards,
    apartmentsLoading,
    overdueSummary,
    earliestOverdue,
    dueTodayCount,
    dueTodayTotal,
    expiringMasterLeases,
    meterTodoCount,
    upcomingSummary,
  } = data;

  const handleMonthChange = (value: Dayjs | null) => {
    if (value) setMonth(value);
  };

  return (
    <Spin spinning={overviewQuery.isLoading}>
      {/* 出账失败只读告警：重试在账单页 / 应付页执行 */}
      <BillingFailureAlerts />
      <PageHeader
        title="工作台"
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

      <SummaryStats overview={overview} period={period} />

      <div className="ux-dash-grid">
        <ApartmentCardGrid
          cards={apartmentCards}
          loading={apartmentsLoading || overviewQuery.isLoading}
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
    </Spin>
  );
}

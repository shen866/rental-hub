import {
  CalendarOutlined,
  ClockCircleOutlined,
  FileTextOutlined,
  SearchOutlined,
} from '@ant-design/icons';
import { Empty } from 'antd';
import { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import type { Bill } from '@rental-hub/api-client';
import { PageCard } from '../../../components';
import { formatAmount } from '../../../lib/format';
import TodoItem from './TodoItem';
import type { UpcomingBillingSummary } from '../useDashboardData';

interface TodoSectionProps {
  overdueCount: number;
  overdueAmount: number;
  earliestOverdue: Bill | undefined;
  dueTodayCount: number;
  dueTodayTotal: number;
  expiringSoonCount: number;
  expiredCount: number;
  meterTodoCount: number;
  upcomingSummary: UpcomingBillingSummary | null;
}

/** 今日待办：逾期催收 / 今日到期 / 拿房合同到期 / 抄表与出账，全部清空时展示空状态 */
export default function TodoSection({
  overdueCount,
  overdueAmount,
  earliestOverdue,
  dueTodayCount,
  dueTodayTotal,
  expiringSoonCount,
  expiredCount,
  meterTodoCount,
  upcomingSummary,
}: TodoSectionProps) {
  const navigate = useNavigate();

  const allClear = useMemo(
    () =>
      overdueCount === 0 &&
      dueTodayCount === 0 &&
      expiringSoonCount === 0 &&
      expiredCount === 0 &&
      meterTodoCount === 0 &&
      upcomingSummary === null,
    [
      overdueCount,
      dueTodayCount,
      expiringSoonCount,
      expiredCount,
      meterTodoCount,
      upcomingSummary,
    ],
  );

  return (
    <PageCard
      title="今日待办"
      bodyStyle={allClear ? { padding: 24 } : { padding: 0 }}
    >
      {allClear ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description="今日暂无待办，一切正常"
        />
      ) : (
        <div className="ux-todo-list">
          <TodoItem
            tone="amber"
            icon={<FileTextOutlined />}
            title={`${expiringSoonCount} 份拿房合同 30 天内到期${
              expiredCount ? `，${expiredCount} 份已到期` : ''
            }`}
            sub="到期后公寓占用与合同保留，请及时办理续租或退房"
            goText="去处理 →"
            onClick={() => void navigate('/master-leases')}
            hidden={expiringSoonCount === 0 && expiredCount === 0}
          />
          <TodoItem
            tone="red"
            icon={<ClockCircleOutlined />}
            title={`${overdueCount} 笔账单已逾期，合计 ${formatAmount(
              overdueAmount,
            )}`}
            sub={
              earliestOverdue
                ? `最早逾期：${earliestOverdue.lease?.tenant?.name ?? ''}（${formatAmount(
                    earliestOverdue.totalAmount - earliestOverdue.paidAmount,
                  )}）`
                : '建议尽快催收'
            }
            goText="去催收 →"
            onClick={() => void navigate('/bills?overdue=1')}
            hidden={overdueCount === 0}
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
            sub="缺读数会阻塞出账，请在出账日前录齐"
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
      )}
    </PageCard>
  );
}

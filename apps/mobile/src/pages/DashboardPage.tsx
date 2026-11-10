import { Card } from 'antd-mobile';
import {
  AddOutline,
  BillOutline,
  FileOutline,
  PayCircleOutline,
  RightOutline,
  TeamOutline,
  UnorderedListOutline,
} from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import {
  useBillsControllerOverdueSummary,
  useBillsControllerPendingSummary,
  useLedgerControllerOverview,
} from '@rental-hub/api-client';
import AsyncContent from '../components/AsyncContent';
import MonthField from '../components/MonthField';
import BusinessTodos from './BusinessTodos';
import { currentMonth, formatMoney } from '../lib/format';
import { useState } from 'react';

const shortcuts = [
  {
    title: '空房签约',
    path: '/apartments?status=DELIVERED',
    icon: <AddOutline />,
  },
  {
    title: '账单收款',
    path: '/bills?status=UNPAID',
    icon: <PayCircleOutline />,
  },
  { title: '待抄水电', path: '/bills?status=PENDING', icon: <BillOutline /> },
  { title: '合同办理', path: '/leases?status=ACTIVE', icon: <FileOutline /> },
  { title: '全部房源', path: '/apartments', icon: <UnorderedListOutline /> },
  { title: '员工角色', path: '/settings/team', icon: <TeamOutline /> },
  { title: '全部账单', path: '/bills', icon: <BillOutline /> },
];

/** 工作台：本月经营概览、待办和快捷入口。 */
export default function DashboardPage() {
  const navigate = useNavigate();
  const [month, setMonth] = useState(currentMonth);
  const overview = useLedgerControllerOverview({ period: month });
  const pending = useBillsControllerPendingSummary();
  const overdue = useBillsControllerOverdueSummary();
  const data = overview.data?.data;
  const pendingData = pending.data?.data;
  const overdueData = overdue.data?.data;
  const loading = overview.isLoading || pending.isLoading || overdue.isLoading;
  const summaryError = overview.error ?? pending.error ?? overdue.error;
  const retrySummary = () => {
    void overview.refetch();
    void pending.refetch();
    void overdue.refetch();
  };

  return (
    <div className="page">
      <div className="page-title">
        <MonthField value={month} onChange={setMonth} />
      </div>
      {(overdueData?.totalCount ?? 0) > 0 && (
        <button
          className="notice-card"
          onClick={() => void navigate('/bills?overdue=1')}
        >
          <BillOutline />
          <span>
            <strong>{overdueData?.totalCount} 笔账单已逾期</strong>
            <br />
            合计 {formatMoney(overdueData?.totalAmount)}，点击前往处理
          </span>
          <RightOutline />
        </button>
      )}
      <AsyncContent
        loading={loading}
        error={summaryError}
        onRetry={retrySummary}
      >
        <section className="summary-hero">
          <div className="summary-hero-label">{month} 应收金额</div>
          <div className="summary-hero-value">
            {formatMoney(data?.receivable)}
          </div>
          <div className="summary-hero-grid">
            <div className="metric">
              <span className="metric-label">当前待收</span>
              <strong className="metric-value">
                {formatMoney(pendingData?.pendingAmount)}
              </strong>
            </div>
            <div className="metric">
              <span className="metric-label">本月应付</span>
              <strong className="metric-value">
                {formatMoney(data?.payable)}
              </strong>
            </div>
            <div className="metric">
              <span className="metric-label">出租房间</span>
              <strong className="metric-value">
                {data?.occupiedRoomCount ?? 0}/{data?.totalRoomCount ?? 0}
              </strong>
            </div>
          </div>
        </section>
      </AsyncContent>
      <BusinessTodos />
      <Card className="section-card">
        <div className="section-heading">
          <h2>快捷功能</h2>
        </div>
        <div className="quick-grid">
          {shortcuts.map((item) => (
            <button
              className="quick-entry"
              key={item.title}
              onClick={() => void navigate(item.path)}
            >
              <span className="quick-icon">{item.icon}</span>
              <span>{item.title}</span>
            </button>
          ))}
        </div>
      </Card>
    </div>
  );
}

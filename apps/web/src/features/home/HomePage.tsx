import { Badge, ProgressBar, Selector, Toast } from 'antd-mobile';
import {
  BellOutline,
  CheckOutline,
  DownOutline,
  RightOutline,
} from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import {
  Eyebrow,
  ListState,
  Metric,
  SectionTitle,
  Status,
} from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { money } from '../../lib/format';

export default function HomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const {
    apartments,
    leases,
    bills,
    overview,
    pending,
    overdue,
    readings,
    checkouts,
    error,
    retry,
  } = useRentalData();
  const [period, setPeriod] = useState('本月');
  const receivable = overview?.receivable ?? 0;
  const roomCount =
    overview?.totalRoomCount ??
    apartments.reduce((sum, item) => sum + item.rooms.length, 0);
  const occupied =
    overview?.occupiedRoomCount ??
    apartments
      .flatMap((item) => item.rooms)
      .filter((room) => room.status === 'OCCUPIED').length;
  const pendingCheckouts = checkouts.filter(
    (item) => item.status === 'INSPECTED',
  );
  const firstBill = bills.find((bill) => bill.status === 'UNPAID');
  const taskCount =
    readings.length +
    pendingCheckouts.length +
    (overdue.data?.data.totalCount ?? 0);
  return (
    <div className="page home-page">
      <ListState error={error} onRetry={() => void retry()} />
      <header className="home-header">
        <div>
          <Eyebrow>YUXU · 寓序</Eyebrow>
          <h1>你好，{user?.username ?? '管理员'}</h1>
          <button
            type="button"
            className="org-switch"
            onClick={() => {
              Toast.show('当前组织工作区');
            }}
          >
            寓序资产管理 <DownOutline />
          </button>
        </div>
        <Badge content={taskCount || null}>
          <button
            type="button"
            className="notification-button"
            aria-label="任务通知"
            onClick={() => {
              Toast.show(`当前有 ${taskCount} 项待办`);
            }}
          >
            <BellOutline />
          </button>
        </Badge>
      </header>
      <section className="overview-block">
        <div className="overview-heading">
          <span>经营概览</span>
          <Selector
            options={[{ label: '本月', value: '本月' }]}
            value={[period]}
            onChange={(value) => setPeriod(value[0] ?? '本月')}
          />
        </div>
        <div className="primary-number">
          <span>{period}应收</span>
          <strong>
            <small>¥</small> {receivable.toLocaleString('zh-CN')}
          </strong>
          <em>实时台账</em>
        </div>
        <div className="metrics-grid">
          <Metric
            label="待收金额"
            value={money(pending?.pendingAmount ?? 0)}
            note={`${pending?.pendingCount ?? 0} 笔待收`}
          />
          <Metric
            label="逾期金额"
            value={money(overdue.data?.data.totalAmount ?? 0)}
            note={`${overdue.data?.data.totalCount ?? 0} 笔逾期`}
            danger
          />
          <Metric
            label="在租 / 总房量"
            value={`${occupied} / ${roomCount}`}
            note={`出租率 ${roomCount ? ((occupied / roomCount) * 100).toFixed(1) : '0.0'}%`}
          />
          <Metric
            label="本月应付"
            value={money(overview?.payable ?? 0)}
            note="房东租金及经营支出"
          />
          <Metric
            label="本月毛利"
            value={money(overview?.grossProfit ?? 0)}
            note="应收减应付"
          />
          <Metric
            label="水电差价"
            value={money(overview?.utilityDiff ?? 0)}
            note="分表费用减总表费用"
          />
          <Metric
            label="空置成本"
            value={
              overview?.vacancyCost === null
                ? '历史未知'
                : money(overview?.vacancyCost ?? 0)
            }
            note="按可租房间分摊"
          />
        </div>
      </section>
      <section className="quick-actions" aria-label="快捷操作">
        <button type="button" onClick={() => void navigate('/meter-readings')}>
          <span>⌁</span>
          <b>抄表</b>
          <small>{readings.length} 项待办</small>
        </button>
        <button
          type="button"
          onClick={() =>
            void navigate(firstBill ? `/bills/${firstBill.id}` : '/bills')
          }
        >
          <span>¥</span>
          <b>收款</b>
          <small>自动销账</small>
        </button>
        <button type="button" onClick={() => void navigate('/checkouts')}>
          <span>✓</span>
          <b>退租</b>
          <small>{pendingCheckouts.length} 项待办</small>
        </button>
        <button type="button" onClick={() => void navigate('/finance')}>
          <span>↗</span>
          <b>对账</b>
          <small>经营账本</small>
        </button>
      </section>
      <section className="task-section">
        <SectionTitle title="今天该处理" extra={`全部 ${taskCount} 项`} />
        {readings.length > 0 && (
          <button
            type="button"
            className="task-row"
            onClick={() => void navigate('/meter-readings')}
          >
            <span className="task-index">01</span>
            <div>
              <strong>分表抄表任务</strong>
              <p>{readings.length} 个房间待录入，完成后自动更新账单</p>
            </div>
            <RightOutline />
          </button>
        )}
        {(overdue.data?.data.totalCount ?? 0) > 0 && (
          <button
            type="button"
            className="task-row"
            onClick={() => void navigate('/bills?status=逾期')}
          >
            <span className="task-index">02</span>
            <div>
              <strong>逾期账单跟进</strong>
              <p>
                {overdue.data?.data.totalCount} 笔 · 合计{' '}
                {money(overdue.data?.data.totalAmount ?? 0)}
              </p>
            </div>
            <RightOutline />
          </button>
        )}
        {pendingCheckouts[0]?.lease && (
          <button
            type="button"
            className="task-row"
            onClick={() => void navigate('/checkouts')}
          >
            <span className="task-index">03</span>
            <div>
              <strong>{pendingCheckouts[0].lease.tenant.name}退租验收</strong>
              <p>{pendingCheckouts[0].lease.room.roomNo} · 待结算</p>
            </div>
            <RightOutline />
          </button>
        )}
        {taskCount === 0 && (
          <div className="all-clear">
            <CheckOutline /> 今日待办已全部完成
          </div>
        )}
      </section>
      <section className="property-glance">
        <SectionTitle title="公寓经营" extra="查看房源" to="/apartments" />
        {apartments.slice(0, 4).map((apartment) => {
          const rooms = apartment.rooms.length;
          const count = apartment.rooms.filter(
            (room) => room.status === 'OCCUPIED',
          ).length;
          return (
            <button
              type="button"
              className="property-glance-row"
              key={apartment.id}
              onClick={() => void navigate(`/apartments/${apartment.id}`)}
            >
              <div>
                <strong>{apartment.name}</strong>
                <span>
                  {count}/{rooms} 间在租
                </span>
              </div>
              <ProgressBar percent={rooms ? (count / rooms) * 100 : 0} />
              <b>{rooms ? Math.round((count / rooms) * 100) : 0}%</b>
            </button>
          );
        })}
      </section>
      {leases.length === 0 && apartments.length === 0 && (
        <div className="welcome-note">
          <Status>筹备中</Status>
          <p>从新增公寓开始，建立你的第一处房源。</p>
        </div>
      )}
    </div>
  );
}

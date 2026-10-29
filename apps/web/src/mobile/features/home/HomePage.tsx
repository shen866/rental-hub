import { Button } from 'antd-mobile';
import {
  BellOutline,
  BillOutline,
  CalendarOutline,
  FillinOutline,
  RightOutline,
} from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { ListState } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { HomeFunctionGrid } from './HomeFunctionGrid';
import { buildHomeStats, compactMoney } from './homeModel';

function greeting() {
  const hour = new Date().getHours();
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}

/** 工作台集中展示经营概况、待办汇总和按权限过滤的业务入口。 */
export default function HomePage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { apartments, bills, leases, readings, error, retry } = useRentalData();
  const stats = buildHomeStats(apartments, bills);
  const draftCount = leases.filter((lease) => lease.status === 'DRAFT').length;
  const todos = [
    {
      label: '待签约',
      description: draftCount ? '租约草稿待确认并生效' : '暂无待确认的租约草稿',
      count: draftCount,
      path: '/leases?status=草稿',
      icon: <BillOutline />,
      tone: 'blue',
    },
    {
      label: '待抄表',
      description: readings.length
        ? '本期水电读数待录入'
        : '本期抄表任务已完成',
      count: readings.length,
      path: '/meter-readings',
      icon: <FillinOutline />,
      tone: 'orange',
    },
    {
      label: '账单逾期',
      description: stats.overdue
        ? '超过缴费日仍未结清的账单'
        : '当前没有逾期账单',
      count: stats.overdue,
      path: '/bills?status=逾期',
      icon: <CalendarOutline />,
      tone: 'red',
    },
  ];
  const today = new Date().toLocaleDateString('zh-CN', {
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });

  return (
    <div className="page home-page">
      <header className="home-greeting">
        <div>
          <h1>
            {greeting()}，{user?.username ?? '管理员'}
          </h1>
          <p>资产管理 · {today}</p>
        </div>
        <Button
          fill="none"
          className="home-notification"
          aria-label={`待办事项，${draftCount + readings.length + stats.overdue} 项`}
          onClick={() => void navigate('/tasks')}
        >
          <BellOutline />
          {draftCount + readings.length + stats.overdue > 0 && <i />}
        </Button>
      </header>
      <ListState error={error} onRetry={() => void retry()} />
      <section className="home-stats" aria-label="经营概况">
        <div>
          <strong>{stats.totalRooms}</strong>
          <span>总房间</span>
          <small>在管房源</small>
        </div>
        <div>
          <strong className="success-text">{stats.occupied}</strong>
          <span>在租</span>
          <small className="success-text">{stats.occupancy}%</small>
        </div>
        <div>
          <strong className="warning-text">{stats.vacant}</strong>
          <span>空置</span>
          <small className="danger-text">待招租</small>
        </div>
        <div>
          <strong>{compactMoney(stats.receivable)}</strong>
          <span>本月应收</span>
          <small className="success-text">收缴 {stats.collectionRate}%</small>
        </div>
      </section>
      <div className="section-title home-section-title">
        <h2>今日待办</h2>
        <Button
          fill="none"
          size="small"
          onClick={() => void navigate('/tasks')}
        >
          全部事项 <RightOutline />
        </Button>
      </div>
      <section className="home-todos" aria-label="今日待办">
        {todos.map((todo) => (
          <Button
            fill="none"
            className="home-todo"
            key={todo.label}
            onClick={() => void navigate(todo.path)}
          >
            <span className={`home-todo-icon ${todo.tone}`}>{todo.icon}</span>
            <span className="home-todo-copy">
              <strong>{todo.label}</strong>
              <small>{todo.description}</small>
            </span>
            <b className={todo.tone}>{todo.count}</b>
            <RightOutline />
          </Button>
        ))}
      </section>
      <HomeFunctionGrid />
      <p className="page-end">— 已经到底了 —</p>
    </div>
  );
}

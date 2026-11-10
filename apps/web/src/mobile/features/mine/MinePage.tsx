import { Button } from 'antd-mobile';
import {
  BillOutline,
  HistogramOutline,
  LockOutline,
  ReceivePaymentOutline,
  RightOutline,
  SetOutline,
  ShopbagOutline,
  TeamOutline,
} from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Status } from '../../components/UI';
import { useRentalData } from '../../data/RentalDataContext';
import { compactMoney, currentMonthBills } from '../home/homeModel';
import ChangePasswordForm from './ChangePasswordForm';

const managementEntries = [
  {
    label: '我的公寓',
    path: '/apartments',
    icon: <ShopbagOutline />,
    note: '房源与房态',
  },
  {
    label: '合同管理',
    path: '/leases',
    icon: <BillOutline />,
    note: '签约、续租与退租',
  },
  {
    label: '账单与收款',
    path: '/bills',
    icon: <ReceivePaymentOutline />,
    note: '账款和缴费记录',
  },
  {
    label: '水电抄表',
    path: '/meter-readings',
    icon: <HistogramOutline />,
    note: '分表与总表任务',
  },
];

/** 我的页面集中承载经营入口、组织设置与账号安全。 */
export default function MinePage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const { apartments, bills, leases } = useRentalData();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const monthlyRevenue = currentMonthBills(bills).reduce(
    (total, bill) => total + bill.paidAmount,
    0,
  );
  const activeLeases = leases.filter(
    (lease) => lease.status === 'ACTIVE',
  ).length;
  const username = user?.username ?? '管理员';
  const logout = () => {
    signOut();
    void navigate('/login');
  };

  return (
    <div className="page mine-page">
      <section className="profile-card" aria-label="账户资料">
        <span className="avatar">{username.slice(0, 1)}</span>
        <div>
          <h1>
            {username} <Status>{user?.role?.name ?? '系统成员'}</Status>
          </h1>
          <p>{user?.phone ?? '资产管理'}</p>
        </div>
      </section>
      <section className="mine-stats" aria-label="经营数据">
        <Button fill="none" onClick={() => void navigate('/bills')}>
          <strong>{compactMoney(monthlyRevenue)}</strong>
          <span>本月实收</span>
        </Button>
        <Button fill="none" onClick={() => void navigate('/leases')}>
          <strong>{activeLeases}</strong>
          <span>履约合同</span>
        </Button>
        <Button fill="none" onClick={() => void navigate('/apartments')}>
          <strong>{apartments.length}</strong>
          <span>在管公寓</span>
        </Button>
      </section>
      <h2 className="mine-section-title">管理功能</h2>
      <section className="mine-menu">
        {managementEntries.map((entry, index) => (
          <Button
            fill="none"
            className="mine-menu-item"
            key={entry.path}
            onClick={() => void navigate(entry.path)}
          >
            <span className={`mine-menu-icon tone-${index % 4}`}>
              {entry.icon}
            </span>
            <span>
              <strong>{entry.label}</strong>
              <small>{entry.note}</small>
            </span>
            <RightOutline />
          </Button>
        ))}
      </section>
      <h2 className="mine-section-title">团队与设置</h2>
      <section className="mine-menu">
        <Button
          fill="none"
          className="mine-menu-item"
          onClick={() => void navigate('/team')}
        >
          <span className="mine-menu-icon tone-0">
            <TeamOutline />
          </span>
          <span>
            <strong>员工与角色</strong>
            <small>成员、角色和权限记录</small>
          </span>
          <RightOutline />
        </Button>
        <Button
          fill="none"
          className="mine-menu-item"
          onClick={() => void navigate('/finance')}
        >
          <span className="mine-menu-icon tone-1">
            <HistogramOutline />
          </span>
          <span>
            <strong>经营报表</strong>
            <small>收入、支出和公寓台账</small>
          </span>
          <RightOutline />
        </Button>
        <Button
          fill="none"
          className="mine-menu-item"
          onClick={() => void navigate('/settings')}
        >
          <span className="mine-menu-icon tone-2">
            <SetOutline />
          </span>
          <span>
            <strong>系统设置</strong>
            <small>费用类型和押金台账</small>
          </span>
          <RightOutline />
        </Button>
        <Button
          fill="none"
          className="mine-menu-item"
          onClick={() => setPasswordOpen(true)}
        >
          <span className="mine-menu-icon tone-3">
            <LockOutline />
          </span>
          <span>
            <strong>修改密码</strong>
            <small>修改后需要重新登录</small>
          </span>
          <RightOutline />
        </Button>
      </section>
      <ChangePasswordForm
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        onChanged={logout}
      />
      <Button block fill="none" className="sign-out-button" onClick={logout}>
        退出登录
      </Button>
      <p className="page-end">移动资产管理</p>
    </div>
  );
}

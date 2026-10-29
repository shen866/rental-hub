import { Button } from 'antd-mobile';
import { RightOutline, SetOutline, TeamOutline } from 'antd-mobile-icons';
import { useNavigate } from 'react-router-dom';
import { useState } from 'react';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader } from '../../components/UI';
import ChangePasswordForm from './ChangePasswordForm';

export default function MinePage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [passwordOpen, setPasswordOpen] = useState(false);

  return (
    <div className="page mine-page">
      <PageHeader title="我的" description="账户与组织管理" />
      <section className="profile-header">
        <div className="avatar">{user?.username.slice(0, 1) ?? '管'}</div>
        <div>
          <h2>{user?.username ?? '管理员'}</h2>
          <p>{user?.phone}</p>
          <span>{user?.role?.name ?? '系统成员'}</span>
        </div>
      </section>
      <section className="account-section">
        <h2>当前组织</h2>
        <strong>寓序资产管理</strong>
        <p>组织成员与权限由管理员统一维护</p>
      </section>
      <section className="settings-list" aria-label="账户设置">
        <Button fill="none" onClick={() => void navigate('/team')}>
          <TeamOutline />
          <span>
            <strong>团队与角色权限</strong>
            <small>成员、角色和权限记录</small>
          </span>
          <RightOutline />
        </Button>
        <Button fill="none" onClick={() => void navigate('/settings')}>
          <SetOutline />
          <span>
            <strong>费用与押金</strong>
            <small>费用类型和押金台账</small>
          </span>
          <RightOutline />
        </Button>
        <Button fill="none" onClick={() => setPasswordOpen(true)}>
          <SetOutline />
          <span>
            <strong>修改密码</strong>
            <small>修改后重新登录</small>
          </span>
          <RightOutline />
        </Button>
      </section>
      <ChangePasswordForm
        open={passwordOpen}
        onClose={() => setPasswordOpen(false)}
        onChanged={() => {
          signOut();
          void navigate('/login');
        }}
      />
      <Button
        block
        fill="none"
        className="sign-out-button"
        onClick={() => {
          signOut();
          void navigate('/login');
        }}
      >
        退出登录
      </Button>
    </div>
  );
}

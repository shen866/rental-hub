import { Button, Dialog, List, Switch } from 'antd-mobile';
import { LockOutline, SetOutline, TeamOutline } from 'antd-mobile-icons';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { usePageTitle } from '../../components/AppHeader';
import Section from '../../components/Section';
import { readTeamMode, writeTeamMode } from '../../lib/preferences';
import { hasPermission } from '../../lib/permissions';

/** 设置入口：团队、系统偏好、密码和退出登录。 */
export default function SettingsPage() {
  usePageTitle('设置', '/');
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [teamMode, setTeamMode] = useState(readTeamMode);
  const canViewLandlords = hasPermission(user, 'landlord:view');
  const canManageLandlords = hasPermission(user, 'landlord:manage');
  const canViewTenants = hasPermission(user, 'lease:view');
  const canManageTenants = hasPermission(user, 'lease:manage');
  const canViewWorkOrders = hasPermission(user, 'work_order:view');
  const canCreateWorkOrders =
    hasPermission(user, 'work_order:manage') &&
    hasPermission(user, 'room:view');
  const canViewTenantDeposits = hasPermission(user, 'deposit:view');
  const canViewLandlordDeposits = hasPermission(user, 'master_lease:view');
  const canAccessMasterLeases =
    canViewLandlordDeposits ||
    (hasPermission(user, 'master_lease:manage') &&
      hasPermission(user, 'apartment:view') &&
      hasPermission(user, 'landlord:view'));
  const canViewFlows =
    hasPermission(user, 'bill:view') || hasPermission(user, 'expense:view');
  const canViewExpenses = hasPermission(user, 'expense:view');
  const canAccessExpenses =
    canViewExpenses || hasPermission(user, 'expense:manage');
  const canViewMeterReadings =
    hasPermission(user, 'bill:view') || hasPermission(user, 'expense:view');
  const canViewCheckouts =
    hasPermission(user, 'lease:view') ||
    hasPermission(user, 'master_lease:view');
  const canManageImports = hasPermission(user, 'import:manage');
  const canAccessInvestments =
    hasPermission(user, 'investment:view') ||
    hasPermission(user, 'investment:manage');
  const logout = async () => {
    if (await Dialog.confirm({ content: '确认退出当前账号？' })) {
      signOut();
      void navigate('/login', { replace: true });
    }
  };
  return (
    <div className="page">
      <Section title="当前账号">
        <div className="settings-profile">
          <span className="avatar">{user?.username.slice(0, 1)}</span>
          <div>
            <h2>{user?.username}</h2>
            <p>
              {user?.phone} · {user?.role?.name ?? '未配置角色'}
            </p>
          </div>
        </div>
      </Section>
      {(canViewLandlords ||
        canManageLandlords ||
        canViewTenants ||
        canManageTenants) && (
        <Section title="业务档案">
          <List>
            {(canViewLandlords || canManageLandlords) && (
              <List.Item onClick={() => void navigate('/landlords')} arrow>
                房东档案<div className="metric-label">房东信息与收款账户</div>
              </List.Item>
            )}
            {(canViewTenants || canManageTenants) && (
              <List.Item onClick={() => void navigate('/tenants')} arrow>
                租客档案<div className="metric-label">租客信息与当前房间</div>
              </List.Item>
            )}
          </List>
        </Section>
      )}
      {(canViewCheckouts ||
        canViewWorkOrders ||
        canCreateWorkOrders ||
        canViewTenantDeposits ||
        canAccessMasterLeases ||
        canViewFlows ||
        canAccessExpenses ||
        canViewMeterReadings ||
        canManageImports ||
        canAccessInvestments) && (
        <Section title="运营办理">
          <List>
            {canAccessMasterLeases && (
              <List.Item onClick={() => void navigate('/master-leases')} arrow>
                拿房合同
                <div className="metric-label">签订、续租与退房办理</div>
              </List.Item>
            )}
            {canViewCheckouts && (
              <List.Item onClick={() => void navigate('/checkouts')} arrow>
                退房结算
                <div className="metric-label">租客退租与房东退房记录</div>
              </List.Item>
            )}
            {(canViewWorkOrders || canCreateWorkOrders) && (
              <List.Item onClick={() => void navigate('/work-orders')} arrow>
                维修保洁
                <div className="metric-label">登记工单、派单与完工费用归属</div>
              </List.Item>
            )}
            {(canViewTenantDeposits || canViewLandlordDeposits) && (
              <List.Item onClick={() => void navigate('/deposits')} arrow>
                押金台账
                <div className="metric-label">租客押金、房东押金与资金流水</div>
              </List.Item>
            )}
            {canViewFlows && (
              <List.Item onClick={() => void navigate('/payments')} arrow>
                收支流水
                <div className="metric-label">查看收款、付款及冲正记录</div>
              </List.Item>
            )}
            {canAccessExpenses && (
              <List.Item onClick={() => void navigate('/expenses')} arrow>
                应付管理
                <div className="metric-label">待付清单、付款与支出登记</div>
              </List.Item>
            )}
            {canViewMeterReadings && (
              <List.Item onClick={() => void navigate('/meter-readings')} arrow>
                抄表任务
                <div className="metric-label">租客分表与公寓总表读数</div>
              </List.Item>
            )}
            {canManageImports && (
              <List.Item
                onClick={() => void navigate('/imports/migration')}
                arrow
              >
                数据迁入
                <div className="metric-label">
                  导入公寓与租约台账并核对校验结果
                </div>
              </List.Item>
            )}
            {canAccessInvestments && (
              <List.Item onClick={() => void navigate('/investments')} arrow>
                投资测算<div className="metric-label">查看与维护测算方案</div>
              </List.Item>
            )}
          </List>
        </Section>
      )}
      <Section title="团队与设置">
        <List>
          {teamMode &&
            (hasPermission(user, 'user:manage') ||
              hasPermission(user, 'role:manage')) && (
              <List.Item
                prefix={<TeamOutline />}
                onClick={() => void navigate('/settings/team')}
                arrow
              >
                员工与角色
                <div className="metric-label">系统成员与角色权限配置</div>
              </List.Item>
            )}
          <List.Item
            prefix={<SetOutline />}
            extra={
              <Switch
                checked={teamMode}
                onChange={(checked) => {
                  setTeamMode(checked);
                  writeTeamMode(checked);
                }}
              />
            }
          >
            团队模式
            <div className="metric-label">默认单人使用；请人帮忙时打开</div>
          </List.Item>
          <List.Item
            prefix={<SetOutline />}
            onClick={() => void navigate('/settings/system')}
            arrow
          >
            系统设置<div className="metric-label">组织、角色及业务规则说明</div>
          </List.Item>
          <List.Item
            prefix={<LockOutline />}
            onClick={() => void navigate('/settings/password')}
            arrow
          >
            修改密码<div className="metric-label">修改当前用户密码</div>
          </List.Item>
        </List>
      </Section>
      <Button
        className="danger-zone"
        block
        color="danger"
        fill="outline"
        onClick={() => void logout()}
      >
        退出登录
      </Button>
    </div>
  );
}

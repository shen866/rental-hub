import {
  BillOutline,
  HandPayCircleOutline,
  LockOutline,
  PayCircleOutline,
  UploadOutline,
} from 'antd-mobile-icons';
import { Button, Dialog, List } from 'antd-mobile';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { hasPermission } from '../../lib/permissions';
import ProfileHeader from './ProfileHeader';
import ProfileSettings from './ProfileSettings';

/** 我的：账号与设置，以及组织的数据管理入口。 */
export default function MyPage() {
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const canViewExpenses = hasPermission(user, 'expense:view');
  const canViewFlows = hasPermission(user, 'bill:view') || canViewExpenses;
  const canViewDeposits =
    hasPermission(user, 'deposit:view') ||
    hasPermission(user, 'master_lease:view');
  const canMigrate =
    hasPermission(user, 'import:manage') || hasPermission(user, 'data:export');
  const logout = async () => {
    if (await Dialog.confirm({ content: '确认退出当前账号？' })) {
      signOut();
      void navigate('/login', { replace: true });
    }
  };
  return (
    <div className="flex flex-col gap-(--section-gap)">
      <ProfileHeader />
      <ProfileSettings />
      {(canViewFlows || canViewDeposits || canMigrate) && (
        <section>
          <h2 className="[margin:0_0_var(--space-8)] text-ink [.scope-my-page-settings-list+&]:mt-(--section-gap)">
            数据管理
          </h2>
          <List
            className="scope-my-page-settings-list [&&]:border [&&]:border-solid [&&]:border-line [&&]:rounded-ui-card
            [&&]:overflow-hidden [&&]:[--border-inner:none] [&&]:[--border-top:none] [&&]:[--border-bottom:none]
            [&&]:[--padding-left:14px] [&&]:[--padding-right:14px] [&&]:[--font-size:var(--text-body)]
            scope-my-page-data-list"
          >
            {canViewFlows && (
              <Link
                to="/payments"
                className="scope-my-page-menu-link [.scope-my-page-setting-card+&]:[--border-inner:1px_solid_var(--line)]
                  [&+&]:[--border-inner:1px_solid_var(--line)] block text-inherit no-underline"
              >
                <List.Item
                  className="scope-my-page-setting-card
                    [.scope-my-page-settings-list_&]:[--adm-color-background:var(--surface)]
                    [.scope-my-page-settings-list_&]:py-1 [&+&]:[--border-inner:1px_solid_var(--line)]
                    [.scope-my-page-menu-link+&]:[--border-inner:1px_solid_var(--line)]"
                  prefix={
                    <PayCircleOutline
                      className="block [box-sizing:content-box] p-2 rounded-[10px]
                      [background:var(--adm-color-fill-content)] text-primary text-[18px]
                      [.scope-my-page-data-list_&]:text-status-success"
                    />
                  }
                  arrow
                >
                  收支流水
                </List.Item>
              </Link>
            )}
            {canViewExpenses && (
              <Link
                to="/expenses"
                className="scope-my-page-menu-link [.scope-my-page-setting-card+&]:[--border-inner:1px_solid_var(--line)]
                  [&+&]:[--border-inner:1px_solid_var(--line)] block text-inherit no-underline"
              >
                <List.Item
                  className="scope-my-page-setting-card
                    [.scope-my-page-settings-list_&]:[--adm-color-background:var(--surface)]
                    [.scope-my-page-settings-list_&]:py-1 [&+&]:[--border-inner:1px_solid_var(--line)]
                    [.scope-my-page-menu-link+&]:[--border-inner:1px_solid_var(--line)]"
                  prefix={
                    <HandPayCircleOutline
                      className="block [box-sizing:content-box] p-2 rounded-[10px]
                      [background:var(--adm-color-fill-content)] text-primary text-[18px]
                      [.scope-my-page-data-list_&]:text-status-success"
                    />
                  }
                  arrow
                >
                  应付支出
                </List.Item>
              </Link>
            )}
            {canViewDeposits && (
              <List.Item
                className="scope-my-page-setting-card
                  [.scope-my-page-settings-list_&]:[--adm-color-background:var(--surface)]
                  [.scope-my-page-settings-list_&]:py-1 [&+&]:[--border-inner:1px_solid_var(--line)]
                  [.scope-my-page-menu-link+&]:[--border-inner:1px_solid_var(--line)]"
                prefix={
                  <BillOutline
                    className="block [box-sizing:content-box] p-2 rounded-[10px] [background:var(--adm-color-fill-content)]
                    text-primary text-[18px] [.scope-my-page-data-list_&]:text-status-success"
                  />
                }
                onClick={() => void navigate('/deposits')}
                arrow
              >
                押金台账
              </List.Item>
            )}
            {canMigrate && (
              <List.Item
                className="scope-my-page-setting-card
                  [.scope-my-page-settings-list_&]:[--adm-color-background:var(--surface)]
                  [.scope-my-page-settings-list_&]:py-1 [&+&]:[--border-inner:1px_solid_var(--line)]
                  [.scope-my-page-menu-link+&]:[--border-inner:1px_solid_var(--line)]"
                prefix={
                  <UploadOutline
                    className="block [box-sizing:content-box] p-2 rounded-[10px] [background:var(--adm-color-fill-content)]
                    text-primary text-[18px] [.scope-my-page-data-list_&]:text-status-success"
                  />
                }
                onClick={() => void navigate('/imports/migration')}
              >
                数据迁移
              </List.Item>
            )}
          </List>
        </section>
      )}
      <Button
        size="middle"
        block
        color="danger"
        fill="outline"
        onClick={() => void logout()}
      >
        <LockOutline aria-hidden="true" />
        退出登录
      </Button>
    </div>
  );
}

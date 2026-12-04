import { List } from 'antd-mobile';
import {
  BillOutline,
  LockOutline,
  SetOutline,
  TeamOutline,
} from 'antd-mobile-icons';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';

import { hasPermission } from '../../lib/permissions';

/** 个人中心直接提供团队偏好、系统设置和账号安全入口。 */
export default function ProfileSettings() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canManageUsers = hasPermission(user, 'user:manage');
  const canManageTeam = canManageUsers || hasPermission(user, 'role:manage');
  const canManageSettings = hasPermission(user, 'settings:manage');
  return (
    <section>
      <h2 className="[margin:0_0_var(--space-8)] text-ink [.scope-my-page-settings-list+&]:mt-(--section-gap)">
        账号与安全
      </h2>
      <List
        className="scope-my-page-settings-list [&&]:border [&&]:border-solid [&&]:border-line [&&]:rounded-ui-card
        [&&]:overflow-hidden [&&]:[--border-inner:none] [&&]:[--border-top:none] [&&]:[--border-bottom:none]
        [&&]:[--padding-left:14px] [&&]:[--padding-right:14px] [&&]:[--font-size:var(--text-body)]"
      >
        <List.Item
          className="scope-my-page-setting-card [.scope-my-page-settings-list_&]:[--adm-color-background:var(--surface)]
            [.scope-my-page-settings-list_&]:py-1 [&+&]:[--border-inner:1px_solid_var(--line)]
            [.scope-my-page-menu-link+&]:[--border-inner:1px_solid_var(--line)]"
          prefix={
            <LockOutline
              className="block [box-sizing:content-box] p-2 rounded-[10px] [background:var(--adm-color-fill-content)]
              text-primary text-[18px] [.scope-my-page-data-list_&]:text-status-success"
            />
          }
          onClick={() => void navigate('/settings/password')}
          arrow
        >
          修改密码
        </List.Item>
      </List>
      {(canManageTeam || canManageSettings) && (
        <>
          <h2 className="[margin:0_0_var(--space-8)] text-ink [.scope-my-page-settings-list+&]:mt-(--section-gap)">
            团队与设置
          </h2>
          <List
            className="scope-my-page-settings-list [&&]:border [&&]:border-solid [&&]:border-line [&&]:rounded-ui-card
            [&&]:overflow-hidden [&&]:[--border-inner:none] [&&]:[--border-top:none] [&&]:[--border-bottom:none]
            [&&]:[--padding-left:14px] [&&]:[--padding-right:14px] [&&]:[--font-size:var(--text-body)]"
          >
            {canManageTeam && (
              <List.Item
                className="scope-my-page-setting-card
                  [.scope-my-page-settings-list_&]:[--adm-color-background:var(--surface)]
                  [.scope-my-page-settings-list_&]:py-1 [&+&]:[--border-inner:1px_solid_var(--line)]
                  [.scope-my-page-menu-link+&]:[--border-inner:1px_solid_var(--line)]"
                prefix={
                  <TeamOutline
                    className="block [box-sizing:content-box] p-2 rounded-[10px] [background:var(--adm-color-fill-content)]
                    text-primary text-[18px] [.scope-my-page-data-list_&]:text-status-success"
                  />
                }
                onClick={() => void navigate('/settings/team')}
                arrow
              >
                员工与角色
              </List.Item>
            )}
            {canManageSettings && (
              <List.Item
                className="scope-my-page-setting-card
                  [.scope-my-page-settings-list_&]:[--adm-color-background:var(--surface)]
                  [.scope-my-page-settings-list_&]:py-1 [&+&]:[--border-inner:1px_solid_var(--line)]
                  [.scope-my-page-menu-link+&]:[--border-inner:1px_solid_var(--line)]"
                prefix={
                  <SetOutline
                    className="block [box-sizing:content-box] p-2 rounded-[10px] [background:var(--adm-color-fill-content)]
                    text-primary text-[18px] [.scope-my-page-data-list_&]:text-status-success"
                  />
                }
                onClick={() => void navigate('/settings/system')}
                arrow
              >
                系统设置
              </List.Item>
            )}
            {canManageSettings && (
              <Link
                to="/settings/fee-types"
                className="scope-my-page-menu-link [.scope-my-page-setting-card+&]:[--border-inner:1px_solid_var(--line)]
                  [&+&]:[--border-inner:1px_solid_var(--line)] block text-inherit no-underline"
              >
                <List.Item
                  className="scope-my-page-setting-card
                    [.scope-my-page-settings-list_&]:[--adm-color-background:var(--surface)]
                    [.scope-my-page-settings-list_&]:py-1 [&+&]:[--border-inner:1px_solid_var(--line)]
                    [.scope-my-page-menu-link+&]:[--border-inner:1px_solid_var(--line)]"
                  prefix={
                    <BillOutline
                      className="block [box-sizing:content-box] p-2 rounded-[10px]
                      [background:var(--adm-color-fill-content)] text-primary text-[18px]
                      [.scope-my-page-data-list_&]:text-status-success"
                    />
                  }
                  arrow
                >
                  合同内附加费类型
                </List.Item>
              </Link>
            )}
          </List>
        </>
      )}
    </section>
  );
}

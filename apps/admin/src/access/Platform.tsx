import { useRef } from 'react';
import { clsx } from 'clsx';
import type { PlatformUserDto } from '@rental-hub/api-client';
import { useNavigate, useLocation } from 'react-router-dom';
import { Card, Drawer, Button, type IconName } from '@rental-hub/ui';
import Notice from '@rental-hub/frontend/Notice';
import Models from '../settings/Models';
import { AiFeatures } from '../settings/AiFeatures';
import { SmsSettings } from '../settings/SmsSettings';
import type { Can } from './platformShared';
import { PlatformOverview } from './PlatformOverview';
import { UserQuotas } from './UserQuotas';
import { PlatformUsers } from './PlatformUsers';
import { PlatformRoles } from './PlatformRoles';
import { PlatformApartments } from './PlatformApartments';
import { PlatformAppeals } from './PlatformAppeals';
import {
  adminRoutes,
  type Destination,
} from '@rental-hub/frontend/adminRoutes';
import { Operations } from '../operations/Operations';
import FailedEvents from '../operations/FailedEvents';
import { PlatformAudit } from '../audit/PlatformAudit';

const sections: {
  title: string;
  entries: [Destination, string, string, IconName][];
}[] = [
  {
    title: '账号与权限',
    entries: [
      ['users', '系统用户', 'accounts', 'Team'],
      ['rolesAdmin', '系统角色', 'roles', 'Role'],
      ['handover', '管理员交接', 'admin', 'Handover'],
      ['appeals', '手机申诉', 'admin', 'Phonebook'],
    ],
  },
  {
    title: '公寓与配额',
    entries: [
      ['platformApts', '平台公寓', 'access', 'Building'],
      ['quota', '用户配额', 'quota', 'Meter'],
    ],
  },
  {
    title: '服务设置',
    entries: [
      ['sms', '短信设置', 'admin', 'Mail'],
      ['model', 'AI 功能', 'model', 'App'],
    ],
  },
  {
    title: '运维与审计',
    entries: [
      ['ops', '系统运维', 'admin', 'Set'],
      ['failedEvents', '异常事件管理', 'admin', 'Reset'],
      ['audit', '系统审计', 'audit', 'History'],
    ],
  },
];
/** 页面和操作分别按平台权限校验，直接访问子路由也不加载越权资源。 */
export default function Platform({
  user,
  logout,
  section,
}: {
  user: PlatformUserDto;
  logout: () => void;
  section: Destination | undefined;
}) {
  const menu = useRef<HTMLElement>(null);
  const nav = useNavigate();
  const location = useLocation();
  const state = location.state as { fromSystem?: boolean } | null;

  const can: Can = (g) =>
    user.grants.includes('admin') || user.grants.includes(g);
  if (!section) return <Notice message="页面不存在" />;
  if (!user.grants.length)
    return (
      <Notice
        message={section === 'home' ? '没有平台管理权限' : '没有该平台权限'}
      />
    );
  const groups = sections
    .map(({ title, entries }) => ({
      title,
      rows: entries.filter(
        ([, , grant]) =>
          can(grant) ||
          (grant === 'quota' && (can('userQuota') || can('overview'))),
      ),
    }))
    .filter((g) => g.rows.length);
  const hasDashboard = can('overview') || can('health') || can('audit');
  const sidebar = hasDashboard && groups.length > 0;
  const current = groups
    .flatMap((g) => g.rows)
    .find(([route]) => route === section);
  if (section === 'model-config' && can('model'))
    return (
      <div className="tw:mx-auto tw:w-full tw:max-w-3xl">
        <Button
          appearance="plain"
          onClick={() =>
            void nav(adminRoutes.model, {
              replace: true,
              state,
            })
          }
        >
          返回
        </Button>
        <h1 className="tw:mb-lg">模型配置</h1>
        <Models can={can} />
      </div>
    );
  if (section !== 'home' && !current)
    return (
      <Notice
        message={section === 'audit' ? '没有系统审计权限' : '没有该平台权限'}
      />
    );
  function open(route: Destination) {
    void nav(adminRoutes[route], { state: { fromSystem: true } });
  }
  function close() {
    if (state?.fromSystem) void nav(-1);
    else void nav(adminRoutes.home, { replace: true });
  }
  if (section === 'ops') return <Operations back={close} />;
  if (section === 'failedEvents') return <FailedEvents back={close} />;
  return (
    <>
      <div
        className={clsx(
          'tw:grid tw:items-start tw:gap-xl',
          sidebar
            ? 'tw:desktop:grid-cols-[14rem_minmax(0,1fr)]'
            : 'tw:mx-auto tw:max-w-3xl',
        )}
      >
        {groups.length > 0 && (
          <nav
            aria-label="管理功能"
            ref={menu}
            tabIndex={-1}
            className={sidebar ? 'tw:max-desktop:order-last' : 'tw:order-last'}
          >
            <Card
              className={clsx(
                'tw:grid tw:gap-lg tw:[--card-x:var(--md)]',
                sidebar
                  ? 'tw:panel:max-desktop:grid-cols-2'
                  : 'tw:panel:grid-cols-2',
              )}
            >
              {groups.map(({ title, rows }) => (
                <section key={title}>
                  <h2 className="tw:mb-xs tw:px-sm tw:text-caption tw:text-secondary">
                    {title}
                  </h2>
                  <div
                    className={clsx(
                      'tw:grid tw:grid-cols-2 tw:gap-xs',
                      sidebar && 'tw:desktop:grid-cols-1',
                    )}
                  >
                    {rows.map(([route, label, , icon]) => (
                      <Button
                        key={route}
                        appearance="plain"
                        icon={icon}
                        iconSize={19}
                        className="tw:flex tw:justify-start tw:min-h-11 tw:gap-sm tw:px-sm tw:rounded-button tw:text-label tw:text-text tw:hover:bg-selected tw:hover:text-accent tw:[&_svg]:text-accent"
                        onClick={() => open(route)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                </section>
              ))}
            </Card>
          </nav>
        )}
        <PlatformOverview
          can={can}
          username={user.username}
          roles={can('admin') ? '系统管理员' : user.roleNames?.join('、')}
          open={open}
          home={section === 'home'}
          showMenu={sidebar ? () => menu.current?.focus() : undefined}
        />
      </div>
      {current &&
        (section === 'quota' ? (
          <UserQuotas can={can} self={user.id} close={close} />
        ) : (
          <Drawer
            size={section === 'model' ? 'short' : 'large'}
            grouped
            key={section}
            title={current[1]}
            onClose={close}
          >
            {section === 'users' || section === 'handover' ? (
              <PlatformUsers
                logout={logout}
                key={section}
                self={user.id}
                can={can}
                handover={section === 'handover'}
              />
            ) : section === 'rolesAdmin' ? (
              <PlatformRoles can={can} />
            ) : section === 'platformApts' ? (
              <PlatformApartments can={can} />
            ) : section === 'sms' ? (
              <SmsSettings />
            ) : section === 'model' ? (
              <AiFeatures
                edit={can('modelEdit')}
                configure={() =>
                  void nav(adminRoutes['model-config'], {
                    replace: true,
                    state,
                  })
                }
              />
            ) : section === 'appeals' ? (
              <PlatformAppeals />
            ) : section === 'audit' ? (
              <PlatformAudit allowExport={can('exportAudit')} />
            ) : null}
          </Drawer>
        ))}
    </>
  );
}

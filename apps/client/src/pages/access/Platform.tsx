import { clsx } from 'clsx';
import { useAccountAccessControllerSelf } from '@rental-hub/api-client';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import {
  Card,
  Drawer,
  Button,
  Icon,
  type IconName,
  Grid,
  LoadingState,
} from '../../components/ui';
import { Notice } from '../../components/business';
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
import { PlatformAudit } from './PlatformAudit';
const sections: {
  title: string | null;
  entries: [string, string, string, IconName][];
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
    title: null,
    entries: [['audit', '系统审计', 'audit', 'History']],
  },
];
export const platformRoutes = sections.flatMap((group) =>
  group.entries.map(([route]) => route),
);

/** 页面和操作分别按平台权限校验，直接访问子路由也不加载越权资源。 */
export default function Platform({ logout }: { logout: () => void }) {
  const nav = useNavigate();
  const location = useLocation();
  const { section } = useParams();
  const self = useAccountAccessControllerSelf();
  const user = self.data?.data;
  if (!user)
    return self.error ? (
      <Notice
        error={self.error}
        busy={self.isFetching}
        retry={() => void self.refetch()}
      />
    ) : (
      <LoadingState>正在读取系统权限…</LoadingState>
    );
  const can: Can = (g) =>
    user.grants.includes('admin') || user.grants.includes(g);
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
  const current = groups
    .flatMap((g) => g.rows)
    .find(([route]) => route === section);
  if (section === 'model-config' && can('model'))
    return (
      <div className="tw:mx-auto tw:w-full tw:max-w-3xl">
        <Models can={can} />
      </div>
    );
  if (!user.grants.length || (section && !current))
    return <Notice message="没有该平台权限" />;
  function close() {
    const state = location.state as { fromSystem?: boolean } | null;
    if (state?.fromSystem) void nav(-1);
    else void nav('/system', { replace: true });
  }
  function exit() {
    sessionStorage.removeItem('operating-selection:' + user.id);
    logout();
  }
  return (
    <>
      <Grid columns={1} className="tw:mx-auto tw:w-full tw:max-w-3xl">
        <PlatformOverview
          can={can}
          username={user.username}
          roles={can('admin') ? '系统管理员' : user.roleNames.join('、')}
        />
        {groups.map(({ title: name, rows }) => (
          <section key={rows[0][0]}>
            {name && (
              <h2 className="tw:mb-sm tw:mt-xs tw:text-label tw:text-secondary">
                {name}
              </h2>
            )}
            <Card flush>
              <div
                className={clsx(
                  'tw:grid tw:gap-x-md',
                  rows.length > 1 && 'tw:grid-cols-2',
                )}
              >
                {rows.map(([route, title, , icon], index) => (
                  <Button
                    key={route}
                    appearance="plain"
                    className={clsx(
                      'tw:flex tw:min-h-14 tw:items-center tw:justify-start tw:gap-sm tw:rounded-none tw:px-0 tw:py-sm',
                      'tw:text-left tw:text-text tw:font-medium tw:hover:bg-selected',
                      index >= 2 && 'tw:divider-t',
                      rows.length % 2 === 1 &&
                        index === rows.length - 1 &&
                        'tw:col-span-full',
                    )}
                    onClick={() =>
                      void nav('/system/' + route, {
                        state: { fromSystem: true },
                      })
                    }
                  >
                    <Icon
                      name={icon}
                      size={20}
                      className="tw:shrink-0 tw:text-accent"
                    />
                    <span className="tw:min-w-0 tw:wrap-anywhere tw:[text-wrap:balance]">
                      {title}
                    </span>
                    {!name && (
                      <Icon
                        name="Right"
                        size={15}
                        className="tw:ml-auto tw:text-secondary"
                      />
                    )}
                  </Button>
                ))}
              </div>
            </Card>
          </section>
        ))}
      </Grid>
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
                logout={exit}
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
                configure={() => void nav('/system/model-config')}
              />
            ) : section === 'appeals' ? (
              <PlatformAppeals />
            ) : (
              <PlatformAudit can={can} />
            )}
          </Drawer>
        ))}
    </>
  );
}

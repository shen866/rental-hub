import { accountPanelClasses } from './platformShared';
import type * as api from '@rental-hub/api-client';
import { useNavigate } from 'react-router-dom';
import { Card, Drawer, ListRow, Grid } from '../../components/ui';
import { Notice } from '../../components/business';
import { Models } from '../settings/Models';
import { SmsSettings } from '../settings/SmsSettings';
import type { Can } from './platformShared';
import { PlatformOverview } from './PlatformOverview';
import { PlatformDefaults } from './PlatformDefaults';
import { PlatformUsers } from './PlatformUsers';
import { PlatformRoles } from './PlatformRoles';
import { PlatformApartments } from './PlatformApartments';
import { PlatformAppeals } from './PlatformAppeals';
import { PlatformAudit } from './PlatformAudit';
const sections = [
  {
    title: '账号与权限',
    entries: [
      ['users', '系统用户', 'accounts'],
      ['rolesAdmin', '系统角色', 'roles'],
      ['handover', '管理员交接', 'admin'],
      ['appeals', '手机申诉', 'admin'],
    ],
  },
  {
    title: '公寓与配额',
    entries: [
      ['platformApts', '平台公寓', 'access'],
      ['quota', '公寓配额', 'quota'],
    ],
  },
  {
    title: '平台设置与审计',
    entries: [
      ['sms', '短信设置', 'admin'],
      ['model', 'AI 模型与导入设置', 'model'],
      ['audit', '系统审计', 'audit'],
    ],
  },
];
/** 页面和操作分别按平台权限校验，直接访问子路由也不加载越权资源。 */
export default function Platform({
  user,
  section,
  close,
  logout,
}: {
  logout: () => void;
  user: api.PlatformUserDto;
  section: string;
  close: () => void;
}) {
  const nav = useNavigate();
  const can: Can = (g) =>
    user.grants.includes('admin') || user.grants.includes(g);
  const groups = sections
    .map(({ title, entries }) => ({
      title,
      rows: entries.filter(([, , grant]) => can(grant)),
    }))
    .filter((g) => g.rows.length);
  const current = groups
    .flatMap((g) => g.rows)
    .find(([route]) => route === section);
  const home = () => void nav('/profile/system', { replace: true });
  return (
    <Drawer
      grouped={!current && section === 'system'}
      title={current?.[1] ?? '系统管理'}
      onClose={close}
      onBack={current ? home : undefined}
    >
      {!user.grants.length || (!current && section !== 'system') ? (
        <Notice message="没有该平台权限" />
      ) : !current ? (
        <Grid columns={1}>
          <Card className={accountPanelClasses}>
            <strong>{user.username}</strong>
            <p>
              系统角色 ·{' '}
              {can('admin') ? '系统管理员' : user.roleNames.join('、')}
            </p>
          </Card>
          {(can('overview') || can('health')) && (
            <Card stack>
              <PlatformOverview can={can} />
            </Card>
          )}
          {groups.map(({ title: name, rows }) => (
            <Card key={name}>
              <h3>{name}</h3>
              {rows.map(([route, title]) => (
                <ListRow
                  key={route}
                  title={title}
                  onClick={() => void nav('/profile/' + route)}
                />
              ))}
            </Card>
          ))}
        </Grid>
      ) : section === 'users' || section === 'handover' ? (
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
      ) : section === 'quota' ? (
        <PlatformDefaults can={can} />
      ) : section === 'sms' ? (
        <SmsSettings />
      ) : section === 'model' ? (
        <Models can={can} />
      ) : section === 'appeals' ? (
        <PlatformAppeals />
      ) : (
        <PlatformAudit can={can} />
      )}
    </Drawer>
  );
}

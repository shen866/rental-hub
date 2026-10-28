import { Tabs } from 'antd-mobile';
import { useState } from 'react';
import {
  useRolesControllerListRoles,
  useUsersControllerListUsers,
} from '@rental-hub/api-client';
import { ListState } from '../../components/UI';
import ModuleLayout from './ModuleLayout';

export default function TeamPage() {
  const [tab, setTab] = useState('成员');
  const users = useUsersControllerListUsers({ pageSize: 100 });
  const roles = useRolesControllerListRoles({ pageSize: 100 });
  const members = users.data?.data.items ?? [];
  const roleItems = roles.data?.data.items ?? [];
  return (
    <ModuleLayout title="团队与权限" eyebrow="TEAM & ROLES">
      <Tabs
        className="soft-tabs"
        stretch={false}
        activeKey={tab}
        onChange={setTab}
      >
        <Tabs.Tab title="成员" key="成员" />
        <Tabs.Tab title="角色" key="角色" />
      </Tabs>
      <section className="team-list">
        {tab === '成员' ? (
          <>
            <ListState
              loading={users.isLoading}
              error={users.error}
              onRetry={() => void users.refetch()}
              empty={!members.length}
            />
            {members.map((member) => (
              <div className="contact-row" key={member.id}>
                <div className="avatar tiny">{member.username.slice(0, 1)}</div>
                <div>
                  <strong>{member.username}</strong>
                  <span>{member.role?.name ?? '未分配角色'}</span>
                  <small>{member.phone}</small>
                </div>
              </div>
            ))}
          </>
        ) : (
          <>
            <ListState
              loading={roles.isLoading}
              error={roles.error}
              onRetry={() => void roles.refetch()}
              empty={!roleItems.length}
            />
            {roleItems.map((role) => (
              <div className="contact-row" key={role.id}>
                <div className="avatar tiny">{role.name.slice(0, 1)}</div>
                <div>
                  <strong>{role.name}</strong>
                  <span>{role.permissions.length} 项权限</span>
                  <small>{role.description || '自定义角色'}</small>
                </div>
              </div>
            ))}
          </>
        )}
      </section>
    </ModuleLayout>
  );
}

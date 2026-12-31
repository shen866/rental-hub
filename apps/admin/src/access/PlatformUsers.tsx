import { SettingsHeading } from './SettingsHeading';
import { QuotaUsage } from './QuotaUsage';
import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { ListEmpty } from '@rental-hub/frontend/ListEmpty';
import Notice from '@rental-hub/frontend/Notice';
import {
  SettingsRow,
  Card,
  Tag,
  Icon,
  FieldStack,
  TextInput,
  LoadingState,
} from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { Submit } from '@rental-hub/frontend/Submit';
import { UserQuotaForm } from './UserQuotaForm';
import type { Can } from './platformShared';

/** 管理员交接只允许已验证手机号的正常账号。 */
export function PlatformUsers({
  self,
  can,
  handover,
  logout,
}: {
  logout: () => void;
  self: string;
  can: Can;
  handover: boolean;
}) {
  const defaults = api.usePlatformControllerDefaults({
    query: { enabled: !handover && can('userQuota') && can('quota') },
  });
  const q = api.usePlatformControllerUsers(),
    roles = api.usePlatformControllerRoles({
      query: { enabled: can('assign') && !handover },
    });
  const [created, refresh] = useState(0);
  const [term, set] = useState('');
  if (q.error || !q.data)
    return q.error ? (
      <Notice
        error={q.error}
        busy={q.isFetching}
        retry={() => void q.refetch()}
      />
    ) : (
      <LoadingState>正在读取系统用户…</LoadingState>
    );
  const users = q.data.data.filter(
    (u) =>
      [u.account, u.username, ...u.roleNames]
        .join(' ')
        .toLowerCase()
        .includes(term.trim().toLowerCase()) &&
      (!handover ||
        (u.id !== self && u.smsRegistered && !u.disabled && u.activated)),
  );
  return (
    <FieldStack>
      {handover && (
        <Card stack>
          <strong className="tw:flex tw:items-center tw:gap-sm">
            <Icon name="Handover" className="tw:text-accent" />
            选择接任人
          </strong>
          <p className="tw:text-secondary tw:text-label">
            仅列出已启用且验证过手机号的账号。交接后你将退出登录，双方原系统角色会被清空。
          </p>
        </Card>
      )}
      <SettingsHeading
        key={created}
        title={handover ? '可接任账号' : '用户列表'}
        count={users.length}
        term={term}
        setTerm={set}
        search="搜索账号、姓名或角色"
        create={can('admin') && !handover ? '新建用户' : undefined}
      >
        <Submit
          label="创建账号"
          done={() => {
            refresh((n) => n + 1);
            set('');
          }}
          save={(f) =>
            api.platformControllerCreateUser({
              account: read(f, 'account'),
              username: read(f, 'username'),
              password: f.get('password') as string,
            })
          }
        >
          <TextInput
            label="账号 · 字母开头，3–50 位"
            name="account"
            required
            pattern="[a-zA-Z][a-zA-Z0-9_.\-]{2,49}"
          />
          <TextInput label="姓名" name="username" required />
          <TextInput
            type="password"
            label="初始密码 · 8–72 位字母和数字组合"
            name="password"
            autoComplete="new-password"
            required
          />
          <small>创建后无系统角色和公寓权限。</small>
        </Submit>
      </SettingsHeading>
      {!users.length && (
        <ListEmpty
          message={handover ? '没有符合条件的已验证手机用户' : '没有匹配用户'}
          reset={term.trim() ? () => set('') : undefined}
        />
      )}
      {roles.error && (
        <Notice
          error={roles.error}
          busy={roles.isFetching}
          retry={() => void roles.refetch()}
        />
      )}
      {users.map((u) => (
        <SettingsRow
          key={u.id}
          icon={handover ? 'Handover' : 'User'}
          title={u.username + ' · ' + u.account}
          description={
            (u.grants.includes('admin')
              ? '系统管理员'
              : u.roleNames.join('、') || '无系统角色') +
            (handover
              ? ''
              : ' · 自有 ' + u.owned + ' 栋 · 加入 ' + u.joined + ' 栋')
          }
          status={
            <Tag
              compact
              tone={u.disabled ? 'error' : !u.activated ? 'warning' : 'success'}
            >
              {u.disabled
                ? '已停用'
                : !u.activated
                  ? '待激活'
                  : handover
                    ? '已验证'
                    : '正常'}
            </Tag>
          }
        >
          {handover ? (
            <Submit
              endsSession
              done={logout}
              label="确认交接"
              confirm={
                '将唯一管理员身份交给 ' +
                u.account +
                '，双方原系统角色将清空，确认继续？'
              }
              save={(f) =>
                api.platformControllerHandover(u.id, {
                  password: f.get('password') as string,
                })
              }
            >
              <TextInput
                label="当前管理员密码"
                autoComplete="current-password"
                type="password"
                name="password"
                required
              />
            </Submit>
          ) : (
            <>
              <QuotaUsage user={u} />
              {u.id !== self &&
                !u.grants.includes('admin') &&
                u.grants.every(can) && (
                  <>
                    {can('assign') &&
                      !roles.error &&
                      roles.data &&
                      (!u.smsRegistered || u.disabled || !u.activated) && (
                        <small>验证手机号并启用后才能分配角色</small>
                      )}
                    {can('assign') &&
                      u.smsRegistered &&
                      !u.disabled &&
                      u.activated &&
                      !roles.error &&
                      roles.data && (
                        <SettingsRow inline icon="Role" title="分配角色">
                          <Submit
                            label="保存授权"
                            save={(f) =>
                              api.platformControllerAssign(u.id, {
                                roleIds: f.getAll('roles').map(String),
                              })
                            }
                          >
                            {roles.data.data.roles
                              .filter(
                                (r) => r.enabled && r.permissions.every(can),
                              )
                              .map((r) => (
                                <TextInput
                                  key={r.id}
                                  label={r.name}
                                  type="checkbox"
                                  name="roles"
                                  value={r.id}
                                  defaultChecked={u.roleIds.includes(r.id)}
                                />
                              ))}
                          </Submit>
                        </SettingsRow>
                      )}
                    {can('userQuota') && (
                      <SettingsRow inline icon="Meter" title="个人配额">
                        <UserQuotaForm
                          user={u}
                          defaults={
                            can('quota') && !defaults.error
                              ? defaults.data?.data
                              : undefined
                          }
                        />
                      </SettingsRow>
                    )}
                    {can('status') && (
                      <SettingsRow inline icon="Lock" title="登录权限">
                        <Submit
                          danger={!u.disabled}
                          label={u.disabled ? '恢复用户' : '停用用户'}
                          confirm={
                            '确认' +
                            (u.disabled ? '恢复' : '停用') +
                            '账号 ' +
                            u.account +
                            ' 的登录权限？'
                          }
                          save={() =>
                            api.platformControllerStatus(u.id, {
                              enabled: u.disabled,
                            })
                          }
                        />
                      </SettingsRow>
                    )}
                  </>
                )}
            </>
          )}
        </SettingsRow>
      ))}
    </FieldStack>
  );
}

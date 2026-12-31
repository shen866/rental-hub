import { quotaLabel } from './platformLabels';
import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { ListEmpty, Notice } from '../../components/business';
import {
  Disclosure,
  FieldStack,
  SearchField,
  TextInput,
  LoadingState,
} from '../../components/ui';
import { read } from '../../lib/read';
import { Submit } from './Submit';
import { PlatformQuota } from './PlatformQuota';
import { reason, type Can } from './platformShared';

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
  const q = api.usePlatformControllerUsers(),
    roles = api.usePlatformControllerRoles({
      query: { enabled: can('assign') && !handover },
    });
  const [created, refresh] = useState(0);
  const [term, set] = useState('');
  if (!q.data)
    return q.error ? (
      <Notice error={q.error} />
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
        <small>
          仅可交接给已验证手机且正常使用的其他账号。交接将清空双方原系统角色。
        </small>
      )}
      {can('admin') && !handover && (
        <Disclosure summary="新建用户" key={created}>
          <Submit
            reason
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
                reason: reason(f),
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
        </Disclosure>
      )}
      <SearchField label="搜索账号、姓名或角色" value={term} onChange={set} />
      {!users.length && (
        <ListEmpty
          message={handover ? '没有符合条件的已验证手机用户' : '没有匹配用户'}
          reset={term.trim() ? () => set('') : undefined}
        />
      )}
      {roles.error && <Notice error={roles.error} />}
      {users.map((u) => (
        <Disclosure
          key={u.id}
          className="tw:wrap-anywhere"
          card
          summary={
            u.username + ' · ' + u.account + (u.disabled ? ' · 已停用' : '')
          }
        >
          {handover ? (
            <Submit
              endsSession
              done={logout}
              reason
              label="确认交接"
              confirm={
                '将唯一管理员身份交给 ' +
                u.account +
                '，双方原系统角色将清空，确认继续？'
              }
              save={(f) =>
                api.platformControllerHandover(u.id, {
                  reason: reason(f),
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
              <p>
                {u.grants.includes('admin')
                  ? '系统管理员'
                  : u.roleNames.join('、') || '无系统角色'}{' '}
                · 拥有 {u.owned}/{quotaLabel(u.apartments)} · 加入 {u.joined}
              </p>
              {u.id !== self &&
                !u.grants.includes('admin') &&
                u.grants.every(can) && (
                  <>
                    {can('assign') &&
                      roles.data &&
                      (!u.smsRegistered || u.disabled || !u.activated) && (
                        <small>验证手机号并启用后才能分配角色</small>
                      )}
                    {can('assign') &&
                      u.smsRegistered &&
                      !u.disabled &&
                      u.activated &&
                      roles.data && (
                        <Disclosure summary="分配角色">
                          <Submit
                            reason
                            label="保存授权"
                            save={(f) =>
                              api.platformControllerAssign(u.id, {
                                roleIds: f.getAll('roles').map(String),
                                reason: reason(f),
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
                        </Disclosure>
                      )}
                    {can('userQuota') && (
                      <Disclosure summary="个人配额">
                        <PlatformQuota
                          scope="user"
                          id={u.id}
                          values={u.overrides}
                        />
                      </Disclosure>
                    )}
                    {can('status') && (
                      <Disclosure summary="登录权限">
                        <Submit
                          reason
                          label={u.disabled ? '恢复用户' : '停用用户'}
                          confirm={
                            '确认' +
                            (u.disabled ? '恢复' : '停用') +
                            '账号 ' +
                            u.account +
                            ' 的登录权限？'
                          }
                          save={(f) =>
                            api.platformControllerStatus(u.id, {
                              enabled: u.disabled,
                              reason: reason(f),
                            })
                          }
                        />
                      </Disclosure>
                    )}
                  </>
                )}
            </>
          )}
        </Disclosure>
      ))}
    </FieldStack>
  );
}

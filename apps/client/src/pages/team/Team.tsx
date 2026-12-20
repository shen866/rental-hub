import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  apartmentAdminControllerInvite as invite,
  apartmentAdminControllerRevoke as revoke,
  apartmentAdminControllerDelegate as delegate,
  apartmentAdminControllerStatus as status,
  apartmentAdminControllerAssign as assign,
  apartmentAdminControllerRemove as remove,
  apartmentAdminControllerTransfer as transfer,
  apartmentAdminControllerCreateRole as createRole,
  apartmentAdminControllerUpdateRole as updateRole,
  apartmentAdminControllerRetireRole as retireRole,
  useApartmentAdminControllerTeamInfo,
  getApartmentAdminControllerTeamInfoQueryKey,
  type TeamMemberDto,
  type ApartmentRoleDto,
  type CredentialDto,
  type SuccessResponseDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import ActionError from '../../components/ActionError';
import Notice from '../../components/Notice';
import Drawer from '../../components/Drawer';
import RoleEditor from './RoleEditor';
import Assignment from './Assignment';
import { permissionName } from './permissions';

type Contact = { kind: 'assign' | 'transfer'; member: TeamMemberDto };
type Editor =
  Contact | { kind: 'invite' } | { kind: 'role'; role?: ApartmentRoleDto };
type Change = () => Promise<{ data: CredentialDto | SuccessResponseDto }>;
type Target = Awaited<
  ReturnType<ReturnType<typeof useScope>['scope']['enter']>
>;
function mask(value: string) {
  return value.replace(/(\d{3})\d{4}(\d{4})/g, '$1****$2');
}

/** 成员和岗位只使用当前公寓的身份。凭证仅在邀请生成后显示一次。 */
export default function Team({
  target,
  owner,
}: {
  target: Target;
  owner: boolean;
}) {
  const { refresh, scope, label } = useScope();
  const [tab, setTab] = useState('成员');
  const [keyword, search] = useState('');
  const [editor, edit] = useState<Editor>();
  const [credential, show] = useState<CredentialDto>();
  const team = useApartmentAdminControllerTeamInfo(
    target.queryOptions(getApartmentAdminControllerTeamInfoQueryKey()),
  );
  const change = useMutation({
    mutationFn: (run: Change) => run(),
    gcTime: 0,
    onSuccess: async ({ data }) => {
      if (editor?.kind === 'transfer') {
        refresh();
        return;
      }
      if ('token' in data) show(data);
      edit(undefined);
      await team.refetch();
    },
  });
  const { request } = target;
  const apartment = scope.apartments.find(
    (a) => a.apartmentId === target.apartmentId,
  );
  const title = label(apartment.apartmentId, apartment.name);
  const data = team.data?.data;
  const busy = change.isPending;
  function open(value?: Editor) {
    change.reset();
    edit(value);
  }
  /** 在二次确认中标明公寓和操作对象。 */
  function confirm(message: string, run: Change) {
    if (!busy && window.confirm(title + ' · ' + message)) change.mutate(run);
  }
  if (team.error) return <Notice error={team.error} retry={refresh} />;
  if (!data) return <Notice message="正在加载团队…" />;
  const members = data.members.filter((m) =>
    [m.username, m.account, ...m.roles]
      .join(' ')
      .toLowerCase()
      .includes(keyword.trim().toLowerCase()),
  );
  const full = data.memberLimit >= 0 && data.members.length >= data.memberLimit;
  return (
    <>
      <div className="line toolbar">
        {['成员', '邀请', '岗位'].map((t) => (
          <button
            key={t}
            aria-pressed={tab === t}
            disabled={busy}
            onClick={() => {
              setTab(t);
              change.reset();
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {!editor && <ActionError error={change.error} />}
      {change.isSuccess && !credential && <small role="status">已保存</small>}
      {tab !== '岗位' && (
        <div className="line">
          <b>
            成员 {data.members.length} /{' '}
            {data.memberLimit < 0 ? '不限' : data.memberLimit}
          </b>
          <button
            disabled={busy || full}
            onClick={() => open({ kind: 'invite' })}
          >
            {full ? '已达成员上限' : '邀请成员'}
          </button>
        </div>
      )}
      {tab === '成员' && (
        <>
          <input
            type="search"
            aria-label="搜索成员"
            placeholder="姓名、账号或岗位"
            value={keyword}
            onChange={(e) => search(e.target.value)}
          />
          {!members.length && <Notice message="没有匹配的成员" />}
          <div className="cards">
            {members.map((m) => {
              const id = m.membershipId;
              const who = m.username + '（' + mask(m.account) + '）';
              const toggle = m.disabled ? '恢复成员' : '停用成员';
              const grant = m.canManageMembers
                ? '收回成员管理'
                : '授予成员管理';
              return (
                <article key={id} className="card stack">
                  <h3>{who}</h3>
                  <small>
                    {m.isOwner ? '所有者' : m.roles.join('、')}
                    {m.disabled && ' · 已停用'}
                    {m.canManageMembers && ' · 可管理成员'}
                  </small>
                  {m.manageable && id !== apartment.membershipId && (
                    <fieldset disabled={busy} className="teamActions">
                      <button
                        onClick={() => open({ kind: 'assign', member: m })}
                      >
                        调整岗位
                      </button>
                      <button
                        onClick={() =>
                          confirm(toggle + ' ' + who + '？', () =>
                            status(id, { disabled: !m.disabled }, request),
                          )
                        }
                      >
                        {toggle}
                      </button>
                      {owner && (m.canTakeOwnership || m.canManageMembers) && (
                        <button
                          onClick={() =>
                            confirm(grant + ' · ' + who + '？', () =>
                              delegate(
                                id,
                                { enabled: !m.canManageMembers },
                                request,
                              ),
                            )
                          }
                        >
                          {grant}
                        </button>
                      )}
                      {owner && m.canTakeOwnership && (
                        <button
                          onClick={() => open({ kind: 'transfer', member: m })}
                        >
                          交接所有权
                        </button>
                      )}
                      <button
                        className="danger"
                        onClick={() =>
                          confirm('将 ' + who + ' 移出本公寓？', () =>
                            remove(id, request),
                          )
                        }
                      >
                        移出本公寓
                      </button>
                    </fieldset>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}
      {tab === '邀请' &&
        (!data.invitations.length ? (
          <Notice message="暂无待接受邀请" />
        ) : (
          data.invitations.map((i) => (
            <article key={i.id} className="card">
              <h3>
                {mask(i.account)} · {i.roles.join('、')}
              </h3>
              <p>有效期至 {new Date(i.expiresAt).toLocaleString()}</p>
              <button
                disabled={busy}
                onClick={() =>
                  confirm('撤销对 ' + mask(i.account) + ' 的邀请？', () =>
                    revoke(i.id, request),
                  )
                }
              >
                撤销邀请
              </button>
            </article>
          ))
        ))}
      {tab === '岗位' && (
        <>
          {owner && (
            <button
              className="primary"
              disabled={busy}
              onClick={() => open({ kind: 'role' })}
            >
              新增岗位
            </button>
          )}
          <div className="cards">
            {data.roles.map((r) => (
              <article className="card" key={r.id}>
                <h3>
                  {r.name} · {r.system ? '系统' : '自定义'}
                </h3>
                <p>
                  {r.permissions.map(permissionName).join('、') || '暂无权限'}
                </p>
                {owner && !r.system && (
                  <div className="line">
                    <button
                      disabled={busy}
                      onClick={() => open({ kind: 'role', role: r })}
                    >
                      编辑岗位
                    </button>
                    <button
                      className="danger"
                      disabled={busy}
                      onClick={() =>
                        confirm('停用岗位「' + r.name + '」？', () =>
                          retireRole(r.id, request),
                        )
                      }
                    >
                      停用岗位
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
          {owner && (
            <details className="card">
              <summary>岗位变更记录（{data.history.length}）</summary>
              {data.history.map((h, i) => (
                <p key={i}>
                  {new Date(h.createdAt).toLocaleString()} · {h.actor} ·{' '}
                  {h.action === 'role.save' ? '保存' : '停用'} {h.name} ·{' '}
                  {h.permissions?.map(permissionName).join('、')}
                </p>
              ))}
            </details>
          )}
        </>
      )}
      {credential && (
        <Drawer
          title="邀请凭证"
          onClose={() => {
            show(undefined);
            change.reset();
          }}
        >
          <b>{title}</b>
          <small>
            仅显示一次，请私下交给受邀人。有效期至{' '}
            {new Date(credential.expiresAt).toLocaleString()}。
          </small>
          <code className="card">{credential.token}</code>
        </Drawer>
      )}
      {editor && (
        <Drawer
          title={
            editor.kind === 'role'
              ? editor.role
                ? '编辑岗位'
                : '新增岗位'
              : editor.kind === 'invite'
                ? '邀请成员'
                : editor.kind === 'assign'
                  ? '调整岗位'
                  : '交接所有权'
          }
          onClose={() => open()}
        >
          <b>
            {title}
            {'member' in editor &&
              ' · ' +
                editor.member.username +
                ' ' +
                mask(editor.member.account)}
          </b>
          <ActionError error={change.error} />
          <fieldset disabled={busy}>
            {editor.kind === 'role' ? (
              <RoleEditor
                role={editor.role}
                catalog={data.catalog}
                save={(input) =>
                  change.mutate(() =>
                    editor.role
                      ? updateRole(editor.role.id, input, request)
                      : createRole(input, request),
                  )
                }
              />
            ) : editor.kind === 'transfer' ? (
              <form
                className="stack"
                onSubmit={(e) => {
                  e.preventDefault();
                  const password = new FormData(e.currentTarget).get(
                    'password',
                  ) as string;
                  confirm(
                    '确认交接给 ' +
                      editor.member.username +
                      '？你将成为管理员。',
                    () =>
                      transfer(
                        editor.member.membershipId,
                        { password },
                        request,
                      ),
                  );
                }}
              >
                <label>
                  交接后你将成为管理员，请输入本人密码
                  <input
                    type="password"
                    name="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
                <button className="primary">确认交接</button>
              </form>
            ) : (
              <Assignment
                roles={data.roles}
                member={editor.kind === 'assign' ? editor.member : undefined}
                save={(input, phone) =>
                  change.mutate(() =>
                    editor.kind === 'invite'
                      ? invite({ ...input, phone }, request)
                      : assign(editor.member.membershipId, input, request),
                  )
                }
              />
            )}
          </fieldset>
        </Drawer>
      )}
    </>
  );
}

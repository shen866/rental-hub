import { useConfirmation } from '../../components/ui/Confirmation';
import { LoadingState, CardGrid, Card } from '../../components/ui/Layout';
import { SearchBar, TextInput } from '../../components/ui/Inputs';
import { Button, Segments } from '../../components/ui/Controls';
import { useState } from 'react';
import { MemberRow } from '../../components/business/MemberRow';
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
import ActionError from '../../components/business/ActionError';
import Notice from '../../components/ui/Notice';
import Drawer from '../../components/ui/Drawer';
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
  const askUser = useConfirmation();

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
    if (!busy)
      void askUser(title + ' · ' + message).then((ok) => {
        if (ok) change.mutate(run);
      });
  }
  if (team.error) return <Notice error={team.error} retry={refresh} />;
  if (!data) return <LoadingState>正在加载团队…</LoadingState>;
  const members = data.members.filter((m) =>
    [m.username, m.account, ...m.roles]
      .join(' ')
      .toLowerCase()
      .includes(keyword.trim().toLowerCase()),
  );
  const full = data.memberLimit >= 0 && data.members.length >= data.memberLimit;
  return (
    <>
      <Segments
        label="团队管理"
        disabled={busy}
        items={['成员', '邀请', '岗位']}
        value={tab}
        onChange={(v) => {
          setTab(v);
          change.reset();
        }}
      />
      {!editor && <ActionError error={change.error} />}
      {change.isSuccess && !credential && <small role="status">已保存</small>}
      {tab !== '岗位' && (
        <div className="line">
          <b>
            成员 {data.members.length} /{' '}
            {data.memberLimit < 0 ? '不限' : data.memberLimit}
          </b>
          <Button
            variant="link"
            disabled={busy || full}
            onClick={() => open({ kind: 'invite' })}
          >
            {full ? '已达成员上限' : '邀请成员'}
          </Button>
        </div>
      )}
      {tab === '成员' && (
        <>
          <SearchBar
            type="search"
            aria-label="搜索成员"
            placeholder="姓名、账号或岗位"
            value={keyword}
            onChange={(e) => search(e.target.value)}
          />
          {!members.length && <Notice message="没有匹配的成员" />}
          <CardGrid>
            {members.map((m) => {
              const id = m.membershipId;
              const who = m.username + '（' + mask(m.account) + '）';
              const toggle = m.disabled ? '恢复成员' : '停用成员';
              const grant = m.canManageMembers
                ? '收回成员管理'
                : '授予成员管理';
              return (
                <MemberRow key={id} member={m} title={who}>
                  {' '}
                  {m.manageable && id !== apartment.membershipId && (
                    <fieldset disabled={busy} className="teamActions">
                      <Button
                        variant="link"
                        onClick={() => open({ kind: 'assign', member: m })}
                      >
                        调整岗位
                      </Button>
                      <Button
                        variant="link"
                        onClick={() =>
                          confirm(toggle + ' ' + who + '？', () =>
                            status(id, { disabled: !m.disabled }, request),
                          )
                        }
                      >
                        {toggle}
                      </Button>
                      {owner && (m.canTakeOwnership || m.canManageMembers) && (
                        <Button
                          variant="link"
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
                        </Button>
                      )}
                      {owner && m.canTakeOwnership && (
                        <Button
                          variant="link"
                          onClick={() => open({ kind: 'transfer', member: m })}
                        >
                          交接所有权
                        </Button>
                      )}
                      <Button
                        variant="danger"
                        onClick={() =>
                          confirm('将 ' + who + ' 移出本公寓？', () =>
                            remove(id, request),
                          )
                        }
                      >
                        移出本公寓
                      </Button>
                    </fieldset>
                  )}
                </MemberRow>
              );
            })}
          </CardGrid>
        </>
      )}
      {tab === '邀请' &&
        (!data.invitations.length ? (
          <Notice message="暂无待接受邀请" />
        ) : (
          data.invitations.map((i) => (
            <Card key={i.id}>
              <h3>
                {mask(i.account)} · {i.roles.join('、')}
              </h3>
              <p>有效期至 {new Date(i.expiresAt).toLocaleString()}</p>
              <Button
                variant="link"
                disabled={busy}
                onClick={() =>
                  confirm('撤销对 ' + mask(i.account) + ' 的邀请？', () =>
                    revoke(i.id, request),
                  )
                }
              >
                撤销邀请
              </Button>
            </Card>
          ))
        ))}
      {tab === '岗位' && (
        <>
          {owner && (
            <Button disabled={busy} onClick={() => open({ kind: 'role' })}>
              新增岗位
            </Button>
          )}
          <CardGrid>
            {data.roles.map((r) => (
              <Card key={r.id}>
                <h3>
                  {r.name} · {r.system ? '系统' : '自定义'}
                </h3>
                <p>
                  {r.permissions.map(permissionName).join('、') || '暂无权限'}
                </p>
                {owner && !r.system && (
                  <div className="line">
                    <Button
                      variant="link"
                      disabled={busy}
                      onClick={() => open({ kind: 'role', role: r })}
                    >
                      编辑岗位
                    </Button>
                    <Button
                      variant="danger"
                      disabled={busy}
                      onClick={() =>
                        confirm('停用岗位「' + r.name + '」？', () =>
                          retireRole(r.id, request),
                        )
                      }
                    >
                      停用岗位
                    </Button>
                  </div>
                )}
              </Card>
            ))}
          </CardGrid>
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
                  <TextInput
                    type="password"
                    name="password"
                    autoComplete="current-password"
                    required
                  />
                </label>
                <Button type="submit">确认交接</Button>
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

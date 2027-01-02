import { actionRowClasses } from '@rental-hub/ui/styles';
import {
  apartmentAdminControllerAssign as assign,
  apartmentAdminControllerCreateRole as createRole,
  apartmentAdminControllerDelegate as delegate,
  getApartmentAdminControllerTeamInfoQueryKey,
  apartmentAdminControllerInvite as invite,
  apartmentAdminControllerRemove as remove,
  apartmentAdminControllerRetireRole as retireRole,
  apartmentAdminControllerRevoke as revoke,
  apartmentAdminControllerStatus as status,
  apartmentAdminControllerTransfer as transfer,
  apartmentAdminControllerUpdateRole as updateRole,
  useApartmentAdminControllerTeamInfo,
  type ApartmentRoleDto,
  type CredentialDto,
  type SuccessResponseDto,
  type TeamMemberDto,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useApartmentLabel } from '../../auth/useApartmentLabel';
import { useScope } from '../../auth/useScope';
import { apartmentHeaderClasses } from '../../components/business/styles';
import { ListEmpty, Notice, OperationError } from '../../components/business';
import {
  DrawerFooter,
  Button,
  Card,
  Disclosure,
  Drawer,
  FieldStack,
  Flex,
  FormStack,
  Grid,
  LoadingState,
  SearchField,
  Segments,
  TextInput,
  useConfirmation,
  useSuccess,
  Empty,
} from '@rental-hub/ui';
import Assignment from './Assignment';
import { MemberRow } from './MemberRow';
import { PermissionSummary } from './PermissionSummary';
import { businessTime } from '../../lib/today';
import RoleEditor from './RoleEditor';

const tabs = [
  { value: 'members', label: '成员' },
  { value: 'invitations', label: '邀请' },
  { value: 'roles', label: '岗位' },
] as const;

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

  const { refresh, scope } = useScope();
  const [tab, setTab] = useState<(typeof tabs)[number]['value']>('members');
  const [keyword, search] = useState('');
  const [editor, edit] = useState<Editor>();
  const [credential, show] = useState<CredentialDto>();
  const team = useApartmentAdminControllerTeamInfo(
    target.queryOptions(getApartmentAdminControllerTeamInfoQueryKey()),
  );
  const success = useSuccess();
  const change = useMutation({
    mutationFn: (run: Change) => run(),
    gcTime: 0,
    onSuccess: async ({ data }) => {
      if (editor?.kind === 'transfer') {
        refresh();
        return;
      }
      if ('token' in data) show(data);
      else success('已保存');
      edit(undefined);
      await team.refetch();
    },
  });
  const { request } = target;
  const apartment = scope.apartments.find(
    (a) => a.apartmentId === target.apartmentId,
  );
  const title = useApartmentLabel(target.apartmentId);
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
      <section className={apartmentHeaderClasses}>
        <h2>{title}</h2>
        <p>
          成员 {data.members.length} /{' '}
          {data.memberLimit < 0 ? '不限' : data.memberLimit} · 待接受{' '}
          {data.invitations.length}
        </p>
      </section>
      <Segments
        className=""
        label="团队管理"
        disabled={busy}
        items={tabs}
        value={tab}
        onChange={(v) => {
          setTab(v);
          change.reset();
        }}
      />
      {!editor && <OperationError error={change.error} />}
      {tab !== 'roles' && (
        <Button
          appearance="link"
          disabled={busy || full}
          onClick={() => open({ kind: 'invite' })}
        >
          {full ? '已达成员上限' : '邀请成员'}
        </Button>
      )}
      {tab === 'members' && (
        <>
          <SearchField
            aria-label="搜索成员"
            placeholder="姓名、账号或岗位"
            value={keyword}
            onChange={search}
          />
          {!members.length && (
            <ListEmpty
              message="没有匹配的成员"
              reset={keyword.trim() ? () => search('') : undefined}
            />
          )}
          <Grid>
            {members.map((m) => {
              const id = m.membershipId;
              const who = m.username + '（' + mask(m.account) + '）';
              const toggle = m.disabled ? '恢复成员' : '停用成员';
              const grant = m.canManageMembers
                ? '收回成员管理'
                : '授予成员管理';
              return (
                <MemberRow key={id} member={m} title={who}>
                  {m.manageable && id !== apartment.membershipId && (
                    <FieldStack
                      variant="plain"
                      disabled={busy}
                      className={actionRowClasses + ' tw:items-start'}
                    >
                      <Button
                        appearance="link"
                        onClick={() => open({ kind: 'assign', member: m })}
                      >
                        调整岗位
                      </Button>
                      <Disclosure
                        summary="更多操作"
                        className="tw:flex-1 tw:min-w-fit"
                      >
                        <div className={actionRowClasses}>
                          <Button
                            appearance="link"
                            onClick={() =>
                              confirm(toggle + ' ' + who + '？', () =>
                                status(id, { disabled: !m.disabled }, request),
                              )
                            }
                          >
                            {toggle}
                          </Button>
                          {owner &&
                            (m.canTakeOwnership || m.canManageMembers) && (
                              <Button
                                appearance="link"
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
                              appearance="link"
                              onClick={() =>
                                open({ kind: 'transfer', member: m })
                              }
                            >
                              交接所有权
                            </Button>
                          )}
                          <Button
                            appearance="plain"
                            tone="danger"
                            onClick={() =>
                              confirm('将 ' + who + ' 移出本公寓？', () =>
                                remove(id, request),
                              )
                            }
                          >
                            移出本公寓
                          </Button>
                        </div>
                      </Disclosure>
                    </FieldStack>
                  )}
                </MemberRow>
              );
            })}
          </Grid>
        </>
      )}
      {tab === 'invitations' &&
        (!data.invitations.length ? (
          <Empty>暂无待接受邀请</Empty>
        ) : (
          data.invitations.map((i) => (
            <Card key={i.id}>
              <h3>
                {mask(i.account)} · {i.roles.join('、')}
              </h3>
              <p>有效期至 {businessTime(i.expiresAt)}</p>
              <Button
                appearance="link"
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
      {tab === 'roles' && (
        <>
          {owner && (
            <Button disabled={busy} onClick={() => open({ kind: 'role' })}>
              新增岗位
            </Button>
          )}
          <Grid>
            {data.roles
              .filter((r) => !r.system || !r.code.startsWith('partner_'))
              .map((r) => (
                <Card stack key={r.id}>
                  <h3 className="tw:wrap-anywhere">
                    {r.name} · {r.system ? '系统' : '自定义'}
                  </h3>
                  <PermissionSummary codes={r.permissions} />
                  {owner && !r.system && (
                    <Flex align="center" justify="space-between" gap="sm" wrap>
                      <Button
                        appearance="link"
                        disabled={busy}
                        onClick={() => open({ kind: 'role', role: r })}
                      >
                        编辑岗位
                      </Button>
                      <Disclosure summary="更多操作">
                        <Button
                          appearance="plain"
                          tone="danger"
                          disabled={busy}
                          onClick={() =>
                            confirm('停用岗位「' + r.name + '」？', () =>
                              retireRole(r.id, request),
                            )
                          }
                        >
                          停用岗位
                        </Button>
                      </Disclosure>
                    </Flex>
                  )}
                </Card>
              ))}
          </Grid>
          {owner && (
            <Disclosure
              card
              summary={<>岗位变更记录（{data.history.length}）</>}
            >
              {data.history.map((h, i) => (
                <div key={i} className="tw:py-sm tw:wrap-anywhere">
                  <small>
                    {businessTime(h.createdAt)} · {h.actor}
                  </small>
                  <p>
                    {h.action === 'role.save' ? '保存' : '停用'}岗位 · {h.name}
                  </p>
                  {h.permissions && <PermissionSummary codes={h.permissions} />}
                </div>
              ))}
            </Disclosure>
          )}
        </>
      )}
      {credential && (
        <Drawer
          busy={change.isPending}
          title="邀请凭证"
          onClose={() => {
            show(undefined);
            change.reset();
          }}
        >
          <Flex
            direction="column"
            gap="md"
            className="tw:min-w-0 tw:wrap-anywhere"
          >
            <b>{title}</b>
            <small>
              仅显示一次，请私下交给受邀人。有效期至{' '}
              {businessTime(credential.expiresAt)}。
            </small>
            <Card>
              <code className="tw:block tw:break-all tw:select-all">
                {credential.token}
              </code>
            </Card>
          </Flex>
        </Drawer>
      )}
      {editor && (
        <Drawer
          size="large"
          busy={change.isPending}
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
          <OperationError error={change.error} />
          <FieldStack variant="plain" disabled={busy}>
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
              <FormStack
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
                <TextInput
                  label="交接后你将成为管理员，请输入本人密码"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                />
                <DrawerFooter>
                  <Button type="submit">确认交接</Button>
                </DrawerFooter>
              </FormStack>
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
          </FieldStack>
        </Drawer>
      )}
    </>
  );
}

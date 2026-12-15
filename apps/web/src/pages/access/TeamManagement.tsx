import usePageState from '../../hooks/usePageState';
import dayjs from 'dayjs';
import { useState } from 'react';
import {
  Button,
  Card,
  Input,
  Toast,
  Dialog,
  Tabs,
  SearchBar,
} from 'antd-mobile';
import { useMutation } from '@tanstack/react-query';
import {
  useApartmentAdminControllerTeamInfo,
  apartmentAdminControllerInvite,
  apartmentAdminControllerDelegate,
  apartmentAdminControllerRevoke,
  apartmentAdminControllerAssign,
  apartmentAdminControllerTransfer,
  apartmentAdminControllerRemove,
  apartmentAdminControllerStatus,
  apartmentAdminControllerCreateRole,
  apartmentAdminControllerUpdateRole,
  apartmentAdminControllerRetireRole,
  type TeamMemberDto,
  type CredentialDto,
  type ApartmentRoleDto,
} from '@rental-hub/api-client';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import Form from '../../components/Form';
import Selector from '../../components/Selector';
import { getErrorMessage } from '../../lib/format';
import { permissionDetails } from '../settings/team/roles/permission-details';
import CredentialNotice from './CredentialNotice';

type Edit =
  | { kind: 'assign' | 'transfer'; member: TeamMemberDto }
  | { kind: 'invite' }
  | { kind: 'role'; role?: ApartmentRoleDto };
type Change = () => Promise<{ data: CredentialDto | { success: boolean } }>;

/** 成员使用关系编号，邀请和岗位变更共用权限预览。 */
export default function TeamManagement({
  owner,
  request,
  epoch,
  leave,
  onEdit,
}: {
  owner: boolean;
  request: RequestInit;
  epoch: string;
  leave: () => void;
  onEdit: (editing: boolean) => void;
}) {
  const [tab, setTab] = usePageState('tab', 'members');
  const [edit, setEdit] = useState<Edit>();
  const [credential, setCredential] = useState<CredentialDto>();
  const [primary, setPrimary] = useState<string[]>([]);
  const [extra, setExtra] = useState<string[]>([]);
  const team = useApartmentAdminControllerTeamInfo({
    request,
    query: { queryKey: ['apartment', epoch, 'team'], retry: false },
  });
  const change = useMutation({
    mutationFn: (run: Change) => run(),
    gcTime: 0,
    onError: (e) => Toast.show(getErrorMessage(e)),
    onSuccess: async ({ data }) => {
      if (edit?.kind === 'transfer') {
        leave();
        return;
      }
      if ('token' in data) setCredential(data);
      else Toast.show('已保存');
      setEdit(undefined);
      onEdit(false);
      await team.refetch();
    },
  });
  const data = team.data?.data;
  const [keyword, setKeyword] = usePageState('memberSearch', '');
  const members = data?.members.filter((member) =>
    [
      member.username,
      member.account,
      member.isOwner ? '所有者' : '',
      ...member.roles,
    ]
      .join(' ')
      .toLowerCase()
      .includes(keyword.trim().toLowerCase()),
  );
  const options = (data?.roles ?? [])
    .filter((r) => r.assignable)
    .map((r) => ({
      label: r.name,
      value: r.id,
    }));
  const permissions = [
    ...new Set(
      data?.roles
        .filter((r) => [...primary, ...extra].includes(r.id))
        .flatMap((r) => r.permissions),
    ),
  ];
  const label = (p: string) =>
    permissionDetails[p]?.label ?? (p === 'settings:manage' ? '经营设置' : p);
  function open(value: Edit) {
    setEdit(value);
    setPrimary(value.kind === 'assign' ? [value.member.roleId] : []);
    setExtra(value.kind === 'assign' ? value.member.additionalRoleIds : []);
    onEdit(true);
  }
  /** 确认目标成员后再提交操作。 */
  async function confirm(title: string, run: Change) {
    if (
      await Dialog.confirm({
        title,
        confirmText: '确认变更',
        cancelText: '取消',
      })
    )
      change.mutate(run);
  }
  const busy = change.isPending;
  if (credential)
    return (
      <CredentialNotice
        value={credential}
        close={() => {
          setCredential(undefined);
          change.reset();
        }}
      />
    );
  if (edit)
    return (
      <Card
        className="card-frame"
        title={
          edit.kind === 'invite'
            ? '邀请成员'
            : edit.kind === 'role'
              ? '自定义岗位'
              : edit.member.username +
                ' · ' +
                (edit.kind === 'transfer' ? '交接所有权' : '调整岗位')
        }
      >
        <Form
          className="card-full-width"
          key={edit.kind}
          inlineFooter
          initialValues={edit.kind === 'role' ? edit.role : undefined}
          onFinish={(values: {
            account: string;
            password: string;
            name: string;
            permissions?: string[];
          }) => {
            if (edit.kind === 'transfer') {
              change.mutate(() =>
                apartmentAdminControllerTransfer(
                  edit.member.membershipId,
                  { password: values.password },
                  request,
                ),
              );
              return;
            }
            if (edit.kind === 'role') {
              const dto = {
                name: values.name,
                permissions: values.permissions ?? [],
              };
              const id = edit.role?.id;
              change.mutate(() =>
                id
                  ? apartmentAdminControllerUpdateRole(id, dto, request)
                  : apartmentAdminControllerCreateRole(dto, request),
              );
              return;
            }
            if (!primary.length) {
              Toast.show('请选择主岗位');
              return;
            }
            const roles = { roleId: primary[0], additionalRoleIds: extra };
            change.mutate(() =>
              edit.kind === 'invite'
                ? apartmentAdminControllerInvite(
                    { ...roles, account: values.account },
                    request,
                  )
                : apartmentAdminControllerAssign(
                    edit.member.membershipId,
                    roles,
                    request,
                  ),
            );
          }}
          footer={
            <div className="flex items-center justify-end gap-3">
              <Button
                disabled={busy}
                onClick={() => {
                  setEdit(undefined);
                  onEdit(false);
                }}
              >
                取消
              </Button>
              <Form.Submit color="primary" disabled={busy}>
                {edit.kind === 'transfer'
                  ? '确认交接'
                  : edit.kind === 'invite'
                    ? '发出邀请'
                    : '保存岗位'}
              </Form.Submit>
            </div>
          }
        >
          {edit.kind === 'transfer' ? (
            <Form.Item
              name="password"
              label="请输入本人密码，交接后你将成为管理员"
              rules={[{ required: true }]}
            >
              <Input
                className="field-input"
                type="password"
                autoComplete="current-password"
              />
            </Form.Item>
          ) : edit.kind === 'role' ? (
            <>
              <Form.Item
                name="name"
                label="岗位名称"
                rules={[{ required: true }]}
              >
                <Input className="field-input" maxLength={50} />
              </Form.Item>
              <Form.Item name="permissions" label="岗位权限">
                <Selector
                  multiple
                  options={(data?.catalog ?? []).map((value) => ({
                    value,
                    label: label(value),
                  }))}
                />
              </Form.Item>
            </>
          ) : (
            <>
              {edit.kind === 'invite' && (
                <Form.Item
                  name="account"
                  label="对方登录账号"
                  rules={[{ required: true }]}
                >
                  <Input
                    className="field-input"
                    placeholder="输入对方已注册的账号"
                    autoComplete="off"
                  />
                </Form.Item>
              )}
              <Form.Item label="主岗位" required>
                <Selector
                  options={options}
                  value={primary}
                  onChange={(v) => {
                    setPrimary(v);
                    setExtra([]);
                  }}
                />
              </Form.Item>
              {primary.length > 0 &&
                data?.roles.find((r) => r.id === primary[0])?.code !==
                  'partner' && (
                  <Form.Item label="附加岗位">
                    <Selector
                      multiple
                      options={options.filter(
                        (o) =>
                          o.value !== primary[0] &&
                          data?.roles.find((r) => r.id === o.value)?.code !==
                            'partner',
                      )}
                      value={extra}
                      onChange={setExtra}
                    />
                  </Form.Item>
                )}
              {primary.length > 0 && (
                <section className="mx-4 py-3 px-3 rounded-ui-card bg-page">
                  <h3>生效权限 · {permissions.length} 项</h3>
                  <p className="mt-2 text-ui-secondary leading-ui-body text-muted">
                    {permissions.map(label).join('、') || '暂无权限'}
                  </p>
                </section>
              )}
            </>
          )}
        </Form>
      </Card>
    );
  return (
    <AsyncContent
      loading={team.isLoading}
      error={team.error}
      onRetry={() => void team.refetch()}
    >
      <Tabs
        className="content-tabs"
        activeLineMode="fixed"
        aria-label="成员管理"
        activeKey={tab}
        onChange={setTab}
      >
        <Tabs.Tab className="tab-item" title="成员" key="members" />
        <Tabs.Tab className="tab-item" title="待接受邀请" key="invites" />
        {owner && (
          <Tabs.Tab className="tab-item" title="岗位权限" key="roles" />
        )}
      </Tabs>
      {tab !== 'roles' && (
        <Card
          className="card-frame"
          title={tab === 'members' ? '公寓成员' : '已发出的邀请'}
          extra={
            <Button
              size="small"
              color="primary"
              disabled={busy}
              onClick={() => open({ kind: 'invite' })}
            >
              邀请成员
            </Button>
          }
        >
          {tab === 'members' && data && (
            <>
              <SearchBar
                className="field-search"
                value={keyword}
                onChange={setKeyword}
                placeholder="搜索成员、账号或岗位"
              />
              <p className="mt-2 supporting-text">
                {members?.length
                  ? '共 ' + members.length + ' 位成员'
                  : '没有匹配的成员'}
              </p>
            </>
          )}
          {tab === 'members' &&
            members?.map((member) => {
              const id = member.membershipId;
              return (
                <div
                  className="py-3 break-all border-0 border-b border-solid border-line last:border-b-0"
                  key={id}
                >
                  <div className="flex gap-3 items-center">
                    <span
                      className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-info text-primary font-semibold"
                      aria-hidden="true"
                    >
                      {Array.from(member.username || member.account)[0]}
                    </span>
                    <div className="min-w-0 flex-1">
                      <strong>{member.username}</strong>
                      <p className="text-ui-meta text-muted">
                        {member.account}
                      </p>
                    </div>
                    <span className="text-ui-secondary text-muted max-w-[46%] text-end">
                      {member.isOwner ? '所有者' : member.roles.join('、')}
                      {member.disabled ? ' · 已停用' : ''}
                    </span>
                  </div>
                  {member.manageable && (
                    <div className="mt-3 flex justify-end gap-2 flex-wrap">
                      <Button
                        disabled={busy}
                        size="small"
                        onClick={() => open({ kind: 'assign', member })}
                      >
                        调整岗位
                      </Button>
                      <Button
                        disabled={busy}
                        size="small"
                        onClick={() =>
                          void confirm(
                            (member.disabled ? '恢复' : '停用') +
                              member.username +
                              '的本公寓身份？',
                            () =>
                              apartmentAdminControllerStatus(
                                id,
                                { disabled: !member.disabled },
                                request,
                              ),
                          )
                        }
                      >
                        {member.disabled ? '恢复成员' : '停用成员'}
                      </Button>
                      {owner &&
                        (member.canTakeOwnership ||
                          member.canManageMembers) && (
                          <Button
                            disabled={busy}
                            size="small"
                            onClick={() =>
                              void confirm(
                                (member.canManageMembers ? '收回' : '授予') +
                                  member.username +
                                  '的成员管理权限？',
                                () =>
                                  apartmentAdminControllerDelegate(
                                    id,
                                    { enabled: !member.canManageMembers },
                                    request,
                                  ),
                              )
                            }
                          >
                            {member.canManageMembers
                              ? '收回成员管理'
                              : '授予成员管理'}
                          </Button>
                        )}
                      {owner && member.canTakeOwnership && (
                        <Button
                          disabled={busy}
                          size="small"
                          onClick={() => open({ kind: 'transfer', member })}
                        >
                          交接所有权
                        </Button>
                      )}
                      <Button
                        disabled={busy}
                        size="small"
                        color="danger"
                        fill="outline"
                        onClick={() =>
                          void confirm(
                            '仅将' +
                              member.username +
                              '移出本公寓，其他公寓不受影响。',
                            () => apartmentAdminControllerRemove(id, request),
                          )
                        }
                      >
                        移出本公寓
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          {tab === 'invites' && data?.invitations.length === 0 && (
            <p className="supporting-text">暂无待接受邀请</p>
          )}
          {tab === 'invites' &&
            data?.invitations.map((item) => (
              <div className="py-2 break-all" key={item.id}>
                {item.account} · {item.roles.join('、')}{' '}
                <Button
                  size="small"
                  disabled={busy}
                  onClick={() =>
                    void confirm('撤销该邀请？', () =>
                      apartmentAdminControllerRevoke(item.id, request),
                    )
                  }
                >
                  撤销邀请
                </Button>
              </div>
            ))}
        </Card>
      )}
      {tab === 'roles' && owner && (
        <Card
          className="card-frame"
          title="岗位权限"
          extra={
            <Button
              size="small"
              disabled={busy}
              onClick={() => open({ kind: 'role' })}
            >
              新增岗位
            </Button>
          }
        >
          {data?.roles.map((role) => (
            <div key={role.id} className="py-2">
              <strong>{role.name}</strong>{' '}
              {!role.system && (
                <>
                  <Button
                    disabled={busy}
                    size="mini"
                    onClick={() => open({ kind: 'role', role })}
                  >
                    编辑岗位
                  </Button>
                  <Button
                    disabled={busy}
                    size="mini"
                    color="danger"
                    fill="none"
                    onClick={() =>
                      void confirm('删除岗位「' + role.name + '」？', () =>
                        apartmentAdminControllerRetireRole(role.id, request),
                      )
                    }
                  >
                    删除岗位
                  </Button>
                </>
              )}
              <p className="supporting-text">
                {role.permissions.map(label).join('、')}
              </p>
            </div>
          ))}
        </Card>
      )}
      {tab === 'roles' && owner && !!data?.history.length && (
        <Card className="card-frame" title="最近岗位变更">
          {data.history.map((h, index) => (
            <div key={index} className="py-2">
              <strong>
                {h.actor} · {h.action === 'role.retire' ? '删除' : '保存'}
                {h.name}
              </strong>
              <p className="supporting-text">
                {dayjs(h.createdAt).format('YYYY-MM-DD HH:mm')} ·{' '}
                {h.permissions.map(label).join('、')}
              </p>
            </div>
          ))}
        </Card>
      )}
    </AsyncContent>
  );
}

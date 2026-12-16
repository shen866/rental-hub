import { RightOutline } from 'antd-mobile-icons';
import ActionCard from '../../components/ActionCard';
import usePageState from '../../hooks/usePageState';
import dayjs from 'dayjs';
import { useState } from 'react';
import {
  Button,
  Card,
  Checkbox,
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
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import Form from '../../components/Form';
import Selector from '../../components/Selector';
import { maskPhone, getErrorMessage } from '../../lib/format';
import { permissionDetails } from '../settings/team/roles/permission-details';
import CredentialNotice from './CredentialNotice';

type Edit =
  | { kind: 'assign' | 'transfer'; member: TeamMemberDto }
  | { kind: 'invite' }
  | { kind: 'role'; role?: ApartmentRoleDto };
type Change = () => Promise<{ data: CredentialDto | { success: boolean } }>;

const scopes = [
  ['房源', 'apartment', 'room'],
  ['租约', 'lease', 'contract', 'contract_photo', 'checkout'],
  ['账单与收款', 'bill', 'meter', 'payment', 'deposit'],
  ['房东与拿房', 'landlord', 'master_lease'],
  ['应付与付款', 'expense', 'disbursement'],
  ['工单', 'work_order'],
  ['经营与数据', 'ledger', 'settings', 'import'],
];

/** 保留尚未分类的授权，避免详情遗漏新权限。 */
function groupPermissions(permissions: string[]) {
  const groups = new Map(scopes.map(([name]) => [name, new Array<string>()]));
  groups.set('其他', []);
  for (const permission of permissions) {
    const prefix = permission.split(':')[0];
    const scope =
      scopes.find(([, ...keys]) => keys.includes(prefix))?.[0] ?? '其他';
    groups.get(scope)?.push(permission);
  }
  return [...groups].filter(([, items]) => items.length > 0);
}

/** 成员使用关系编号，邀请和岗位变更共用权限预览。 */
export default function TeamManagement({
  owner,
  request,
  epoch,
  leave,
}: {
  owner: boolean;
  request: RequestInit;
  epoch: string;
  leave: () => void;
}) {
  const [tab, setTab] = usePageState('tab', 'members');
  const [viewId, setViewId] = useState<string>();
  const [edit, setEdit] = useState<Edit>();
  const [credential, setCredential] = useState<CredentialDto>();
  const [rolesChanged, setRolesChanged] = useState(false);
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

      await team.refetch();
    },
  });
  const data = team.data?.data;
  const viewedRole = owner && data?.roles.find((role) => role.id === viewId);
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
  const label = (p: string) => permissionDetails[p]?.label ?? p;
  function open(value: Edit) {
    setEdit(value);
    setPrimary(value.kind === 'assign' ? [value.member.roleId] : []);
    setExtra(value.kind === 'assign' ? value.member.additionalRoleIds : []);
    setRolesChanged(false);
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
  /** 按成员身份和当前授权生成操作，所有写入继续经过原来的核对流程。 */
  function memberActions(member: TeamMemberDto) {
    if (!member.manageable || busy) return [];
    const id = member.membershipId;
    return [
      {
        key: 'assign',
        text: '调整岗位',
        onClick: () => open({ kind: 'assign', member }),
      },
      {
        key: 'status',
        text: member.disabled ? '恢复成员' : '停用成员',
        danger: !member.disabled,
        onClick: () =>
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
          ),
      },
      ...(owner && (member.canTakeOwnership || member.canManageMembers)
        ? [
            {
              key: 'delegate',
              text: member.canManageMembers ? '收回成员管理' : '授予成员管理',
              onClick: () =>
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
                ),
            },
          ]
        : []),
      ...(owner && member.canTakeOwnership
        ? [
            {
              key: 'transfer',
              text: '交接所有权',
              onClick: () => open({ kind: 'transfer', member }),
            },
          ]
        : []),
      {
        key: 'remove',
        text: '移出本公寓',
        danger: true,
        onClick: () =>
          void confirm(
            '仅将' + member.username + '移出本公寓，其他公寓不受影响。',
            () => apartmentAdminControllerRemove(id, request),
          ),
      },
    ];
  }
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
      <FullPageTaskLayout
        visible
        hasChanges={rolesChanged}
        onClose={busy ? undefined : () => setEdit(undefined)}
        label={
          edit.kind === 'invite'
            ? '邀请成员'
            : edit.kind === 'role'
              ? edit.role
                ? '编辑岗位'
                : '新增岗位'
              : edit.member.username +
                ' · ' +
                (edit.kind === 'transfer' ? '交接所有权' : '调整岗位')
        }
      >
        <Form
          className="card-full-width"
          key={edit.kind}
          onValuesChange={() => {
            if (edit.kind === 'role') setRolesChanged(true);
          }}
          initialValues={edit.kind === 'role' ? edit.role : undefined}
          onFinish={(values: {
            phone: string;
            password: string;
            name: string;
            permissions?: string[];
          }) => {
            if (busy) return;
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
                    { ...roles, phone: values.phone },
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
            <Form.Submit block loading={busy} color="primary" disabled={busy}>
              {edit.kind === 'transfer'
                ? '确认交接'
                : edit.kind === 'invite'
                  ? '发出邀请'
                  : '保存岗位'}
            </Form.Submit>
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
                <Checkbox.Group>
                  <div className="page-sections">
                    {groupPermissions(data?.catalog ?? []).map(
                      ([name, items]) => (
                        <section key={name} aria-label={name}>
                          <div className="flex items-center justify-between rounded-lg bg-surface-info px-3 py-2 text-ui-secondary text-brand-ink">
                            <strong>{name}</strong>
                            <Form.Subscribe to={['permissions']}>
                              {(_, { getFieldValue }) => {
                                const selected =
                                  (getFieldValue('permissions') as
                                    string[] | undefined) ?? [];
                                return (
                                  <span
                                    className="tabular-nums"
                                    aria-live="polite"
                                  >
                                    已选{' '}
                                    {
                                      items.filter((item) =>
                                        selected.includes(item),
                                      ).length
                                    }{' '}
                                    / {items.length}
                                  </span>
                                );
                              }}
                            </Form.Subscribe>
                          </div>
                          {items.map((item) => (
                            <Checkbox
                              block
                              key={item}
                              value={item}
                              className="py-2"
                              disabled={busy}
                            >
                              <strong className="text-ui-body">
                                {label(item)}
                              </strong>
                              <span className="supporting-text block">
                                {permissionDetails[item]?.description}
                              </span>
                            </Checkbox>
                          ))}
                        </section>
                      ),
                    )}
                  </div>
                </Checkbox.Group>
              </Form.Item>
            </>
          ) : (
            <>
              {edit.kind === 'invite' && (
                <Form.Item
                  name="phone"
                  label="对方手机号"
                  description="对方可在 7 天内注册并接受邀请。"
                  rules={[
                    {
                      required: true,
                      pattern: /^1[3-9]\d{9}$/,
                      message: '请输入正确的手机号',
                    },
                  ]}
                >
                  <Input
                    className="field-input"
                    type="tel"
                    maxLength={11}
                    placeholder="输入对方手机号"
                    autoComplete="off"
                  />
                </Form.Item>
              )}
              <Form.Item label="主岗位" required>
                <Selector
                  options={options}
                  value={primary}
                  onChange={(v) => {
                    setRolesChanged(true);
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
                      onChange={(values) => {
                        setRolesChanged(true);
                        setExtra(values);
                      }}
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
      </FullPageTaskLayout>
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
              disabled={
                busy ||
                (!!data &&
                  data.memberLimit >= 0 &&
                  data.members.length >= data.memberLimit)
              }
              onClick={() => open({ kind: 'invite' })}
            >
              邀请成员
            </Button>
          }
        >
          {data && (
            <p className="review-summary mb-3">
              成员 {data.members.length} /{' '}
              {data.memberLimit < 0 ? '不限' : data.memberLimit} 人
              {data.memberLimit >= 0 && data.members.length >= data.memberLimit
                ? ' · 已达上限'
                : data.memberLimit >= 0
                  ? ` · 剩余 ${data.memberLimit - data.members.length} 个名额`
                  : ''}
            </p>
          )}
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
            members?.map((member) => (
              <ActionCard
                key={member.membershipId}
                className="break-all [--adm-card-padding-inline:0]"
                aria-label={`成员 ${member.username} · ${maskPhone(member.account)} 的操作`}
                actions={memberActions(member)}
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
                      {maskPhone(member.account)}
                    </p>
                  </div>
                  <span className="text-ui-secondary text-muted max-w-[46%] text-end">
                    {member.isOwner ? '所有者' : member.roles.join('、')}
                    {member.disabled ? ' · 已停用' : ''}
                  </span>
                </div>
              </ActionCard>
            ))}
          {tab === 'invites' && data?.invitations.length === 0 && (
            <p className="supporting-text">暂无待接受邀请</p>
          )}
          {tab === 'invites' &&
            data?.invitations.map((item) => (
              <ActionCard
                key={item.id}
                className="break-all [--adm-card-padding-inline:0]"
                aria-label={`邀请 ${maskPhone(item.account)} 的操作`}
                actions={[
                  {
                    key: 'revoke',
                    text: '撤销邀请',
                    danger: true,
                    disabled: busy,
                    onClick: () =>
                      void confirm(
                        `撤销对 ${maskPhone(item.account)} 的邀请？`,
                        () => apartmentAdminControllerRevoke(item.id, request),
                      ),
                  },
                ]}
              >
                {maskPhone(item.account)} · {item.roles.join('、')}
              </ActionCard>
            ))}
        </Card>
      )}
      {tab === 'roles' && owner && (
        <>
          <div className="flex items-center justify-between gap-2">
            <strong>共 {data?.roles.length ?? 0} 个岗位</strong>
            <Button
              color="primary"
              size="small"
              disabled={busy}
              onClick={() => open({ kind: 'role' })}
            >
              新增岗位
            </Button>
          </div>
          <div className="card-grid">
            {data?.roles.map((role) => (
              <ActionCard
                key={role.id}
                className="card-frame h-full break-all"
                onView={() => setViewId(role.id)}
                aria-label={`岗位 ${role.name} 的操作`}
                actions={
                  role.system
                    ? []
                    : [
                        {
                          key: 'edit',
                          text: '编辑岗位',
                          disabled: busy,
                          onClick: () => open({ kind: 'role', role }),
                        },
                        {
                          key: 'delete',
                          text: '删除岗位',
                          disabled: busy,
                          danger: true,
                          onClick: () =>
                            void confirm(
                              '删除岗位「' + role.name + '」？',
                              () =>
                                apartmentAdminControllerRetireRole(
                                  role.id,
                                  request,
                                ),
                            ),
                        },
                      ]
                }
              >
                <div className="flex items-center justify-between gap-3">
                  <strong className="text-ui-body">{role.name}</strong>
                  <span className="shrink-0 text-ui-meta text-muted">
                    {role.system ? '系统预设' : '自定义'}
                  </span>
                </div>
                <p className="supporting-text">
                  {groupPermissions(role.permissions)
                    .map(([name, items]) =>
                      items.length === 1 ? label(items[0]) : name,
                    )
                    .join(' · ') || '暂无业务权限'}
                </p>
                <div className="mt-3 flex items-center justify-between text-ui-secondary text-brand-ink">
                  <span className="tabular-nums">
                    {role.permissions.length} 项权限
                  </span>
                  <RightOutline aria-hidden="true" />
                </div>
              </ActionCard>
            ))}
          </div>
          {viewedRole && (
            <FullPageTaskLayout
              visible
              label="岗位详情"
              onClose={() => setViewId(undefined)}
            >
              <div className="page-sections">
                <div className="break-all">
                  <strong>{viewedRole.name}</strong>
                  <p className="supporting-text">
                    {viewedRole.permissions.length
                      ? viewedRole.permissions.length + ' 项权限'
                      : '暂无业务权限'}
                  </p>
                </div>
                {groupPermissions(viewedRole.permissions).map(
                  ([name, items]) => (
                    <Card
                      className="card-frame"
                      key={name}
                      title={name}
                      extra={items.length + ' 项'}
                    >
                      {items.map((item) => (
                        <div key={item} className="py-2 break-all">
                          <strong>{label(item)}</strong>
                          <p className="supporting-text">
                            {permissionDetails[item]?.description}
                          </p>
                        </div>
                      ))}
                    </Card>
                  ),
                )}
              </div>
            </FullPageTaskLayout>
          )}
        </>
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

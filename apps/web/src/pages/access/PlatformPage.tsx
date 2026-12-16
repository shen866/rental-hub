import ActionCard from '../../components/ActionCard';
import {
  TeamOutline,
  LocationOutline,
  FileOutline,
  SetOutline,
} from 'antd-mobile-icons';
import usePageState from '../../hooks/usePageState';
import { useState } from 'react';
import PlatformHealth from './PlatformHealth';
import { useNavigate } from 'react-router-dom';
import {
  Button,
  Card,
  Input,
  Toast,
  Dialog,
  SearchBar,
  List,
} from 'antd-mobile';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import {
  useAccountAccessControllerSelf,
  usePlatformControllerUsers,
  usePlatformControllerApartments,
  usePlatformControllerLogs,
  usePlatformControllerAppeals,
  platformControllerReviewAppeal,
  usePlatformControllerRoles,
  usePlatformControllerDefaults,
  usePlatformControllerOverview,
  platformControllerRetireRole,
  type SystemRoleDto,
  platformControllerAccess,
  platformControllerConfirmBreak,
  platformControllerStatus,
} from '@rental-hub/api-client';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import Form from '../../components/Form';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { maskPhone, getErrorMessage } from '../../lib/format';
import SystemRoleList from './SystemRoleList';
import SystemRoleDetail from './SystemRoleDetail';
import SystemRoleEditor from './SystemRoleEditor';
import QuotaEditor from './QuotaEditor';
import SystemUserList from './SystemUserList';
import { limit, usage } from './quota-display';
import SystemUserDetail from './SystemUserDetail';
import { canReceiveAdmin } from './system-user-status';
import SystemAdminHandover from './SystemAdminHandover';
import type { ComponentProps } from 'react';
type Action = {
  title: string;
  run: (reason: string) => Promise<{ data: { success: boolean } }>;
};

/** 运营人员按授权办理，变更前核对操作对象及原因。 */
export default function PlatformPage({
  section,
}: {
  section?: 'roles' | 'quotas' | 'accounts' | 'apartments' | 'audit';
}) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [keyword, setKeyword] = usePageState('keyword', '');
  const [role, setRole] = useState<string | Partial<SystemRoleDto>>();
  const [target, setTarget] = useState<{
    id: string;
    handover: boolean;
  }>();
  const [quota, setQuota] =
    useState<ComponentProps<typeof QuotaEditor>['target']>();
  const [changed, setChanged] = useState(false);

  const [suspendedOnly, setSuspendedOnly] = usePageState(
    'suspendedOnly',
    false,
  );
  const [action, setAction] = useState<Action>();

  const self = useAccountAccessControllerSelf();
  const grants = self.data?.data.grants ?? [];
  const can = (name: string) =>
    grants.includes('admin') || grants.includes(name);
  const items = [
    {
      key: 'accounts',
      icon: TeamOutline,
      label: '用户管理',
      description: '手机号、系统角色与公寓额度',
      allowed: can('accounts'),
    },
    {
      key: 'roles',
      icon: TeamOutline,
      label: '角色管理',
      description: '按职责组合功能权限',
      allowed: can('roles'),
    },
    {
      key: 'quotas',
      icon: SetOutline,
      label: '配额管理',
      description: '默认额度与资源使用情况',
      allowed: can('quota'),
    },
    {
      key: 'apartments',
      icon: LocationOutline,
      label: '公寓管理',
      description: '核对公寓信息、停用与恢复访问',
      allowed: can('access'),
    },
    {
      key: 'audit',
      icon: FileOutline,
      label: '操作审计',
      description: '查询平台操作、经办人和变更原因',
      allowed: can('audit'),
    },
    {
      key: 'sms',
      icon: SetOutline,
      label: '短信验证码',
      description: '配置发送接口与测试短信',
      allowed: can('admin'),
    },
    {
      key: 'model',
      icon: SetOutline,
      label: '智能导入模型配置',
      description: '维护模型与连接设置',
      allowed: can('model'),
    },
  ].filter((item) => item.allowed);
  const selected = items.find((item) => item.key === section);
  const appeals = usePlatformControllerAppeals({
    query: { enabled: can('admin') && section === 'accounts' },
  });
  const roles = usePlatformControllerRoles({
    query: {
      enabled: can('roles') && (section === 'roles' || section === 'accounts'),
    },
  });
  const detailRole = roles.data?.data.roles.find((item) => item.id === role);
  const defaults = usePlatformControllerDefaults({
    query: { enabled: section === 'quotas' && can('quota') },
  });
  const overview = usePlatformControllerOverview({
    query: { enabled: can('overview') && (!section || section === 'quotas') },
  });
  const stats = overview.data?.data;
  const users = usePlatformControllerUsers({
    query: { enabled: section === 'accounts' && !!selected },
  });
  const apartments = usePlatformControllerApartments({
    query: { enabled: section === 'apartments' && !!selected },
  });
  const logs = usePlatformControllerLogs({
    query: { enabled: section === 'audit' && !!selected },
  });
  const targetUser = users.data?.data.find((user) => user.id === target?.id);
  const search = keyword.trim().toLowerCase();
  const matchingApartments = apartments.data?.data.filter(
    (a) =>
      (!suspendedOnly || a.suspended) &&
      [
        a.name,
        a.owner,
        a.address,
        a.apartmentId,
        usage(a.memberCount, a.members),
        usage(a.roomCount, a.rooms),
      ]
        .join(' ')
        .toLowerCase()
        .includes(search),
  );
  const matchingLogs = logs.data?.data.filter((row) =>
    [row.action, row.summary, row.reason, row.actorId, row.targetId]
      .join(' ')
      .toLowerCase()
      .includes(search),
  );
  const save = useMutation({
    mutationFn: (run: () => ReturnType<Action['run']>) => run(),
    gcTime: 0,
    onError: (e) => Toast.show(getErrorMessage(e)),
    onSuccess: async () => {
      setAction(undefined);
      setChanged(false);
      Toast.show('已保存');
      await cache.invalidateQueries();
    },
  });
  const queries = [
    self,
    ...(section && selected
      ? [
          { roles, quotas: defaults, accounts: users, apartments, audit: logs }[
            section
          ],
        ]
      : []),
    ...(section === 'accounts' && can('admin') ? [appeals] : []),
    ...(section === 'accounts' && can('roles') ? [roles] : []),
    ...((!section || section === 'quotas') && can('overview')
      ? [overview]
      : []),
  ];
  const content = (
    <div className="page-sections w-full min-w-0 max-w-200 mx-auto">
      {detailRole && roles.data && selected && (
        <SystemRoleDetail
          key={detailRole.id}
          role={detailRole}
          catalog={roles.data.data.catalog}
          can={can}
          close={() => setRole(undefined)}
        />
      )}
      {typeof role === 'object' &&
        roles.data &&
        selected &&
        can('roleCreate') && (
          <SystemRoleEditor
            role={role}
            catalog={roles.data.data.catalog}
            can={can}
            close={() => setRole(undefined)}
          />
        )}
      {quota && (
        <QuotaEditor target={quota} close={() => setQuota(undefined)} />
      )}
      {target &&
        targetUser &&
        selected &&
        section === 'accounts' &&
        self.data &&
        (target.handover ? (
          can('admin') &&
          canReceiveAdmin(targetUser, self.data.data.id) && (
            <SystemAdminHandover
              user={targetUser}
              close={() => setTarget(undefined)}
            />
          )
        ) : (
          <SystemUserDetail
            key={targetUser.id}
            user={targetUser}
            self={self.data.data.id === targetUser.id}
            roles={can('roles') ? roles.data?.data : undefined}
            can={can}
            close={() => setTarget(undefined)}
          />
        ))}
      {action ? (
        <FullPageTaskLayout
          hasChanges={changed}
          visible
          label={action.title}
          onClose={
            save.isPending
              ? undefined
              : () => {
                  setChanged(false);
                  setAction(undefined);
                }
          }
        >
          <Form
            className="card-full-width"
            onValuesChange={() => setChanged(true)}
            onFinish={({ reason }: { reason: string }) => {
              void Dialog.confirm({
                title: action.title,
                content: reason,
                confirmText: '确认变更',
              }).then((confirmed) => {
                if (!confirmed) return;
                save.mutate(() => action.run(reason));
              });
            }}
            footer={
              <Form.Submit
                block
                loading={save.isPending}
                color="primary"
                disabled={save.isPending}
              >
                核对变更
              </Form.Submit>
            }
          >
            <Form.Item
              label="变更原因"
              name="reason"
              rules={[{ required: true }]}
            >
              <Input
                className="field-input"
                maxLength={300}
                placeholder="填写原因，便于后续审计"
              />
            </Form.Item>
          </Form>
        </FullPageTaskLayout>
      ) : (
        <AsyncContent
          loading={queries.some((q) => q.isLoading)}
          error={queries.find((q) => q.error)?.error}
          onRetry={() => void cache.invalidateQueries()}
        >
          {stats && can('overview') && (!section || section === 'quotas') && (
            <Card className="card-frame" title="系统概览">
              <div className="grid grid-cols-3 gap-3 tabular-nums rounded-lg p-3 bg-surface-info text-brand-ink">
                {[
                  ['用户', stats.users],
                  ['公寓', stats.apartments],
                  ['房间', stats.rooms],
                ].map(([key, n]) => (
                  <div key={key}>
                    <p className="supporting-text">{key}</p>
                    <strong className="text-ui-title">
                      {n.toLocaleString()}
                    </strong>
                  </div>
                ))}
              </div>
              <p className="supporting-text mt-3">
                达到上限 · 用户 {stats.fullUsers} 人，成员 {stats.fullMembers}{' '}
                套，房间 {stats.fullRooms} 套
              </p>
              <p
                className={
                  stats.exceeded
                    ? 'text-status-warning font-semibold'
                    : 'text-muted'
                }
              >
                超额公寓 {stats.exceeded} 套
              </p>
            </Card>
          )}
          {(!items.length && !can('overview') && !can('health')) ||
          (section && !selected) ? (
            <p>当前账号没有此平台管理权限。</p>
          ) : !section ? (
            <>
              {can('health') && (
                <PlatformHealth admin={grants.includes('admin')} />
              )}
              <List
                className="card-frame overflow-hidden"
                header="系统管理功能"
              >
                {items.map((item) => (
                  <List.Item
                    key={item.key}
                    arrow
                    prefix={
                      <span className="record-icon">
                        <item.icon aria-hidden="true" />
                      </span>
                    }
                    description={item.description}
                    onClick={() => void navigate('/platform/' + item.key)}
                  >
                    <span>{item.label}</span>
                  </List.Item>
                ))}
              </List>
            </>
          ) : null}

          {selected && section === 'quotas' && defaults.data && (
            <>
              <Card title="系统默认配额" className="card-frame">
                <p className="supporting-text mb-2">
                  按账号核对可拥有的公寓数，按公寓核对成员和房间上限。
                </p>
                <p>拥有公寓 {limit(defaults.data.data.apartments)} 套</p>
                <p>
                  新建公寓 · 成员 {limit(defaults.data.data.members)} 人 · 房间{' '}
                  {limit(defaults.data.data.rooms)} 间
                </p>
                {can('defaults') && (
                  <Button
                    color="primary"
                    size="small"
                    className="mt-3"
                    onClick={() =>
                      setQuota({ scope: 'defaults', value: defaults.data.data })
                    }
                  >
                    编辑默认配额
                  </Button>
                )}
              </Card>
              <List className="card-frame">
                {can('accounts') && (
                  <List.Item
                    arrow
                    onClick={() => void navigate('/platform/accounts')}
                  >
                    用户配额
                  </List.Item>
                )}
                {can('access') && (
                  <List.Item
                    arrow
                    onClick={() => void navigate('/platform/apartments')}
                  >
                    公寓配额
                  </List.Item>
                )}
              </List>
            </>
          )}
          {selected && section === 'roles' && roles.data && (
            <SystemRoleList
              roles={roles.data.data.roles}
              can={can}
              onView={setRole}
              onCreate={setRole}
              onDelete={(item) =>
                setAction({
                  title: '删除角色 · ' + item.name,
                  run: (reason) =>
                    platformControllerRetireRole(item.id, { reason }),
                })
              }
            />
          )}
          {selected && section === 'accounts' && users.data && (
            <>
              {can('admin') && !!appeals.data?.data.length && (
                <details className="secondary-actions">
                  <summary>
                    待处理换号申诉 · {appeals.data.data.length} 项
                  </summary>
                  <div className="grid gap-2 mb-3">
                    {appeals.data.data.map((request) => {
                      const owner = users.data?.data.find(
                        (u) => u.id === request.userId,
                      );
                      if (!owner) return null;
                      return (
                        <ActionCard
                          key={request.id}
                          className="card-frame"
                          aria-label={'换号申诉 · ' + owner.username}
                          actions={[true, false].map((enabled) => ({
                            key: String(enabled),
                            text: enabled
                              ? '已独立核验本人，批准换号'
                              : '拒绝申请',
                            danger: enabled,
                            onClick: () =>
                              setAction({
                                title:
                                  owner.username +
                                  (enabled
                                    ? ' · 确认已独立核验身份，换至 ' +
                                      maskPhone(request.phone) +
                                      ' 并注销旧会话'
                                    : ' · 拒绝换号'),
                                run: (reason) =>
                                  platformControllerReviewAppeal(request.id, {
                                    enabled,
                                    reason,
                                  }),
                              }),
                          }))}
                        >
                          <strong>换号申诉 · {owner.username}</strong>
                          <p>
                            {maskPhone(owner.account)} →{' '}
                            {maskPhone(request.phone)}
                          </p>
                          <p className="supporting-text">
                            请通过原有可信渠道核验本人，不能只凭新号码批准。有效至{' '}
                            {dayjs(request.expiresAt).format(
                              'YYYY-MM-DD HH:mm',
                            )}
                          </p>
                        </ActionCard>
                      );
                    })}
                  </div>
                </details>
              )}
              <SystemUserList
                users={users.data.data}
                selfId={self.data?.data.id}
                can={can}
                onView={(user) => setTarget({ id: user.id, handover: false })}
                onQuota={(user) => setQuota({ scope: 'user', value: user })}
                onHandover={(user) =>
                  setTarget({ id: user.id, handover: true })
                }
                onStatus={(user) =>
                  setAction({
                    title:
                      user.username +
                      (user.disabled ? ' · 恢复账号' : ' · 停用账号'),
                    run: (reason) =>
                      platformControllerStatus(user.id, {
                        reason,
                        enabled: user.disabled,
                      }),
                  })
                }
              />
            </>
          )}
          {selected && section === 'apartments' && apartments.data && (
            <>
              <SearchBar
                className="field-search"
                value={keyword}
                onChange={setKeyword}
                placeholder="搜索公寓、所有者、地址或状态"
              />
              <div className="flex justify-between items-center gap-2">
                <p className="supporting-text">
                  {matchingApartments?.length
                    ? '共 ' + matchingApartments.length + ' 套公寓'
                    : apartments.data.data.length
                      ? '没有匹配的公寓'
                      : '暂无公寓'}
                </p>
                <Button
                  size="small"
                  aria-pressed={suspendedOnly}
                  color={suspendedOnly ? 'primary' : 'default'}
                  onClick={() => setSuspendedOnly(!suspendedOnly)}
                >
                  仅看已停用
                </Button>
              </div>
            </>
          )}
          {selected &&
            section === 'apartments' &&
            matchingApartments?.map((a) => {
              const name = a.name + ' · ' + a.address;
              const intervals = a.breaks.map((interval) => ({
                ...interval,
                period:
                  dayjs(interval.suspendedAt).format('YYYY-MM-DD HH:mm') +
                  ' 至 ' +
                  dayjs(interval.restoredAt).format('YYYY-MM-DD HH:mm'),
              }));
              const actions = [
                ...(can('apartmentQuota')
                  ? [
                      {
                        key: 'quota',
                        text: '调整公寓配额',
                        onClick: () =>
                          setQuota({ scope: 'apartment', value: a }),
                      },
                    ]
                  : []),
                ...intervals
                  .filter(
                    (interval) =>
                      can('restore') && !a.suspended && !interval.confirmed,
                  )
                  .map((interval) => ({
                    key: 'break-' + interval.accessVersion,
                    text: '确认补跑 · ' + interval.period,
                    onClick: () =>
                      setAction({
                        title:
                          name +
                          ' · 确认按日补跑 ' +
                          interval.period +
                          ' 缺失的任务？',
                        run: (reason) =>
                          platformControllerConfirmBreak(
                            a.apartmentId,
                            interval.accessVersion,
                            { reason },
                          ),
                      }),
                  })),
                ...(can(a.suspended ? 'restore' : 'suspend')
                  ? [
                      {
                        key: 'access',
                        text: a.suspended ? '恢复公寓' : '停用公寓',
                        danger: !a.suspended,
                        onClick: () =>
                          setAction({
                            title:
                              name +
                              (a.suspended
                                ? ' · 恢复访问'
                                : ' · 停用后成员将无法访问'),
                            run: (reason) =>
                              platformControllerAccess(a.apartmentId, {
                                expectedVersion: a.accessVersion,
                                enabled: a.suspended,
                                reason,
                              }),
                          }),
                      },
                    ]
                  : []),
              ];
              return (
                <ActionCard
                  key={a.apartmentId}
                  className="card-frame"
                  aria-label={`${name} 的公寓服务操作`}
                  actions={save.isPending ? [] : actions}
                >
                  <div className="flex justify-between gap-2">
                    <strong className="break-all">{a.name}</strong>
                    <span
                      className={
                        a.suspended
                          ? 'text-status-error font-semibold whitespace-nowrap'
                          : 'text-status-success whitespace-nowrap'
                      }
                    >
                      {a.suspended ? '已停用' : '正常'}
                    </span>
                  </div>
                  <p className="break-all">
                    所有者 {a.owner} · {a.address}
                    <span className="review-summary mt-2">
                      <span>成员 {usage(a.memberCount, a.members)}</span>
                      <span>房间 {usage(a.roomCount, a.rooms)}</span>
                    </span>
                    {intervals.map((interval) => (
                      <span className="block" key={interval.suspendedAt}>
                        停用时段 {interval.period}
                        {interval.confirmed
                          ? ' · 已确认补跑'
                          : a.suspended
                            ? ' · 恢复后可核对'
                            : ' · 待核对'}
                      </span>
                    ))}
                  </p>
                </ActionCard>
              );
            })}
          {selected && section === 'audit' && logs.data && (
            <Card className="card-frame" title="最近平台操作">
              <SearchBar
                className="field-search"
                value={keyword}
                onChange={setKeyword}
                placeholder="搜索操作、原因或人员编号"
              />
              <p className="supporting-text my-2">
                当前结果 {matchingLogs?.length ?? 0} 条
              </p>
              {can('exportAudit') && (
                <Button
                  size="small"
                  onClick={() => {
                    const link = document.createElement('a');
                    link.download = '系统操作日志.json';
                    link.href = URL.createObjectURL(
                      new Blob([JSON.stringify(matchingLogs, null, 2)], {
                        type: 'application/json',
                      }),
                    );
                    link.click();
                    URL.revokeObjectURL(link.href);
                  }}
                >
                  导出当前记录
                </Button>
              )}
              {!matchingLogs?.length && (
                <p className="supporting-text">
                  {search ? '未找到匹配的操作' : '暂无平台操作'}
                </p>
              )}
              {matchingLogs?.map((row, index) => (
                <div
                  className="break-all py-3 border-0 border-t border-solid border-line grid gap-1"
                  key={index}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <strong className="text-brand-ink">{row.action}</strong>
                    <time className="meta-text">
                      {dayjs(row.createdAt).format('YYYY-MM-DD HH:mm')}
                    </time>
                  </div>
                  <p>{row.summary}</p>
                  {row.reason && (
                    <p className="supporting-text">原因 {row.reason}</p>
                  )}
                  <p className="supporting-text">
                    经办 {row.actorId} · 目标 {row.targetId}
                  </p>
                </div>
              ))}
            </Card>
          )}
        </AsyncContent>
      )}
    </div>
  );
  return (
    <DetailPageLayout
      title={selected?.label ?? '系统管理'}
      back={section ? '/platform' : '/my-apartments'}
    >
      {content}
    </DetailPageLayout>
  );
}

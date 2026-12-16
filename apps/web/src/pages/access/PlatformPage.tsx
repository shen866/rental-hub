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
  platformControllerOpen,
  platformControllerReissue,
  platformControllerGrant,
  platformControllerAccess,
  platformControllerConfirmBreak,
  platformControllerStatus,
  type CredentialDto,
  type GrantDto,
} from '@rental-hub/api-client';
import FullPageTaskLayout from '../../components/FullPageTaskLayout';
import Form from '../../components/Form';
import DetailPageLayout from '../../components/DetailPageLayout/DetailPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import { getErrorMessage } from '../../lib/format';
import CredentialNotice from './CredentialNotice';

const labels: Record<GrantDto['permission'], string> = {
  admin: '平台管理员',
  accounts: '开户与恢复',
  'grant-create': '管理建寓资格',
  create: '创建公寓',
  model: '模型配置',
  access: '管理公寓状态',
  audit: '平台审计',
};
type Action = {
  title: string;
  run: (
    reason: string,
  ) => Promise<{ data: CredentialDto | { success: boolean } }>;
};

/** 运营人员按授权办理，变更前核对操作对象及原因。 */
export default function PlatformPage({
  section,
}: {
  section?: 'accounts' | 'apartments' | 'audit';
}) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [keyword, setKeyword] = usePageState('keyword', '');
  const [opening, setOpening] = useState(false);
  const [suspendedOnly, setSuspendedOnly] = usePageState(
    'suspendedOnly',
    false,
  );
  const [action, setAction] = useState<Action>();
  const [credential, setCredential] = useState<CredentialDto>();
  const self = useAccountAccessControllerSelf();
  const grants = self.data?.data.grants ?? [];
  const can = (name: string) =>
    grants.includes('admin') || grants.includes(name);
  const items = [
    {
      key: 'accounts',
      icon: TeamOutline,
      label: '账号与授权',
      description: grants.includes('admin')
        ? '开户、重设密码、分配平台权限与建寓资格'
        : [
            can('accounts') ? '开户与重设密码' : '',
            can('grant-create') ? '管理建寓资格' : '',
          ]
            .filter(Boolean)
            .join('、'),
      allowed: can('accounts') || can('grant-create'),
    },
    {
      key: 'apartments',
      icon: LocationOutline,
      label: '公寓服务状态',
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
      key: 'model',
      icon: SetOutline,
      label: '智能导入模型配置',
      description: '维护模型与连接设置',
      allowed: can('model'),
    },
  ].filter((item) => item.allowed);
  const selected = items.find((item) => item.key === section);
  const users = usePlatformControllerUsers({
    query: { enabled: section === 'accounts' && !!selected },
  });
  const apartments = usePlatformControllerApartments({
    query: { enabled: section === 'apartments' && !!selected },
  });
  const logs = usePlatformControllerLogs({
    query: { enabled: section === 'audit' && !!selected },
  });
  const search = keyword.trim().toLowerCase();
  const matchingUsers = users.data?.data.filter((u) =>
    [u.account, u.username].join(' ').toLowerCase().includes(search),
  );
  const matchingApartments = apartments.data?.data.filter(
    (a) =>
      (!suspendedOnly || a.suspended) &&
      [a.name, a.address, a.apartmentId]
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
    onSuccess: async ({ data }) => {
      setOpening(false);
      setAction(undefined);
      if ('token' in data) setCredential(data);
      else Toast.show('已保存');
      await cache.invalidateQueries();
    },
  });
  const queries = [
    self,
    ...(selected
      ? [{ accounts: users, apartments, audit: logs }[section]]
      : []),
  ];
  const content = (
    <div className="page-sections w-full min-w-0 max-w-200 mx-auto">
      {credential ? (
        <CredentialNotice
          value={credential}
          close={() => {
            setCredential(undefined);
            save.reset();
          }}
        />
      ) : action ? (
        <FullPageTaskLayout
          visible
          label={action.title}
          onClose={save.isPending ? undefined : () => setAction(undefined)}
        >
          <Form
            className="card-full-width"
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
          {!items.length || (section && !selected) ? (
            <p>当前账号没有此平台管理权限。</p>
          ) : !section ? (
            <>
              <PlatformHealth admin={grants.includes('admin')} />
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
          {selected && section === 'accounts' && can('accounts') && opening && (
            <FullPageTaskLayout
              visible
              label="开通账号"
              onClose={save.isPending ? undefined : () => setOpening(false)}
            >
              <Form
                className="card-full-width"
                onFinish={(data: { account: string; username: string }) =>
                  save.mutate(() => platformControllerOpen(data))
                }
                footer={
                  <Form.Submit
                    block
                    loading={save.isPending}
                    disabled={save.isPending}
                    color="primary"
                  >
                    开户并生成激活凭证
                  </Form.Submit>
                }
              >
                <div className="form-field-pair">
                  <Form.Item
                    label="登录账号"
                    name="account"
                    rules={[{ required: true }]}
                  >
                    <Input
                      className="field-input"
                      autoComplete="off"
                      placeholder="请输入登录账号"
                    />
                  </Form.Item>
                  <Form.Item
                    label="姓名"
                    name="username"
                    rules={[{ required: true }]}
                  >
                    <Input
                      className="field-input"
                      maxLength={50}
                      placeholder="请输入姓名"
                    />
                  </Form.Item>
                </div>
              </Form>
            </FullPageTaskLayout>
          )}
          {selected && section === 'accounts' && users.data && !opening && (
            <>
              <div className="list-toolbar">
                <SearchBar
                  className="list-search"
                  placeholder="搜索姓名或账号"
                  value={keyword}
                  onChange={setKeyword}
                />
                {can('accounts') && (
                  <Button
                    size="small"
                    className="touch-action-button ms-auto"
                    color="primary"
                    onClick={() => setOpening(true)}
                  >
                    开通账号
                  </Button>
                )}
              </div>
              <p className="supporting-text">
                {matchingUsers?.length
                  ? '共 ' + matchingUsers.length + ' 个账号'
                  : '没有匹配的账号'}
              </p>
            </>
          )}
          {selected &&
            !opening &&
            section === 'accounts' &&
            matchingUsers?.map((u) => {
              const permissions = (
                Object.keys(labels) as GrantDto['permission'][]
              ).filter(
                (p) =>
                  u.activated &&
                  !u.disabled &&
                  (can('admin') || (p === 'create' && can('grant-create'))),
              );
              const actions = [
                ...permissions.map((permission) => {
                  const enabled = !u.grants.includes(permission);
                  const text = (enabled ? '授予' : '收回') + labels[permission];
                  return {
                    key: permission,
                    text,
                    onClick: () =>
                      setAction({
                        title: u.account + ' · ' + text,
                        run: (reason) =>
                          platformControllerGrant(u.id, {
                            permission,
                            enabled,
                            reason,
                          }),
                      }),
                  };
                }),
                ...(can('accounts') && !u.disabled
                  ? [
                      {
                        key: 'reissue',
                        text: u.activated ? '签发找回凭证' : '重发激活凭证',
                        onClick: () =>
                          setAction({
                            title: u.account + ' · 签发新凭证，旧凭证将失效',
                            run: (reason) =>
                              platformControllerReissue(u.id, { reason }),
                          }),
                      },
                    ]
                  : []),
                ...(can('accounts')
                  ? [
                      {
                        key: 'status',
                        text: u.disabled ? '恢复账号' : '停用账号',
                        danger: !u.disabled,
                        onClick: () =>
                          setAction({
                            title:
                              u.account +
                              (u.disabled ? ' · 恢复账号' : ' · 停用账号'),
                            run: (reason) =>
                              platformControllerStatus(u.id, {
                                enabled: u.disabled,
                                reason,
                              }),
                          }),
                      },
                    ]
                  : []),
              ];
              return (
                <ActionCard
                  className="card-frame"
                  key={u.id}
                  aria-label={`管理账号 ${u.username} · ${u.account}`}
                  actions={save.isPending ? [] : actions}
                >
                  <strong className="break-all">
                    {u.username} · {u.account}
                  </strong>
                  <p className="supporting-text">
                    {u.disabled
                      ? '已停用'
                      : u.activated
                        ? '已激活'
                        : '等待激活'}
                  </p>
                  {!!u.grants.length && (
                    <p className="supporting-text mt-1 break-all">
                      {Object.entries(labels)
                        .filter(([permission]) => u.grants.includes(permission))
                        .map(([, label]) => label)
                        .join(' · ')}
                    </p>
                  )}
                </ActionCard>
              );
            })}
          {selected && section === 'apartments' && apartments.data && (
            <>
              <SearchBar
                className="field-search"
                value={keyword}
                onChange={setKeyword}
                placeholder="搜索公寓名称、地址或编号"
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
                ...intervals
                  .filter((interval) => !a.suspended && !interval.confirmed)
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
                    <span className="whitespace-nowrap">
                      {a.suspended ? '已停用' : '正常'}
                    </span>
                  </div>
                  <p className="break-all">
                    {a.address} · {a.apartmentId}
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
              {!matchingLogs?.length && (
                <p className="supporting-text">
                  {search ? '未找到匹配的操作' : '暂无平台操作'}
                </p>
              )}
              {matchingLogs?.map((row, index) => (
                <div className="break-all py-2" key={index}>
                  <strong>
                    {dayjs(row.createdAt).format('YYYY-MM-DD HH:mm')} ·{' '}
                    {row.action}
                  </strong>
                  <p>
                    {row.summary} · {row.reason}
                  </p>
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

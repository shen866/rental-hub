import * as api from '@rental-hub/api-client';
import { useState } from 'react';
import { apartmentNames } from '@rental-hub/frontend/apartmentNames';
import { ListEmpty } from '@rental-hub/frontend/ListEmpty';
import Notice from '@rental-hub/frontend/Notice';
import {
  SettingGroup,
  Card,
  Button,
  Drawer,
  Grid,
  Icon,
  FieldStack,
  LoadingState,
  SearchField,
  Segments,
} from '@rental-hub/ui';
import { QuotaUsage } from './QuotaUsage';
import type { Can } from './platformShared';
import { UserQuotaForm } from './UserQuotaForm';
import { PlatformQuota } from './PlatformQuota';

const filters = [
  { value: 'all', label: '全部' },
  { value: 'full', label: '已满' },
  { value: 'over', label: '超额' },
  { value: 'custom', label: '单独设置' },
] as const;

function status(u: api.PlatformUserDto) {
  if (
    (u.apartments >= 0 && u.owned > u.apartments) ||
    (u.rooms >= 0 && u.ownedRooms > u.rooms)
  )
    return 'over';
  if (u.owned === u.apartments || u.ownedRooms === u.rooms) return 'full';
  return 'available';
}

type Step = { kind: 'list' | 'defaults' } | { kind: 'detail'; id: string };

export function UserQuotas({
  can,
  self,
  close,
}: {
  can: Can;
  self: string;
  close: () => void;
}) {
  const [step, show] = useState<Step>({ kind: 'list' });
  const list = () => show({ kind: 'list' });
  const overview = api.usePlatformControllerOverview({
    query: { enabled: can('overview') },
  });
  const summary = overview.error ? undefined : overview.data?.data;
  const showUsers = can('accounts') && (can('quota') || can('userQuota'));
  const q = api.usePlatformControllerDefaults({
    query: { enabled: can('quota') },
  });
  const users = api.usePlatformControllerUsers({
    query: { enabled: showUsers },
  });
  const apartments = api.usePlatformControllerApartments({
    query: { enabled: showUsers && can('access') && step.kind === 'detail' },
  });
  const [term, setTerm] = useState('');
  const [filter, setFilter] =
    useState<(typeof filters)[number]['value']>('all');
  const d = can('quota') && !q.error ? q.data?.data : undefined;
  const accounts = showUsers && !users.error ? users.data?.data : undefined;
  const names = apartmentNames(apartments.data?.data ?? []);
  const rows = accounts?.filter((u) => {
    const custom =
      !u.grants.includes('admin') &&
      (u.overrides.apartments !== -2 || u.overrides.rooms !== -2);
    return (
      (u.username + ' ' + u.account)
        .toLowerCase()
        .includes(term.trim().toLowerCase()) &&
      (filter === 'all' ||
        (filter === 'custom' ? custom : status(u) === filter))
    );
  });
  const selected =
    'id' in step ? accounts?.find((u) => u.id === step.id) : undefined;
  const editable =
    selected &&
    can('userQuota') &&
    selected.id !== self &&
    !selected.grants.includes('admin') &&
    selected.grants.every(can);
  if (step.kind === 'defaults' && d && can('defaults'))
    return (
      <Drawer
        grouped
        key="defaults"
        title="调整默认配额"
        onBack={list}
        onClose={close}
      >
        <PlatformQuota
          values={d}
          scope="defaults"
          users={accounts}
          onSaved={list}
        />
      </Drawer>
    );
  if (selected && showUsers) {
    const admin = selected.grants.includes('admin');
    return (
      <Drawer
        size="large"
        key={step.kind}
        grouped
        title="配额详情"
        onClose={close}
        onBack={list}
      >
        <FieldStack>
          <Card>
            <strong className="tw:wrap-anywhere">
              {selected.username} · {selected.account}
            </strong>
            <QuotaUsage user={selected} />
            {!editable && (
              <p className="tw:mt-md tw:text-caption tw:text-secondary">
                {admin
                  ? '系统管理员不限额度'
                  : (['apartments', 'rooms'] as const)
                      .map(
                        (k) =>
                          (k === 'rooms' ? '房间' : '公寓') +
                          (selected.overrides[k] === -2
                            ? '继承默认'
                            : '单独设置'),
                      )
                      .join(' · ')}
              </p>
            )}
          </Card>
          {editable && (
            <SettingGroup title="个人配额">
              <UserQuotaForm user={selected} defaults={d} footer />
            </SettingGroup>
          )}
          {can('access') && (
            <Card stack>
              <h3>自有公寓</h3>
              {apartments.error ? (
                <Notice
                  error={apartments.error}
                  retry={() => void apartments.refetch()}
                />
              ) : !apartments.data ? (
                <LoadingState>正在读取公寓…</LoadingState>
              ) : selected.owned === 0 ? (
                <small>暂无自有公寓</small>
              ) : (
                apartments.data.data
                  .filter((a) => a.ownerId === selected.id)
                  .map((a) => (
                    <div
                      key={a.apartmentId}
                      className="tw:flex tw:items-center tw:justify-between tw:gap-md tw:divider-t tw:pt-md"
                    >
                      <span className="tw:wrap-anywhere">
                        {names(a)}
                        {a.suspended ? ' · 已停用' : ''}
                      </span>
                      <strong className="tw:shrink-0 tw:tabular-nums">
                        {a.roomCount} 间
                      </strong>
                    </div>
                  ))
              )}
            </Card>
          )}
        </FieldStack>
      </Drawer>
    );
  }
  return (
    <Drawer size="large" key="list" title="用户配额" grouped onClose={close}>
      <FieldStack>
        {can('quota') &&
          (d ? (
            <Card>
              <div className="tw:flex tw:items-center tw:justify-between tw:mb-sm">
                <h3>平台默认配额</h3>
                {can('defaults') && (
                  <Button
                    appearance="link"
                    size="compact"
                    icon="EditS"
                    onClick={() => show({ kind: 'defaults' })}
                  >
                    调整默认配额
                  </Button>
                )}
              </div>
              <Grid columns={2}>
                {(
                  [
                    ['自有公寓', d.apartments, '栋', 'Building'],
                    ['房间总数', d.rooms, '间', 'Door'],
                  ] as const
                ).map(([label, n, unit, icon]) => (
                  <div
                    key={label}
                    className="tw:bg-selected tw:rounded-control tw:p-md"
                  >
                    <div className="tw:flex tw:gap-xs tw:items-center tw:text-caption tw:text-accent">
                      <Icon name={icon} size={16} />
                      {label}
                    </div>
                    <strong className="tw:block tw:mt-xs tw:text-page-title tw:tabular-nums tw:wrap-anywhere">
                      {n < 0 ? '不限' : n}{' '}
                      {n >= 0 && (
                        <span className="tw:text-caption tw:font-normal">
                          {unit}
                        </span>
                      )}
                    </strong>
                  </div>
                ))}
              </Grid>
            </Card>
          ) : q.error ? (
            <Notice error={q.error} retry={() => void q.refetch()} />
          ) : (
            <LoadingState>正在读取默认配额…</LoadingState>
          ))}
        {can('overview') &&
          (summary ? (
            <Card>
              <Grid columns={3} gap="sm" className="tw:text-center">
                {(
                  [
                    ['公寓达限', summary.fullUsers],
                    ['房间达限', summary.fullRooms],
                    ['已超额', summary.exceededUsers],
                  ] as const
                ).map(([label, n]) => (
                  <div key={label}>
                    <strong
                      className={
                        label === '已超额' && n
                          ? 'tw:text-error-fg tw:text-section-title'
                          : 'tw:text-section-title'
                      }
                    >
                      {n} 人
                    </strong>
                    <div className="tw:text-caption tw:text-secondary">
                      {label}
                    </div>
                  </div>
                ))}
              </Grid>
              <div className="tw:divider-t tw:mt-md tw:pt-sm tw:text-caption tw:text-secondary">
                公寓成员上限 · 达限 {summary.fullMembers} 栋 · 超额{' '}
                {summary.exceeded} 栋
              </div>
            </Card>
          ) : overview.error ? (
            <Notice
              error={overview.error}
              retry={() => void overview.refetch()}
            />
          ) : (
            <LoadingState>正在读取统计…</LoadingState>
          ))}
        {showUsers && (
          <>
            <h3>用户用量</h3>
            <SearchField
              aria-label="搜索用户名或登录账号"
              placeholder="搜索用户名或登录账号"
              value={term}
              onChange={setTerm}
            />
            <Segments<typeof filter>
              label="配额筛选"
              className="tw:mb-0"
              items={filters}
              value={filter}
              onChange={setFilter}
            />
            {users.error ? (
              <Notice error={users.error} retry={() => void users.refetch()} />
            ) : !rows ? (
              <LoadingState>正在读取用户用量…</LoadingState>
            ) : !rows.length ? (
              <ListEmpty
                message="没有匹配的用户"
                reset={() => {
                  setTerm('');
                  setFilter('all');
                }}
              />
            ) : (
              rows.map((u) => {
                const state = status(u);
                return (
                  <Card key={u.id} flush>
                    <Button
                      appearance="plain"
                      className="tw:block tw:w-full tw:px-0 tw:py-lg tw:text-left tw:text-text tw:font-normal"
                      onClick={() => show({ kind: 'detail', id: u.id })}
                    >
                      <div className="tw:flex tw:items-center tw:gap-sm">
                        <strong className="tw:flex-1 tw:wrap-anywhere">
                          {u.username} · {u.account}
                        </strong>
                        {state === 'over' ? (
                          <span className="tw:text-error-fg tw:text-caption">
                            超额
                          </span>
                        ) : state === 'full' ? (
                          <span className="tw:text-caption">已满</span>
                        ) : null}
                        <Icon
                          name="Right"
                          size={15}
                          className="tw:text-secondary tw:shrink-0"
                        />
                      </div>
                      <QuotaUsage user={u} />
                    </Button>
                  </Card>
                );
              })
            )}
          </>
        )}
      </FieldStack>
    </Drawer>
  );
}

import { useRef, useEffect } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, InfiniteScroll, SearchBar, Tabs } from 'antd-mobile';
import {
  MailOutline,
  AddOutline,
  UserOutline,
  SetOutline,
} from 'antd-mobile-icons';
import { useQueries } from '@tanstack/react-query';
import {
  useAccountAccessControllerChoices,
  useAccountAccessControllerInbox,
  getDashboardControllerCardsQueryOptions,
} from '@rental-hub/api-client';
import { apartmentPath } from '../../lib/businessRoutes';
import usePageState from '../../hooks/usePageState';
import PrimaryPageLayout from '../../components/PrimaryPageLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import ApartmentAccessCard from './ApartmentAccessCard';
import useApartmentAccess from './useApartmentAccess';
import useEnterApartment from './useEnterApartment';

const cardPageSize = 12;

/** 公寓列表是所有账号的首页，搜索和归属筛选独立于工作台的会话。 */
export default function ApartmentsAccessPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { self, busy, confirmSwitch, atLimit, startCreation } =
    useApartmentAccess();
  const [keyword, setKeyword] = usePageState('keyword', '');
  const [group, setGroup] = usePageState('group', 'all');
  const [limit, setLimit] = usePageState('limit', cardPageSize);
  const [focus, setFocus] = usePageState('focus', '');
  const restored = useRef(false);
  const { target, afterLogin } =
    (location.state as { target?: string; afterLogin?: boolean } | null) ?? {};
  const options = { query: { refetchOnWindowFocus: true, gcTime: 0 } };
  const choices = useAccountAccessControllerChoices(options);
  const inbox = useAccountAccessControllerInbox(options);
  const grants = self.data?.data.grants ?? [];
  const platform = grants.length > 0;
  const list = choices.data?.data ?? [];
  const invitations = inbox.data?.data.length;
  const last = sessionStorage.getItem('lastMembership');
  const linked = list.find((a) =>
    target?.startsWith('/a/' + a.apartmentId + '/'),
  );
  const search = keyword.trim().toLowerCase();
  const matches = list.filter((a) =>
    [a.name, a.address, a.role].join(' ').toLowerCase().includes(search),
  );
  const groups = [
    { key: 'all', label: '全部', items: matches },
    {
      key: 'owned',
      label: '我拥有的',
      items: matches.filter((a) => a.isOwner),
    },
    {
      key: 'joined',
      label: '我加入的',
      items: matches.filter((a) => !a.isOwner),
    },
  ];
  const filtered = groups.find((item) => item.key === group)?.items ?? matches;
  const visible = filtered.slice(0, limit);
  const batches = Array.from(
    { length: Math.ceil(visible.length / cardPageSize) },
    (_, i) => visible.slice(i * cardPageSize, (i + 1) * cardPageSize),
  );
  const results = useQueries({
    queries: batches.map((batch) =>
      getDashboardControllerCardsQueryOptions(
        { membershipIds: batch.map((a) => a.membershipId) },
        options,
      ),
    ),
  });
  const incomplete = results.filter(
    (result, index) =>
      !result.isPending &&
      (result.isError ||
        batches[index].some((choice) => {
          const summary = result.data?.data.find(
            (row) => row.membershipId === choice.membershipId,
          );
          return !summary || summary.unavailable.length > 0;
        })),
  );
  const enter = useEnterApartment();
  const autoEntered = useRef(false);
  const only = list.length === 1 ? list[0] : undefined;
  // 仅登录后的首次选择可自动进入，保留平台管理、待处理邀请和外部链接的选择机会。
  useEffect(() => {
    if (
      !afterLogin ||
      autoEntered.current ||
      !choices.isSuccess ||
      !self.isSuccess ||
      invitations === undefined
    )
      return;
    autoEntered.current = true;
    window.history.replaceState(
      { ...window.history.state, usr: target ? { target } : null },
      '',
    );
    if (!only || platform || invitations !== 0 || (target && !linked)) return;
    enter.open(only.apartmentId, target);
  }, [
    afterLogin,
    choices.isSuccess,
    only,
    self.isSuccess,
    platform,
    invitations,
    target,
    linked,
    enter,
  ]);
  async function openApartment(
    id: string,
    membershipId: string,
    link?: string,
  ) {
    if (!(await confirmSwitch(id))) return;
    setFocus(membershipId);
    enter.open(id, link);
  }
  function restore(node: HTMLElement | null) {
    if (!node || restored.current) return;
    restored.current = true;
    node.focus({ preventScroll: true });
    node.scrollIntoView({ block: 'nearest' });
  }
  return (
    <main className="mx-auto max-w-300 pb-12">
      <PrimaryPageLayout
        title="我的公寓"
        actions={
          <nav aria-label="账号导航" className="flex items-center gap-1">
            {platform && (
              <Button
                className="touch-action-button"
                size="small"
                fill="none"
                aria-label="系统管理"
                disabled={busy}
                onClick={() => void navigate('/platform')}
              >
                <SetOutline className="text-xl" aria-hidden="true" />
                <span className="hidden md:inline">系统管理</span>
              </Button>
            )}
            <Button
              className="touch-action-button"
              size="small"
              fill="none"
              aria-label="个人账号"
              disabled={busy}
              onClick={() => void navigate('/account')}
            >
              <UserOutline className="text-xl" aria-hidden="true" />
              <span className="hidden md:inline">个人账号</span>
            </Button>
          </nav>
        }
      >
        {self.isError && (
          <Button size="small" onClick={() => void self.refetch()}>
            重新加载账号权限
          </Button>
        )}
        {inbox.isError && (
          <Button size="small" onClick={() => void inbox.refetch()}>
            重新加载邀请
          </Button>
        )}
        {!!list.length && !!invitations && (
          <Button
            block
            className="brand-foreground"
            color="primary"
            fill="outline"
            disabled={busy}
            onClick={() => void navigate('/my-apartments/invitations')}
          >
            <MailOutline aria-hidden="true" /> 待接受邀请 · {invitations}
          </Button>
        )}
        {!!list.length && (
          <SearchBar
            className="list-search"
            placeholder="搜索公寓"
            aria-label="搜索公寓名称、地址或角色"
            value={keyword}
            onChange={(value) => {
              setKeyword(value);
              setLimit(cardPageSize);
            }}
          />
        )}
        {target &&
          choices.isSuccess &&
          (linked ? (
            <Button
              size="small"
              block
              disabled={busy}
              onClick={() =>
                void openApartment(
                  linked.apartmentId,
                  linked.membershipId,
                  target,
                )
              }
            >
              <span className="break-all">
                {linked.name} · {linked.address}
              </span>{' '}
              <strong>打开链接</strong>
            </Button>
          ) : (
            <p className="supporting-text">你没有该链接所属公寓的访问权限。</p>
          ))}
        {!!list.length && (
          <Tabs
            activeLineMode="fixed"
            className="content-tabs"
            aria-label="公寓归属"
            activeKey={group}
            onChange={(key) => {
              setGroup(key);
              setLimit(cardPageSize);
            }}
          >
            {groups.map(({ key, label, items }) => (
              <Tabs.Tab
                key={key}
                className="tab-item"
                title={label + ' ' + items.length}
              />
            ))}
          </Tabs>
        )}
        <AsyncContent
          loading={choices.isLoading}
          error={choices.error}
          onRetry={() => void choices.refetch()}
          empty={!visible.length}
          emptyDescription={list.length ? '没有匹配的公寓' : '还没有公寓'}
          emptyHint={
            list.length
              ? undefined
              : invitations
                ? `有 ${invitations} 条待接受邀请，点击「加入公寓」查看。`
                : atLimit
                  ? '新建额度已用完，可联系公寓所有者邀请你加入。'
                  : '加入已有公寓需要公寓所有者的邀请。'
          }
          emptyAction={
            !list.length && (
              <div className="flex justify-center flex-wrap gap-2">
                {self.data && (
                  <Button
                    color="primary"
                    size="middle"
                    disabled={busy || atLimit}
                    onClick={startCreation}
                  >
                    <AddOutline aria-hidden="true" /> 新建公寓
                  </Button>
                )}
                <Button
                  color="primary"
                  size="middle"
                  fill={atLimit ? 'solid' : 'outline'}
                  disabled={busy}
                  onClick={() => void navigate('/my-apartments/invitations')}
                >
                  <MailOutline aria-hidden="true" /> 加入公寓
                </Button>
              </div>
            )
          }
          onClear={
            list.length
              ? () => {
                  setGroup('all');
                  setKeyword('');
                }
              : undefined
          }
        >
          {!!incomplete.length && (
            <Button
              size="small"
              fill="none"
              color="primary"
              className="touch-action-button"
              disabled={
                choices.isFetching ||
                incomplete.some((result) => result.isFetching)
              }
              onClick={() => {
                void choices.refetch();
                incomplete.forEach((result) => void result.refetch());
              }}
            >
              统计暂不可用，点击重试
            </Button>
          )}
          <section aria-label="公寓列表" className="card-grid gap-3">
            {visible.map((a, index) => {
              const summaries = results[Math.floor(index / cardPageSize)];
              return (
                <ApartmentAccessCard
                  key={a.membershipId}
                  choice={a}
                  busy={busy}
                  last={last === a.membershipId}
                  summary={
                    summaries.isError
                      ? undefined
                      : summaries.data?.data.find(
                          (row) => row.membershipId === a.membershipId,
                        )
                  }
                  loading={summaries.isPending}
                  failed={summaries.isError}
                  onOpen={(path) =>
                    void openApartment(
                      a.apartmentId,
                      a.membershipId,
                      path && apartmentPath(path, a.apartmentId),
                    )
                  }
                  restore={focus === a.membershipId ? restore : undefined}
                />
              );
            })}
          </section>
          {filtered.length > cardPageSize && (
            <InfiniteScroll
              hasMore={visible.length < filtered.length}
              loadMore={() => {
                setLimit((value) => value + cardPageSize);
                return Promise.resolve();
              }}
            />
          )}
        </AsyncContent>
      </PrimaryPageLayout>
    </main>
  );
}

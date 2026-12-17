import { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button, InfiniteScroll, SearchBar, Toast } from 'antd-mobile';
import {
  MailOutline,
  AddOutline,
  SearchOutline,
  CloseOutline,
} from 'antd-mobile-icons';
import { useQueries, useQueryClient } from '@tanstack/react-query';
import {
  getAccountAccessControllerChoicesQueryKey,
  useAccountAccessControllerSetPin,
  useAccountAccessControllerChoices,
  useAccountAccessControllerInbox,
  getDashboardControllerCardsQueryOptions,
} from '@rental-hub/api-client';
import { apartmentPath } from '../../lib/businessRoutes';
import usePageState from '../../hooks/usePageState';
import AccountHomeLayout from './AccountHomeLayout';
import AsyncContent from '../../components/AsyncContent/AsyncContent';
import ApartmentSwitcher, { type ApartmentView } from './ApartmentSwitcher';
import { getErrorMessage } from '../../lib/format';
import ApartmentOperationsSummary from './ApartmentOperationsSummary';
import ApartmentAccessCard from './ApartmentAccessCard';
import useApartmentAccess from './useApartmentAccess';
import useEnterApartment from './useEnterApartment';

const cardPageSize = 12;
const persistentSearchThreshold = 9;

/** 单公寓展示运营卡片，多公寓仅在负责运营分类按批查询统计。 */
export default function ApartmentsAccessPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { self, busy, confirmSwitch, atLimit, startCreation } =
    useApartmentAccess();
  const cache = useQueryClient();
  const [chosenGroup, setGroup] = usePageState<ApartmentView | null>(
    'group',
    null,
  );
  const [compactView, setCompactView] = usePageState('compactView', false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [keyword, setKeyword] = usePageState('keyword', '');
  const [limit, setLimit] = usePageState('panelLimit', cardPageSize);
  const [focus, setFocus] = usePageState('focus', '');
  const restored = useRef(false);
  const { target } = (location.state as { target?: string } | null) ?? {};
  const options = { query: { refetchOnWindowFocus: true, gcTime: 0 } };
  const choices = useAccountAccessControllerChoices(options);
  const inbox = useAccountAccessControllerInbox(options);
  const enter = useEnterApartment();
  const list = choices.data?.data ?? [];
  const responsibility = useAccountAccessControllerSetPin({
    mutation: {
      onError: (error) => Toast.show(getErrorMessage(error)),
      onSuccess: ({ data }, { membershipId }) => {
        if (
          !data.pinned &&
          !list.some((a) => a.pinned && a.membershipId !== membershipId)
        ) {
          setGroup((current) => (current === 'managed' ? 'all' : current));
        }
        Toast.show(data.pinned ? '已设为负责运营' : '已取消负责运营');
      },
      onSettled: () =>
        cache.invalidateQueries({
          queryKey: getAccountAccessControllerChoicesQueryKey(),
        }),
    },
  });
  const grants = self.data?.data.grants ?? [];
  const platform = grants.length > 0;
  const invitations = inbox.data?.data.length;
  const last = sessionStorage.getItem('lastMembership');
  const linked = list.find((a) =>
    target?.startsWith('/a/' + a.apartmentId + '/'),
  );
  const multiple = list.length > 1;
  const persistentSearch = list.length >= persistentSearchThreshold;
  const showSearch = persistentSearch || searchOpen || !!keyword;
  const hasManaged = list.some((a) => a.pinned);
  const defaultGroup = hasManaged ? 'managed' : 'all';
  const group = multiple ? (chosenGroup ?? defaultGroup) : 'all';
  const operating = !multiple || group === 'managed';
  const view = !operating
    ? 'directory'
    : multiple && compactView
      ? 'compact'
      : 'card';
  const search = multiple ? keyword.trim().toLowerCase() : '';
  const matches = list.filter((a) =>
    [a.name, a.address, a.role].join(' ').toLowerCase().includes(search),
  );
  const groups = {
    managed: matches.filter((a) => a.pinned),
    all: matches,
    created: matches.filter((a) => a.isCreator),
    joined: matches.filter((a) => !a.isCreator),
  };
  const selected = groups[group];
  const visible = selected.slice(0, limit);
  const emptyMessages = {
    managed: '暂无负责运营的公寓',
    all: '还没有公寓',
    created: '还没有创建公寓',
    joined: '还没有加入公寓',
  };
  const batches = Array.from(
    { length: operating ? Math.ceil(selected.length / cardPageSize) : 0 },
    (_, i) => selected.slice(i * cardPageSize, (i + 1) * cardPageSize),
  );
  const results = useQueries({
    queries: batches.map((batch) =>
      getDashboardControllerCardsQueryOptions(
        { membershipIds: batch.map((a) => a.membershipId) },
        options,
      ),
    ),
  });
  const summaries = results.map((result, index) => {
    const rows = result.isError ? [] : (result.data?.data ?? []);
    return batches[index].map((choice) =>
      rows.find((row) => row.membershipId === choice.membershipId),
    );
  });
  const incomplete = results.filter(
    (result, index) =>
      !result.isPending &&
      summaries[index].some((row) => !row || row.unavailable.length > 0),
  );

  function toggleSearch() {
    setSearchOpen(!showSearch);
    setKeyword('');
    setLimit(cardPageSize);
  }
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
    <AccountHomeLayout
      home="/my-apartments"
      switchable={platform}
      busy={busy}
      actions={
        multiple &&
        !persistentSearch && (
          <Button
            className="touch-action-button"
            size="small"
            fill="none"
            aria-label={showSearch ? '关闭搜索' : '搜索公寓'}
            aria-expanded={showSearch}
            onClick={toggleSearch}
          >
            {showSearch ? (
              <CloseOutline className="text-xl" aria-hidden="true" />
            ) : (
              <SearchOutline className="text-xl" aria-hidden="true" />
            )}
          </Button>
        )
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
      {multiple && (
        <>
          <ApartmentSwitcher
            value={group}
            counts={{
              managed: groups.managed.length,
              all: matches.length,
              created: groups.created.length,
              joined: groups.joined.length,
            }}
            onChange={(key) => {
              setGroup(key);
              setLimit(cardPageSize);
            }}
          />
          {(showSearch || (!operating && !!visible.length)) && (
            <div className="flex items-center justify-end gap-2">
              {showSearch && (
                <SearchBar
                  autoFocus={searchOpen}
                  className="list-search min-w-0 flex-1"
                  placeholder="搜索公寓"
                  aria-label="搜索公寓名称、地址或角色"
                  value={keyword}
                  onChange={(value) => {
                    setKeyword(value);
                    setLimit(cardPageSize);
                  }}
                />
              )}
              {!operating && !!visible.length && (
                <span className="text-ui-meta text-muted shrink-0">
                  {hasManaged ? '左滑调整运营范围' : '左滑设为负责运营'}
                </span>
              )}
            </div>
          )}
        </>
      )}
      <AsyncContent
        loading={choices.isLoading}
        error={choices.error}
        onRetry={() => void choices.refetch()}
        empty={!visible.length}
        emptyDescription={
          !list.length
            ? '还没有公寓'
            : search
              ? '没有匹配的公寓'
              : emptyMessages[group]
        }
        onClear={list.length && search ? () => setKeyword('') : undefined}
        emptyHint={
          list.length
            ? !search && group === 'managed'
              ? '切换到「全部公寓」，左滑公寓即可设为负责运营。'
              : undefined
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
      >
        {multiple && operating && (
          <ApartmentOperationsSummary
            rows={summaries.flat().filter((row) => row !== undefined)}
            count={selected.length}
            loading={results.some((result) => result.isPending)}
            compact={compactView}
            onToggle={() => setCompactView(!compactView)}
          />
        )}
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
        <section
          aria-label="公寓列表"
          className={
            view !== 'card'
              ? 'continuous-list card-frame overflow-hidden bg-surface'
              : 'card-grid gap-3'
          }
        >
          {visible.map((a, index) => {
            const batchIndex = Math.floor(index / cardPageSize);
            return (
              <ApartmentAccessCard
                key={a.membershipId}
                choice={a}
                busy={busy}
                saving={responsibility.isPending}
                onToggleResponsibility={() => {
                  if (multiple && group === 'all') setGroup('all');
                  responsibility.mutate({
                    membershipId: a.membershipId,
                    data: { pinned: !a.pinned },
                  });
                }}
                last={last === a.membershipId}
                view={view}
                summary={summaries[batchIndex]?.[index % cardPageSize]}
                loading={results[batchIndex]?.isPending}
                failed={results[batchIndex]?.isError}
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
        {selected.length > cardPageSize && (
          <InfiniteScroll
            hasMore={visible.length < selected.length}
            loadMore={() => {
              setLimit((value) => value + cardPageSize);
              return Promise.resolve();
            }}
          />
        )}
      </AsyncContent>
    </AccountHomeLayout>
  );
}

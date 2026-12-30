import {
  ApiError,
  apartmentGroupsControllerCreate as create,
  getApartmentGroupsControllerListQueryKey,
  apartmentGroupsControllerRemove as remove,
  apartmentGroupsControllerRename as rename,
  apartmentGroupsControllerReorder as reorder,
  apartmentGroupsControllerReplace as replace,
  useAccountAccessControllerChoices,
  useApartmentGroupsControllerList,
  type ApartmentGroupDto,
} from '@rental-hub/api-client';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useOutletContext } from 'react-router-dom';
import { useState } from 'react';
import { actionRowClasses } from '../../components/ui/styles';
import { Notice } from '../../components/business';
import {
  DrawerFooter,
  Button,
  Card,
  Drawer,
  FieldStack,
  Flex,
  LoadingState,
  TextInput,
  useConfirmation,
  Empty,
} from '../../components/ui';
import { all, type Selection } from '../../auth/ScopePicker';
import { usePortfolio } from '../../auth/usePortfolio';

/** 名称与成员分别保存，始终使用开始编辑时的版本，避免覆盖其他窗口的修改。 */
export default function GroupsPage() {
  const { current, selectScope } = useOutletContext<{
    current: Selection;
    selectScope: (value: Selection) => void;
  }>();
  const askUser = useConfirmation();

  const portfolio = usePortfolio();
  const client = useQueryClient();
  const [draft, setDraft] = useState<{
    group?: ApartmentGroupDto;
    ids: string[];
    name: string;
  }>();
  const list = useApartmentGroupsControllerList();
  const choices = useAccountAccessControllerChoices();
  const change = useMutation({
    mutationFn: (run: () => Promise<Selection | undefined>) => run(),
    onSuccess: async (selection) => {
      await client.invalidateQueries({
        queryKey: getApartmentGroupsControllerListQueryKey(),
      });
      setDraft(undefined);
      if (selection) selectScope(selection);
    },
  });
  const groups = list.data?.data;
  const items = choices.data?.data;
  const byId = new Map(items?.map((a) => [a.apartmentId, a]));
  function moveApartment(index: number, by: number) {
    if (!draft) return;
    const next = [...ids];
    next.splice(index + by, 0, ...next.splice(index, 1));
    setDraft({ ...draft, ids: next });
  }
  const busy = change.isPending;
  const group = draft?.group;
  const name = draft?.name.trim();
  const ids = draft?.ids ?? [];
  const membershipChanged =
    group &&
    JSON.stringify(group.apartments.map((a) => a.apartmentId)) !==
      JSON.stringify(ids);
  const conflict =
    change.error instanceof ApiError &&
    change.error.status === 409 &&
    change.error.message !== '组合名称已存在';
  function close() {
    change.reset();
    setDraft(undefined);
  }
  function save(run: () => Promise<{ data: ApartmentGroupDto }>) {
    change.mutate(async () => {
      const { data } = await run();
      return current.type === 'GROUP' && current.id === data.id
        ? { ...current, name: data.name }
        : undefined;
    });
  }
  function move(index: number, by: number) {
    if (!groups) return;
    const ordered = groups.map(({ id, version }) => ({ id, version }));
    ordered.splice(index + by, 0, ...ordered.splice(index, 1));
    change.mutate(async () => {
      await reorder({ groups: ordered });
      return undefined;
    });
  }
  /** 删除当前组合前明确告知用户将切换到全部公寓。 */
  async function discard(g: ApartmentGroupDto) {
    const active = current.type === 'GROUP' && current.id === g.id;
    if (
      await askUser(
        '删除「' +
          g.name +
          '」？公寓和业务记录会保留。' +
          (active ? '删除后切换至全部公寓。' : ''),
      )
    )
      change.mutate(async () => {
        await remove(g.id, { version: g.version });
        return active ? all : undefined;
      });
  }
  if (list.error || choices.error)
    return (
      <Notice
        error={list.error || choices.error}
        retry={() => {
          void list.refetch();
          void choices.refetch();
        }}
      />
    );
  if (!groups || !items) return <LoadingState>正在加载组合…</LoadingState>;

  const error = change.isError && (
    <div role="alert">
      {change.error instanceof ApiError
        ? change.error.message
        : '操作结果未确认，请重新加载核对。'}
      <Button
        appearance="link"
        onClick={() => {
          change.reset();
          setDraft(undefined);
          void list.refetch();
        }}
      >
        重新加载
      </Button>
    </div>
  );
  return (
    <>
      <FieldStack disabled={busy || conflict}>
        <Flex align="center" justify="space-between" wrap>
          <h2>我的组合 · {groups.length}</h2>
          <Button
            icon="Add"
            onClick={() => {
              change.reset();
              setDraft({ name: '', ids: [] });
            }}
          >
            新建组合
          </Button>
        </Flex>
        <small>同一公寓可加入多个公寓组合。调整组合不会改变成员权限。</small>
        {!groups.length && (
          <Empty>暂无组合，可新建组合集中查看常用公寓。</Empty>
        )}
        {groups.map((g, i) => (
          <Card stack as="section" key={g.id}>
            <Flex align="center" justify="space-between" wrap>
              <h3 className="tw:wrap-anywhere">
                {g.name} · {portfolio.summary(g)}
              </h3>
              {current.type === 'GROUP' && current.id === g.id && (
                <strong className="tw:text-accent">当前组合</strong>
              )}
            </Flex>
            <p>
              {g.apartments
                .map((a) =>
                  [a.name, byId.get(a.apartmentId)?.address]
                    .filter(Boolean)
                    .join(' · '),
                )
                .join('、') || '空组合'}
            </p>
            <Flex className={actionRowClasses}>
              <Button
                appearance="link"
                onClick={() =>
                  setDraft({
                    group: g,
                    name: g.name,
                    ids: g.apartments.map((a) => a.apartmentId),
                  })
                }
              >
                编辑
              </Button>
              <Button
                appearance="link"
                disabled={!i}
                onClick={() => move(i, -1)}
              >
                上移
              </Button>
              <Button
                appearance="link"
                disabled={i === groups.length - 1}
                onClick={() => move(i, 1)}
              >
                下移
              </Button>
              <Button
                appearance="plain"
                tone="danger"
                onClick={() => void discard(g)}
              >
                删除
              </Button>
            </Flex>
          </Card>
        ))}
      </FieldStack>
      {!draft && error}
      {draft && (
        <Drawer
          busy={busy}
          title={group ? '编辑组合' : '新建组合'}
          onClose={close}
        >
          {error}
          <FieldStack disabled={busy || conflict}>
            <TextInput
              label="组合名称"
              maxLength={50}
              disabled={membershipChanged}
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            {group && (
              <Button
                appearance="link"
                disabled={!name || name === group.name}
                onClick={() =>
                  save(() => rename(group.id, { version: group.version, name }))
                }
              >
                保存名称
              </Button>
            )}
            <h3>选择公寓 · {ids.length} 栋</h3>
            <small>
              勾选后可上移或下移调整顺序，也可保留空组合。
              {group && '名称与公寓名单需分别保存。'}
            </small>
            {ids.length > 0 && (
              <Card stack>
                {ids.map((id, i) => (
                  <Flex key={id} align="center" gap="sm">
                    <span className="tw:flex-1 tw:min-w-0 tw:wrap-anywhere">
                      {i + 1}. {byId.get(id)?.name ?? '不可用公寓'}
                      <small className="tw:block">
                        {byId.get(id)?.address || id.slice(-6)}
                      </small>
                    </span>
                    {([-1, 1] as const).map((by) => (
                      <Button
                        key={by}
                        appearance="link"
                        disabled={
                          (!!group && name !== group.name) || !ids[i + by]
                        }
                        onClick={() => moveApartment(i, by)}
                      >
                        {by === -1 ? '上移' : '下移'}
                      </Button>
                    ))}
                  </Flex>
                ))}
              </Card>
            )}
            {items.map((a) => (
              <TextInput
                key={a.apartmentId}
                label={
                  <span>
                    {a.name}{' '}
                    <small>
                      {a.address} · {a.apartmentId.slice(-6)}
                    </small>
                  </span>
                }
                type="checkbox"
                disabled={!!group && name !== group.name}
                checked={ids.includes(a.apartmentId)}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    ids: e.target.checked
                      ? [...ids, a.apartmentId]
                      : ids.filter((id) => id !== a.apartmentId),
                  })
                }
              />
            ))}
            <DrawerFooter>
              <Button
                disabled={
                  !name ||
                  (!!group && (name !== group.name || !membershipChanged))
                }
                onClick={() =>
                  save(() =>
                    group
                      ? replace(group.id, {
                          apartmentIds: ids,
                          version: group.version,
                        })
                      : create({ name, apartmentIds: ids }),
                  )
                }
              >
                {group ? '保存公寓' : '创建组合'}
              </Button>
            </DrawerFooter>
          </FieldStack>
        </Drawer>
      )}
    </>
  );
}

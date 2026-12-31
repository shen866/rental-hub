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
import { GroupApartments } from './GroupApartments';
import { symbolClasses } from '../../components/ui/styles';
import { GroupCard } from './GroupCard';
import { Notice } from '../../components/business';
import {
  DrawerFooter,
  Icon,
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
  const [sorting, setSorting] = useState(false);
  const askUser = useConfirmation();

  const portfolio = usePortfolio();
  const client = useQueryClient();
  const [draft, setDraft] = useState<{
    group?: ApartmentGroupDto;
    editingName?: boolean;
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
      <FieldStack
        className="tw:mx-auto tw:w-full tw:max-w-3xl"
        disabled={busy || conflict}
      >
        <Flex align="center" justify="space-between" gap="sm" wrap>
          <h2>我的组合 · {groups.length}</h2>
          <Flex align="center" gap="sm">
            {groups.length > 1 && (
              <Button appearance="link" onClick={() => setSorting(!sorting)}>
                {sorting ? '完成排序' : '排序'}
              </Button>
            )}
            {!sorting && (
              <Button
                icon="Add"
                onClick={() => {
                  change.reset();
                  setDraft({ name: '', ids: [] });
                }}
              >
                新建组合
              </Button>
            )}
          </Flex>
        </Flex>
        {sorting && (
          <small>每次移动自动保存，顶部切换面板会同步更新顺序。</small>
        )}
        {!groups.length && (
          <Empty>暂无组合，可新建组合集中查看常用公寓。</Empty>
        )}
        {groups.map((g, i) => (
          <GroupCard
            key={g.id}
            name={g.name}
            summary={portfolio.summary(g)}
            active={current.type === 'GROUP' && current.id === g.id}
            apartments={g.apartments.map((a) => ({
              ...a,
              address: byId.get(a.apartmentId)?.addressDetail,
            }))}
            actions={
              sorting
                ? {
                    kind: 'sort',
                    up: i ? () => move(i, -1) : undefined,
                    down: i < groups.length - 1 ? () => move(i, 1) : undefined,
                  }
                : {
                    kind: 'edit',
                    edit: () => {
                      change.reset();
                      setDraft({
                        group: g,
                        name: g.name,
                        ids: g.apartments.map((a) => a.apartmentId),
                      });
                    },
                  }
            }
          />
        ))}
      </FieldStack>
      {!draft && error}
      {draft && (
        <Drawer
          size="large"
          grouped
          busy={busy}
          title={
            draft.editingName ? '重命名组合' : group ? '编辑组合' : '新建组合'
          }
          onBack={
            draft.editingName && group
              ? () => {
                  change.reset();
                  setDraft({ ...draft, name: group.name, editingName: false });
                }
              : undefined
          }
          onClose={close}
        >
          {error}
          <FieldStack disabled={busy || conflict}>
            {group && !draft.editingName ? (
              <Card>
                <Flex align="center" gap="md">
                  <span className={symbolClasses}>
                    <Icon name="Layers" />
                  </span>
                  <h3 className="tw:min-w-0 tw:flex-1 tw:wrap-anywhere tw:text-section-title">
                    {group.name}
                  </h3>
                  <Button
                    appearance="link"
                    disabled={membershipChanged}
                    onClick={() => setDraft({ ...draft, editingName: true })}
                  >
                    重命名
                  </Button>
                </Flex>
              </Card>
            ) : (
              <Card>
                <TextInput
                  label="组合名称"
                  maxLength={50}
                  placeholder="例如，城东片区"
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </Card>
            )}
            {!draft.editingName && (
              <GroupApartments
                items={items}
                ids={ids}
                onChange={(next) => setDraft({ ...draft, ids: next })}
              />
            )}
            <DrawerFooter>
              {group && draft.editingName ? (
                <Button
                  disabled={!name || name === group.name}
                  onClick={() =>
                    save(() =>
                      rename(group.id, { version: group.version, name }),
                    )
                  }
                >
                  保存名称
                </Button>
              ) : (
                <Flex align="center" gap="md">
                  {group && (
                    <Button
                      appearance="plain"
                      className="tw:text-error-fg"
                      icon="Trash"
                      disabled={membershipChanged}
                      onClick={() => void discard(group)}
                    >
                      删除组合
                    </Button>
                  )}
                  <Button
                    className="tw:flex-1"
                    disabled={!name || (!!group && !membershipChanged)}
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
                    {group ? '保存组合' : '创建组合'}
                  </Button>
                </Flex>
              )}
            </DrawerFooter>
          </FieldStack>
        </Drawer>
      )}
    </>
  );
}

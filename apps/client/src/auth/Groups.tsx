import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ApiError,
  apartmentGroupsControllerCreate as create,
  apartmentGroupsControllerRename as rename,
  apartmentGroupsControllerReplace as replace,
  apartmentGroupsControllerReorder as reorder,
  apartmentGroupsControllerRemove as remove,
  getApartmentGroupsControllerListQueryKey,
  useApartmentGroupsControllerList,
  useAccountAccessControllerChoices,
  type ApartmentGroupDto,
} from '@rental-hub/api-client';
import Drawer from '../components/Drawer';
import Notice from '../components/Notice';
import { all, type Selection } from './ScopePicker';

/** 名称与成员分别保存，始终使用开始编辑时的版本，避免覆盖其他窗口的修改。 */
export default function Groups({
  current,
  onSelect,
  onClose,
}: {
  current: Selection;
  onSelect: (value: Selection) => void;
  onClose: () => void;
}) {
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
      if (selection) onSelect(selection);
    },
  });
  const groups = list.data?.data;
  const items = choices.data?.data;
  const busy = change.isPending;
  const group = draft?.group;
  const name = draft?.name.trim();
  const ids = draft?.ids ?? [];
  const membershipChanged =
    group &&
    JSON.stringify(group.apartments.map((a) => a.apartmentId)) !==
      JSON.stringify(ids);
  const conflict =
    change.error instanceof ApiError && change.error.status === 409;
  function close() {
    change.reset();
    if (draft) setDraft(undefined);
    else onClose();
  }
  function save(run: () => Promise<{ data: ApartmentGroupDto }>) {
    change.mutate(async () => {
      const { data } = await run();
      return { type: 'GROUP', name: data.name, id: data.id };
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
  function discard(g: ApartmentGroupDto) {
    const active = current.type === 'GROUP' && current.id === g.id;
    if (
      window.confirm(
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
  return (
    <Drawer
      title={draft ? (group ? '编辑组合' : '新建组合') : '管理组合'}
      onClose={close}
    >
      {change.isError && (
        <div role="alert">
          {change.error instanceof ApiError
            ? change.error.message
            : '操作结果未确认，请重新加载核对。'}
          <button
            onClick={() => {
              change.reset();
              setDraft(undefined);
              void list.refetch();
            }}
          >
            重新加载
          </button>
        </div>
      )}
      {list.error || choices.error ? (
        <Notice
          error={list.error || choices.error}
          retry={() => {
            void list.refetch();
            void choices.refetch();
          }}
        />
      ) : !groups || !items ? (
        <Notice message="正在加载组合…" />
      ) : (
        <fieldset disabled={busy || conflict} className="stack">
          {draft ? (
            <>
              <label>
                组合名称
                <input
                  maxLength={50}
                  disabled={membershipChanged}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              {group && (
                <button
                  disabled={!name || name === group.name}
                  onClick={() =>
                    save(() =>
                      rename(group.id, { version: group.version, name }),
                    )
                  }
                >
                  保存名称并切换
                </button>
              )}
              <h3>选择公寓 · {ids.length} 栋</h3>
              <small>
                按勾选顺序排列，可保留空组合。
                {group && '名称与公寓名单需分别保存。'}
              </small>
              {items.map((a) => (
                <label key={a.apartmentId} className="check">
                  <input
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
                  <span>
                    {a.name}{' '}
                    <small>
                      {a.address} · {a.apartmentId.slice(-6)}
                    </small>
                  </span>
                </label>
              ))}
              <button
                className="primary"
                disabled={!name || (!!group && name !== group.name)}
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
                {group ? '保存公寓并切换' : '创建并切换'}
              </button>
            </>
          ) : (
            <>
              <button
                className="primary"
                onClick={() => setDraft({ name: '', ids: [] })}
              >
                新建组合
              </button>
              {groups.map((g, i) => (
                <section className="card" key={g.id}>
                  <h3>
                    {g.name} · {g.apartmentCount} 栋
                  </h3>
                  <p>
                    {g.apartments.map((a) => a.name).join('、') || '空组合'}
                  </p>
                  <div className="teamActions">
                    <button
                      onClick={() =>
                        setDraft({
                          group: g,
                          name: g.name,
                          ids: g.apartments.map((a) => a.apartmentId),
                        })
                      }
                    >
                      编辑
                    </button>
                    <button disabled={!i} onClick={() => move(i, -1)}>
                      上移
                    </button>
                    <button
                      disabled={i === groups.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      下移
                    </button>
                    <button className="danger" onClick={() => discard(g)}>
                      删除
                    </button>
                  </div>
                </section>
              ))}
            </>
          )}
        </fieldset>
      )}
    </Drawer>
  );
}

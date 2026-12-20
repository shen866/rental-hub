import { useState, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  apartmentsControllerUpdateRoomRents,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import ActionError from '../../components/ActionError';

/** 同一公寓最多同时调整一百间的目标价，不改变已签租金。 */
export default function PriceRooms({
  rooms,
  id,
  saved,
}: {
  rooms: WorkspaceRoomDto[];
  id: string;
  saved: () => Promise<void>;
}) {
  const { scope } = useScope();
  const [selected, select] = useState<string[]>([]);
  const [keyword, search] = useState('');
  const change = useMutation({
    mutationFn: async (targetRent: number) =>
      apartmentsControllerUpdateRoomRents(
        id,
        { rooms: selected.map((id) => ({ id, targetRent })) },
        (await scope.enter(id)).request,
      ),
    onSuccess: saved,
  });
  const visible = rooms.filter((r) => r.roomNo.includes(keyword.trim()));
  /** 提交前核对选中总数，包括筛选后隐藏的已选房间。 */
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const amount = Number(new FormData(e.currentTarget).get('amount'));
    if (
      selected.length &&
      !change.isPending &&
      window.confirm(
        '将已选 ' +
          selected.length +
          ' 间的目标月租统一改为 ' +
          amount +
          ' 元？',
      )
    )
      change.mutate(amount);
  }
  return (
    <form onSubmit={submit}>
      <fieldset className="stack" disabled={change.isPending}>
        <label>
          目标月租（元）
          <input
            required
            type="number"
            min="0"
            max="9999999999.99"
            step="0.01"
            name="amount"
          />
        </label>
        <small>只调整挂牌价，不影响已有租约。每次最多 100 间。</small>
        <input
          type="search"
          placeholder="筛选房号"
          aria-label="筛选房号"
          value={keyword}
          onChange={(e) => search(e.target.value)}
        />
        <div className="line">
          <button
            type="button"
            disabled={visible.length > 100}
            onClick={() => select(visible.map((r) => r.roomId))}
          >
            仅选当前结果
          </button>
          <button type="button" onClick={() => select([])}>
            清空
          </button>
        </div>
        <div className="pair roomPreview">
          {visible.map((r) => (
            <label className="check" key={r.roomId}>
              <input
                type="checkbox"
                checked={selected.includes(r.roomId)}
                disabled={
                  selected.length >= 100 && !selected.includes(r.roomId)
                }
                onChange={(e) =>
                  select(
                    e.target.checked
                      ? [...selected, r.roomId]
                      : selected.filter((id) => id !== r.roomId),
                  )
                }
              />
              {r.roomNo}
            </label>
          ))}
        </div>
        <ActionError error={change.error} />
        <button className="primary" disabled={!selected.length}>
          设置 {selected.length} 间目标价
        </button>
      </fieldset>
    </form>
  );
}

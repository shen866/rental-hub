import { Confirm } from '../../components/ui/Overlay';
import { Button } from '../../components/ui/Controls';
import { CheckGroup, AmountInput, SearchBar } from '../../components/ui/Inputs';
import { useState, type FormEvent } from 'react';
import { money } from '../../lib/money';
import { Matrix } from '../../components/business/Housing';
import { unitsFor } from './RoomMatrix';
import { useMutation } from '@tanstack/react-query';
import {
  apartmentsControllerUpdateRoomRents,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import ActionError from '../../components/business/ActionError';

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
  const [pending, setPending] = useState<number>();
  const [limit, setLimit] = useState(false);
  function toggle(ids: string[]) {
    const all = ids.every((id) => selected.includes(id));
    const next = all
      ? selected.filter((id) => !ids.includes(id))
      : [...new Set([...selected, ...ids])];
    setLimit(next.length > 100);
    if (next.length <= 100) select(next);
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (selected.length && !change.isPending)
      setPending(Number(new FormData(e.currentTarget).get('amount')));
  }
  return (
    <>
      {' '}
      <form onSubmit={submit}>
        <CheckGroup className="stack" disabled={change.isPending}>
          <label>
            目标月租（元）
            <AmountInput
              required
              type="number"
              min="0"
              max="9999999999.99"
              step="0.01"
              name="amount"
            />
          </label>
          <small>只调整挂牌价，不影响已有租约。每次最多 100 间。</small>
          <SearchBar
            type="search"
            placeholder="筛选房号"
            aria-label="筛选房号"
            value={keyword}
            onChange={(e) => search(e.target.value)}
          />
          <div className="line">
            <Button
              variant="link"
              type="button"
              disabled={visible.length > 100}
              onClick={() => select(visible.map((r) => r.roomId))}
            >
              仅选当前结果
            </Button>
            <Button variant="link" type="button" onClick={() => select([])}>
              清空
            </Button>
          </div>
          <Matrix
            units={unitsFor(visible)}
            selected={selected}
            onPick={(u) => toggle([u.id])}
            onFloor={toggle}
          />
          {limit && <small role="alert">最多选择 100 间，请减少数量</small>}
          <ActionError error={change.error} />
          <Button type="submit" disabled={!selected.length}>
            设置 {selected.length} 间目标价
          </Button>
        </CheckGroup>
      </form>{' '}
      {pending !== undefined && (
        <Confirm
          title="核对目标月租"
          subject={'已选 ' + selected.length + ' 间'}
          action="确认修改"
          onClose={() => setPending(undefined)}
          onConfirm={() => {
            setPending(undefined);
            change.mutate(pending);
          }}
        >
          每间 {money(pending)}，不改变已签租约。
        </Confirm>
      )}
    </>
  );
}

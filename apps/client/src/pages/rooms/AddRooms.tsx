import { Segments, Button } from '../../components/ui/Controls';
import { TextInput } from '../../components/ui/Inputs';
import { FieldPair, Card } from '../../components/ui/Layout';
import { useState, type FormEvent } from 'react';
import { FloorDraft } from '../../components/business/Housing';
import { useMutation } from '@tanstack/react-query';
import {
  apartmentsControllerBatchCreateRooms,
  useAccountAccessControllerChoices,
  type WorkspaceRoomDto,
} from '@rental-hub/api-client';
import { useScope } from '../../auth/useScope';
import ActionError from '../../components/business/ActionError';
import Notice from '../../components/ui/Notice';
import RoomFields from './RoomFields';
import { roomData } from './roomData';

const previewLimit = 2000;
/** 先生成完整房号，拒绝重复、超额或无法一次预览的批次。实际新增数以服务器返回为准。 */
export default function AddRooms({
  id,
  saved,
  rooms,
}: {
  id: string;
  saved: () => Promise<void>;
  rooms: WorkspaceRoomDto[];
}) {
  const { scope, refresh } = useScope();
  const [batch, setBatch] = useState(false);
  const [single, setSingle] = useState('');
  const [floor, setFloor] = useState('1');
  const [end, setEnd] = useState('1');
  const [count, setCount] = useState('10');
  const [first, setFirst] = useState('1');
  const [prefix, setPrefix] = useState('');
  const choices = useAccountAccessControllerChoices();
  const create = useMutation({
    mutationFn: async (fields: FormData) => {
      const data = roomData(fields);
      const input = preview.map((r) => ({
        bedroomCount: data.bedroomCount ?? undefined,
        livingRoomCount: data.livingRoomCount ?? undefined,
        bathroomCount: data.bathroomCount ?? undefined,
        furnishings: data.furnishings.length ? data.furnishings : undefined,
        area: data.area ?? undefined,
        targetRent: data.targetRent ?? undefined,
        ...r,
      }));
      const target = await scope.enter(id);
      const added = (
        await apartmentsControllerBatchCreateRooms(
          id,
          { rooms: input },
          target.request,
        )
      ).data;
      if (!added) throw new Error('没有收到新增房间结果');
      return added;
    },
  });
  const quota = choices.data?.data.find((a) => a.apartmentId === id)?.rooms;
  const total = batch ? (Number(end) - Number(floor) + 1) * Number(count) : 1;
  const valid =
    Number.isInteger(Number(floor)) &&
    floor !== '' &&
    Number.isSafeInteger(total) &&
    total > 0 &&
    total <= previewLimit &&
    (!batch ||
      (end !== '' &&
        Number.isInteger(Number(end)) &&
        Number.isInteger(Number(first)) &&
        Number(count) > 0 &&
        Number.isInteger(Number(count)) &&
        Number(first) > 0));
  const digits = Math.max(2, String(Number(first) + Number(count) - 1).length);
  const preview = valid
    ? Array.from({ length: total }, (_, i) => {
        const level =
          Number(floor) + (batch ? Math.floor(i / Number(count)) : 0);
        return {
          floor: level,
          roomNo: batch
            ? prefix.trim() +
              level +
              String(Number(first) + (i % Number(count))).padStart(digits, '0')
            : single.trim(),
        };
      })
    : [];
  const existing = new Set(rooms.map((r) => r.roomNo));
  const duplicate = preview.filter((r) => existing.has(r.roomNo));
  const error = !valid
    ? '请核对楼层和数量，每批最多预览 ' + previewLimit + ' 间'
    : duplicate.length
      ? '已存在房号：' +
        duplicate
          .slice(0, 6)
          .map((r) => r.roomNo)
          .join('、')
      : quota !== undefined && quota >= 0 && rooms.length + total > quota
        ? '超过房间额度，请减少数量或联系管理员'
        : null;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!error && !create.isPending && quota !== undefined)
      create.mutate(new FormData(e.currentTarget));
  }
  if (choices.error)
    return (
      <Notice error={choices.error} retry={() => void choices.refetch()} />
    );
  if (choices.data && quota === undefined)
    return (
      <Notice message="当前公寓已不可用，请重新验证权限" retry={refresh} />
    );
  if (create.data)
    return (
      <div className="stack" role="status">
        已新增 {create.data.length} 间，跳过 {total - create.data.length}{' '}
        间重复房号
        <Button onClick={() => void saved()}>完成</Button>
      </div>
    );
  return (
    <form onSubmit={submit}>
      <fieldset disabled={create.isPending} className="stack">
        <Segments
          label="新增方式"
          items={['单间', '批量']}
          value={batch ? '批量' : '单间'}
          onChange={(v) => setBatch(v === '批量')}
        />
        <FieldPair>
          <label>
            {batch ? '起始楼层' : '楼层'}
            <TextInput
              type="number"
              required
              min="-2147483648"
              max="2147483647"
              value={floor}
              onChange={(e) => setFloor(e.target.value)}
            />
          </label>
          {batch ? (
            <>
              <label>
                结束楼层
                <TextInput
                  type="number"
                  min={floor}
                  max="2147483647"
                  required
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </label>
              <label>
                每层间数
                <TextInput
                  type="number"
                  min="1"
                  required
                  value={count}
                  onChange={(e) => setCount(e.target.value)}
                />
              </label>
              <label>
                起始序号
                <TextInput
                  type="number"
                  min="1"
                  max="999999"
                  required
                  value={first}
                  onChange={(e) => setFirst(e.target.value)}
                />
              </label>
            </>
          ) : (
            <label>
              房号
              <TextInput
                required
                pattern=".*\S.*"
                maxLength={100}
                value={single}
                onChange={(e) => setSingle(e.target.value)}
              />
            </label>
          )}
        </FieldPair>
        {batch && (
          <label>
            房号前缀（选填）
            <TextInput
              maxLength={40}
              value={prefix}
              onChange={(e) => setPrefix(e.target.value)}
            />
          </label>
        )}
        <small>
          已有 {rooms.length} 间 · 额度{' '}
          {quota === undefined ? '查询中' : quota < 0 ? '不限' : quota + ' 间'}
        </small>
        {batch && valid && (
          <Card as="div">
            <h3>房号预览 · {total} 间</h3>
            <FloorDraft rooms={preview} existing={existing} />
          </Card>
        )}
        {error && <small role="alert">{error}</small>}
        <RoomFields />
        <ActionError error={create.error} />
        <Button
          type="submit"
          disabled={
            !!error || quota === undefined || (!batch && !single.trim())
          }
        >
          确认新增 {valid ? total : 0} 间
        </Button>
      </fieldset>
    </form>
  );
}

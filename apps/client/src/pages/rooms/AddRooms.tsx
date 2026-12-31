import {
  apartmentsControllerBatchCreateRooms,
  useAccountAccessControllerChoices,
} from '@rental-hub/api-client';
import { useMutation } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice, OperationError } from '../../components/business';
import {
  DrawerFooter,
  Button,
  Card,
  FieldStack,
  FormStack,
  Grid,
  Segments,
  TextInput,
  useDrawerBusy,
} from '../../components/ui';
import { FloorDraft } from './FloorDraft';
import RoomFields from './RoomFields';
import { roomData } from './roomData';

const previewLimit = 2000;
/** 先生成完整房号，批量排除已有和取消勾选的房号，拒绝无效、超额或无法一次预览的批次。实际新增数以服务器返回为准。 */
export default function AddRooms({
  id,
  initialize,
  saved,
  rooms,
}: {
  id: string;
  initialize?: boolean;
  saved: (message: string) => Promise<void>;
  rooms: readonly { roomNo: string }[];
}) {
  const { scope, refresh } = useScope();
  const [batch, setBatch] = useState(!!initialize);
  const [single, setSingle] = useState('');
  const [floor, setFloor] = useState('1');
  const [end, setEnd] = useState('1');
  const [count, setCount] = useState('10');
  const [first, setFirst] = useState('1');
  const [prefix, setPrefix] = useState('');
  const [excluded, setExcluded] = useState(new Set<string>());
  const choices = useAccountAccessControllerChoices();
  const create = useMutation({
    mutationFn: async (fields: FormData) => {
      const data = roomData(fields);
      const input = selected.map((r) => ({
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
    onSuccess: (added) =>
      saved(
        '已新增 ' +
          added.length +
          ' 间' +
          (added.length < total
            ? '，跳过 ' + (total - added.length) + ' 间重复房号'
            : ''),
      ),
  });
  useDrawerBusy(create.isPending);
  const targetChoice = choices.data?.data.find((a) => a.apartmentId === id);
  const quota =
    targetChoice?.remainingRooms ??
    (targetChoice &&
      (targetChoice.rooms < 0
        ? -1
        : Math.max(0, targetChoice.rooms - rooms.length)));
  const generatedCount = batch
    ? (Number(end) - Number(floor) + 1) * Number(count)
    : 1;
  const valid =
    Number.isInteger(Number(floor)) &&
    floor !== '' &&
    Number.isSafeInteger(generatedCount) &&
    generatedCount > 0 &&
    generatedCount <= previewLimit &&
    (!batch ||
      (end !== '' &&
        Number.isInteger(Number(end)) &&
        Number.isInteger(Number(first)) &&
        Number(count) > 0 &&
        Number.isInteger(Number(count)) &&
        Number(first) > 0));
  const digits = Math.max(2, String(Number(first) + Number(count) - 1).length);
  const preview = valid
    ? Array.from({ length: generatedCount }, (_, i) => {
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
  const selected = batch
    ? preview.filter((r) => !existing.has(r.roomNo) && !excluded.has(r.roomNo))
    : preview;
  const total = selected.length;
  function toggleRoom(no: string) {
    const next = new Set(excluded);
    if (next.has(no)) next.delete(no);
    else next.add(no);
    setExcluded(next);
  }
  const error = !valid
    ? '请核对楼层和数量，每批最多预览 ' + previewLimit + ' 间'
    : !batch && existing.has(single.trim())
      ? '已存在房号：' + single.trim()
      : !total
        ? '请至少选择一个未建房号'
        : quota !== undefined && quota >= 0 && total > quota
          ? '所有者共享额度还差 ' +
            (total - quota) +
            ' 间，请减少数量或联系管理员'
          : null;
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!error && !create.isPending && quota !== undefined)
      create.mutate(new FormData(e.currentTarget));
  }
  if (choices.error)
    return (
      <Notice
        error={choices.error}
        busy={choices.isFetching}
        retry={() => void choices.refetch()}
      />
    );
  if (choices.data && quota === undefined)
    return (
      <Notice message="当前公寓已不可用，请重新验证权限" retry={refresh} />
    );
  return (
    <FormStack className="" onSubmit={submit}>
      <div data-drawer-preview="" className="tw:mb-sm">
        <h3>
          {choices.data?.data.find((a) => a.apartmentId === id)?.name} · 已有{' '}
          {rooms.length} 间
        </h3>
      </div>
      <FieldStack disabled={create.isPending}>
        <Segments
          className=""
          label="新增方式"
          items={[
            { value: 'single', label: '单间' },
            { value: 'batch', label: '批量' },
          ]}
          value={batch ? 'batch' : 'single'}
          onChange={(v) => {
            setExcluded(new Set());
            setBatch(v === 'batch');
          }}
        />
        {batch && (
          <Grid columns={2}>
            <Button
              type="button"
              appearance="option"
              onClick={() =>
                setEnd(String(Math.max(Number(floor), Number(end)) + 1))
              }
            >
              ＋ 添加楼层
            </Button>
            <Button
              type="button"
              appearance="option"
              onClick={() => setCount(String(Number(count) + 1))}
            >
              ＋ 添加编号
            </Button>
          </Grid>
        )}
        <Grid columns={2}>
          <TextInput
            label={batch ? '起始楼层' : '楼层'}
            type="number"
            required
            min="-2147483648"
            max="2147483647"
            value={floor}
            onChange={(e) => {
              setExcluded(new Set());
              setFloor(e.target.value);
            }}
          />
          {batch ? (
            <>
              <TextInput
                label="结束楼层"
                type="number"
                min={floor}
                max="2147483647"
                required
                value={end}
                onChange={(e) => {
                  setExcluded(new Set());
                  setEnd(e.target.value);
                }}
              />
              <TextInput
                label="每层间数"
                type="number"
                min="1"
                required
                value={count}
                onChange={(e) => {
                  setExcluded(new Set());
                  setCount(e.target.value);
                }}
              />
              <TextInput
                label="起始序号"
                type="number"
                min="1"
                max="999999"
                required
                value={first}
                onChange={(e) => {
                  setExcluded(new Set());
                  setFirst(e.target.value);
                }}
              />
            </>
          ) : (
            <TextInput
              label="房号"
              required
              pattern=".*\S.*"
              maxLength={100}
              value={single}
              onChange={(e) => setSingle(e.target.value)}
            />
          )}
        </Grid>
        {batch && (
          <TextInput
            label="房号前缀（选填）"
            maxLength={40}
            value={prefix}
            onChange={(e) => {
              setExcluded(new Set());
              setPrefix(e.target.value);
            }}
          />
        )}
        <small>
          本栋 {rooms.length} 间 · 所有者共享额度{' '}
          {quota === undefined
            ? '查询中'
            : quota < 0
              ? '不限'
              : '剩余 ' + quota + ' 间'}
        </small>
        {batch && valid && (
          <Card as="div">
            <h3>房号预览 · 待新增 {total} 间</h3>
            <small>已有房号自动跳过，点击其他房号可取消或恢复选择。</small>
            <FloorDraft
              rooms={preview}
              existing={existing}
              selected={new Set(selected.map((r) => r.roomNo))}
              onToggle={toggleRoom}
            />
          </Card>
        )}
        {error && <small role="alert">{error}</small>}
        <RoomFields />
        <OperationError error={create.error} />
        <DrawerFooter>
          <Button
            type="submit"
            disabled={
              !!error || quota === undefined || (!batch && !single.trim())
            }
          >
            确认新增 {valid ? total : 0} 间
          </Button>
        </DrawerFooter>
      </FieldStack>
    </FormStack>
  );
}

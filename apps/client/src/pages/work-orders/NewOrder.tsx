import {
  workOrdersControllerCreate,
  usersControllerListOptions,
  workOrderTypeOptions,
  type WorkOrderDto,
} from '@rental-hub/api-client';
import { useRead } from '../../auth/useRead';
import { OperatingAction, Notice } from '../../components/business';
import { Choice, DateField, FormItem, TextInput } from '@rental-hub/ui';
import { read } from '@rental-hub/frontend/read';
import { today } from '../../lib/today';
/** 从房间详情或选房器进入，房间与提交身份始终属于同一公寓。 */
export function NewOrder({
  id,
  done,
  rooms,
  hidden,
  onEdit,
}: {
  id: string;
  hidden?: boolean;
  onEdit: () => void;
  done: () => void;
  rooms: { roomId: string; roomNo: string }[];
}) {
  const people = useRead(id, ['assignees'], usersControllerListOptions);
  return (
    <OperatingAction
      id={id}
      title="提交工单"
      hidden={hidden}
      onChange={onEdit}
      disabled={!rooms.length}
      done={done}
      run={(f, r) =>
        workOrdersControllerCreate(
          {
            apartmentId: id,
            roomIds: rooms.map((r) => r.roomId),
            type: read(f, 'type') as WorkOrderDto['type'],
            description: read(f, 'description'),
            assigneeId: read(f, 'assigneeId') || undefined,
            expectedCompletionAt: read(f, 'date'),
            affectsRental: f.has('block'),
          },
          r,
        )
      }
    >
      <FormItem label="工单类型">
        <Choice
          label="工单类型"
          name="type"
          options={[
            ...workOrderTypeOptions.map((t) => ({
              value: t.value,
              label: t.label,
            })),
          ]}
        />
      </FormItem>
      <small>已选 {rooms.map((r) => r.roomNo).join('、') || '无'}</small>
      <FormItem label="预计完工日">
        <DateField
          label="预计完工日"
          name="date"
          required
          defaultValue={today()}
        />
      </FormItem>
      <TextInput
        label="问题描述"
        name="description"
        pattern=".*\S.*"
        required
      />
      {people.error ? (
        <Notice error={people.error} retry={() => void people.refetch()} />
      ) : null}
      <FormItem label="负责人">
        <Choice
          label="负责人"
          name="assigneeId"
          defaultValue=""
          options={[
            { value: '', label: '由我负责' },
            ...(people.data ?? []).map((u) => ({
              value: u.id,
              label: u.username,
            })),
          ]}
        />
      </FormItem>
      <TextInput label="验收前限制出租" type="checkbox" name="block" />
      <small>勾选后，所选房间在工单完成前不能出租。</small>
    </OperatingAction>
  );
}

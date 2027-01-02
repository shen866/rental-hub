import { useState } from 'react';
import { useScope } from '../../auth/useScope';
import { Amount, PaymentMethodField } from '../../components/business';
import { paymentMethod } from '../../components/business/payment';
import {
  workOrdersControllerRecordRepair,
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
  done: (completed: boolean) => void;
  rooms: { roomId: string; roomNo: string }[];
}) {
  const { can } = useScope();
  const [requestId] = useState(() => crypto.randomUUID());
  const [finished, setFinished] = useState(false);
  const [paid, setPaid] = useState(false);
  const backfill = finished && can(id, 'work_order:accept');
  const payment = backfill && paid && can(id, 'disbursement:pay');
  const people = useRead(id, ['assignees'], usersControllerListOptions);
  return (
    <OperatingAction
      id={id}
      title={backfill ? '确认补记维修' : '提交工单'}
      confirm={
        backfill
          ? payment
            ? '确认已验收并实际付清？将同时记录维修与付款。'
            : '确认已验收？有费用时生成待付款。'
          : undefined
      }
      hidden={hidden}
      onChange={onEdit}
      disabled={!rooms.length}
      done={() => done(backfill)}
      run={(f, r) =>
        backfill
          ? workOrdersControllerRecordRepair(
              {
                requestId,
                apartmentId: id,
                roomIds: rooms.map((room) => room.roomId),
                description: read(f, 'description'),
                cost: Number(read(f, 'amount')),
                method: payment ? paymentMethod(f) : undefined,
              },
              r,
            )
          : workOrdersControllerCreate(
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
      {can(id, 'work_order:accept') && (
        <TextInput
          label="补记今天已修好的维修"
          type="checkbox"
          checked={backfill}
          onChange={(event) => setFinished(event.target.checked)}
        />
      )}
      {!backfill && (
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
      )}
      <small>已选 {rooms.map((r) => r.roomNo).join('、') || '无'}</small>
      {!backfill && (
        <FormItem label="预计完工日">
          <DateField
            label="预计完工日"
            name="date"
            required
            defaultValue={today()}
          />
        </FormItem>
      )}
      <TextInput
        label="问题描述"
        name="description"
        pattern=".*\S.*"
        required
      />
      {backfill ? (
        <>
          <small>
            已有工单请从原单完工，避免重复记账。补记使用今天的日期。
          </small>
          <Amount label="维修成本（元）" min={payment ? 0.01 : 0} />
          {can(id, 'disbursement:pay') && (
            <TextInput
              type="checkbox"
              label="已实际付清"
              checked={payment}
              onChange={(event) => setPaid(event.target.checked)}
            />
          )}
          {payment && <PaymentMethodField label="付款方式" />}
        </>
      ) : (
        <>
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
        </>
      )}
    </OperatingAction>
  );
}

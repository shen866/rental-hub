import { read } from '@rental-hub/frontend/read';
import {
  leasesControllerPrepareTransfer,
  leaseTransferControllerCancel,
  leaseTransferControllerSchedule,
  roomsControllerListOptions,
  type LeaseDetailResponseDto,
  type LeaseTransferPlanDto,
  type TransferHandoverDto,
} from '@rental-hub/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useScope } from '../../auth/useScope';
import { Notice, OperationError } from '../../components/business';
import {
  Card,
  DateField,
  LoadingState,
  Note,
  Button,
  FormStack,
  Info,
  shiftDay,
  useConfirmation,
  useDrawerBusy,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { TransferConfirmation } from './TransferConfirmation';
import { TransferHandover } from './TransferHandover';
import { TransferSchedule } from './TransferSchedule';
import { TransferTerms } from './TransferTerms';
import { useLeaseTaskStep, type LeaseTask } from './useLeaseTask';
import { useTransferSettlement } from './useTransferSettlement';
/** 按交接日查可换房源，计划落库后才进入验收。 */
export default function Transfer({
  lease,
  apartmentId,
  today,
  changed,
  collect,
  task,
}: {
  lease: LeaseDetailResponseDto;
  apartmentId: string;
  today: string;
  changed: (planned: boolean) => Promise<void>;
  collect: () => void;
  task: LeaseTask;
}) {
  const { scope, can } = useScope();
  const { id, plannedTransferRoomId: targetRoomId } = lease;
  const earliest =
    lease.startDate.slice(0, 10) >= today
      ? shiftDay(lease.startDate.slice(0, 10), 1)
      : today;
  const [day, setDay] = useState(
    lease.plannedTransferDate?.slice(0, 10) ?? earliest,
  );
  const end = lease.endDate?.slice(0, 10);
  const [offset, setOffset] = useState(false);
  const [balance, setBalance] = useState<TransferHandoverDto>();
  const prepare = useMutation({
    mutationFn: async () =>
      (
        await leasesControllerPrepareTransfer(
          id,
          (await scope.enter(apartmentId)).request,
        )
      ).data,
    onSuccess: (next) => {
      setBalance(next);
      setOffset(false);
    },
    onError: () => setBalance(undefined),
  });
  const [selected, select] = useState('');
  const [page, setPage] = useState(1);
  const ask = useConfirmation();
  const [choosing, choose] = useState(true);
  const rooms = useQuery({
    queryKey: [
      ...scope.queryKey,
      end,
      today,
      apartmentId,
      'targets',
      id,
      day,
      page,
      targetRoomId,
    ],
    enabled:
      !!day && (!!targetRoomId || (day >= earliest && (!end || day <= end))),
    queryFn: async () => {
      const target = await scope.enter(apartmentId);
      return (
        await roomsControllerListOptions(
          {
            status: 'VACANT',
            availableFrom: targetRoomId ? (day < today ? today : day) : day,
            availableTo: end,
            transferLeaseId: id,
            page,
            roomId: targetRoomId ?? undefined,
            pageSize: 100,
          },
          target.request,
        )
      ).data;
    },
  });
  const [reschedule, editDate] = useState<LeaseTransferPlanDto>();
  const plan = useMutation({
    mutationFn: async (input: LeaseTransferPlanDto | null) => {
      const { request } = await scope.enter(apartmentId);
      if (!input) await leaseTransferControllerCancel(id, request);
      else await leaseTransferControllerSchedule(id, input, request);
    },
    onSuccess: (_, input) => {
      setDay(input?.handoverDate ?? earliest);
      editDate(undefined);
      prepare.reset();
      setBalance(undefined);
      setOffset(false);
      select('');
      setPage(1);
      return changed(!!input);
    },
  });
  const target = rooms.data?.items.find((r) => r.id === targetRoomId);
  const route = lease.room.roomNo + ' → ' + (target?.roomNo ?? '目标房间');
  const { quote, confirm, review, allowed } = useTransferSettlement(
    lease,
    apartmentId,
    balance,
    offset,
    route,
    () => changed(false),
  );
  const pending =
    prepare.isPending || plan.isPending || quote.isPending || confirm.isPending;
  useDrawerBusy(pending);
  function previous() {
    if (reschedule) {
      editDate(undefined);
      plan.reset();
      return;
    }
    if (review) {
      if (confirm.isError) prepare.mutate();
      confirm.reset();
      quote.reset();
    } else choose(true);
  }
  const second = !!reschedule || (targetRoomId ? !!review : !choosing);
  useLeaseTaskStep(task, second ? 1 : 0, second ? previous : undefined);
  /** 已确认的金额仅可随对应的试算快照提交一次。 */
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (pending) return;
    if (reschedule) {
      if (
        reschedule.handoverDate &&
        reschedule.handoverDate !== reschedule.previousDate
      )
        plan.mutate(reschedule);
      return;
    }
    if (!targetRoomId) {
      if (
        !choosing &&
        selected &&
        rooms.data?.items.some((item) => item.id === selected)
      )
        plan.mutate({
          targetRoomId: selected,
          handoverDate: day,
          initialWaterReading: form.get('planWater')
            ? Number(form.get('planWater'))
            : undefined,
          initialPowerReading: form.get('planPower')
            ? Number(form.get('planPower'))
            : undefined,
          planNote: read(form, 'planNote') || undefined,
        });
    } else if (!balance || (balance.unpaidAmount > 0 && !offset)) return;
    else if (!review) {
      task.edit();
      quote.mutate(form);
    } else if (allowed && confirm.isIdle) confirm.mutate(form);
  }
  return (
    <FormStack
      step
      onSubmit={submit}
      onChangeCapture={targetRoomId ? task.edit : undefined}
    >
      {rooms.error && (
        <Notice
          error={rooms.error}
          busy={rooms.isFetching}
          retry={() => void rooms.refetch()}
        />
      )}
      <OperationError
        error={prepare.error ?? plan.error ?? quote.error ?? confirm.error}
      />
      {reschedule ? (
        <Card stack>
          <Info label="原预约日期">{reschedule.previousDate}</Info>
          <Note>只修改交接日，目标房间、表底和预约说明不变。</Note>
          <DateField
            label="新换房日期"
            min={earliest}
            max={end}
            value={reschedule.handoverDate}
            onChange={(handoverDate) =>
              editDate({ ...reschedule, handoverDate })
            }
          />
          <Button
            type="submit"
            disabled={
              pending ||
              !reschedule.handoverDate ||
              reschedule.handoverDate === reschedule.previousDate
            }
          >
            确认改期
          </Button>
        </Card>
      ) : !targetRoomId ? (
        <TransferSchedule
          {...{
            selected,
            select: (id: string) => {
              select(id);
              choose(false);
              task.edit();
            },
            choosing,
            previous,
            edit: task.edit,
            day,
            setDay,
            page,
            setPage,
            earliest,
            end,
            today,
            rooms,
            pending,
          }}
        />
      ) : (
        <>
          {!review && (
            <Card stack>
              <Info label="换房路线">{route}</Info>
              <Info label="预约日期">{day}</Info>
              {lease.planNote && <Info label="预约说明">{lease.planNote}</Info>}
              {!balance && (
                <Info label="换入房间挂牌月租">
                  {target?.targetRent != null
                    ? money(target.targetRent)
                    : '交接时填写'}
                </Info>
              )}
              {!balance && (
                <Button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    editDate({
                      previousRoomId: targetRoomId,
                      previousDate: day,
                      targetRoomId,
                      handoverDate: day,
                      initialWaterReading: lease.plannedWaterReading,
                      initialPowerReading: lease.plannedPowerReading,
                      planNote: lease.planNote,
                    })
                  }
                >
                  修改换房日期
                </Button>
              )}
              <Button
                appearance="link"
                type="button"
                disabled={pending}
                onClick={() =>
                  void ask('确认取消换房预约并释放目标房间？').then((ok) => {
                    if (ok) plan.mutate(null);
                  })
                }
              >
                取消换房预约
              </Button>
            </Card>
          )}
          {day > today ? (
            <Note>交接日到达后可办理换房。</Note>
          ) : !target ? (
            rooms.isPending ? (
              <LoadingState>正在查询目标房间…</LoadingState>
            ) : (
              !rooms.error && (
                <Notice message="目标房间当前不可换入，请重新预约。" />
              )
            )
          ) : (
            <>
              {!review && (
                <TransferHandover
                  pending={pending}
                  prepare={() =>
                    task.discard(() => {
                      setBalance(undefined);
                      prepare.mutate();
                    }, '重新核对原房？')
                  }
                  balance={balance}
                  offset={offset}
                  setOffset={(value) => {
                    if (value) setOffset(true);
                    else
                      task.discard(
                        () => setOffset(false),
                        '取消抵扣并清空交接输入？',
                      );
                  }}
                  collect={collect}
                  canCollect={
                    can(apartmentId, 'bill:view') &&
                    can(apartmentId, 'payment:collect')
                  }
                />
              )}
              {balance && (!balance.unpaidAmount || offset) && (
                <>
                  <TransferTerms
                    lease={lease}
                    balance={balance}
                    offset={offset}
                    rent={target.targetRent}
                    edit={task.edit}
                    reviewing={!!review}
                    pending={pending}
                  />
                  {review && (
                    <TransferConfirmation
                      route={route}
                      review={review}
                      input={quote.data.input}
                      allowed={allowed}
                      idle={confirm.isIdle}
                      pending={confirm.isPending}
                      reset={previous}
                    />
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </FormStack>
  );
}

import {
  leasesControllerPrepareTransfer,
  leaseTransferControllerCancel,
  leaseTransferControllerSchedule,
  roomsControllerListOptions,
  type LeaseDetailResponseDto,
  type PaymentMethod,
} from '@rental-hub/api-client';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useScope } from '../../auth/useScope';
import { Brief, OperationError } from '../../components/business';
import {
  DrawerFooter,
  Button,
  FormStack,
  Info,
  shiftDay,
  useConfirmation,
  useDrawerBusy,
} from '../../components/ui';
import { money } from '../../lib/money';
import { TransferConfirmation } from './TransferConfirmation';
import { TransferHandover } from './TransferHandover';
import { TransferSchedule } from './TransferSchedule';
import { TransferTerms } from './TransferTerms';
import { useDrawerStep } from '../../components/business';
import { useTransferSettlement } from './useTransferSettlement';
/** 按交接日查可换房源，计划落库后才进入验收。 */
export default function Transfer({
  lease,
  apartmentId,
  today,
  changed,
  collect,
  title,
}: {
  lease: LeaseDetailResponseDto;
  apartmentId: string;
  today: string;
  changed: () => void;
  collect: () => void;
  title: string;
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
  const prepare = useMutation({
    mutationFn: async () =>
      (
        await leasesControllerPrepareTransfer(
          id,
          (await scope.enter(apartmentId)).request,
        )
      ).data,
    onSuccess: () => setOffset(false),
  });
  const balance = prepare.data;
  const [selected, select] = useState('');
  const [page, setPage] = useState(1);
  const ask = useConfirmation();
  useDrawerStep(selected || !!targetRoomId ? 1 : undefined);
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
  const plan = useMutation({
    mutationFn: async (form: FormData | null) => {
      const { request } = await scope.enter(apartmentId);
      if (!form) await leaseTransferControllerCancel(id, request);
      else
        await leaseTransferControllerSchedule(
          id,
          {
            targetRoomId: form.get('target') as string,
            handoverDate: day,
            initialWaterReading: form.get('planWater')
              ? Number(form.get('planWater'))
              : undefined,
            initialPowerReading: form.get('planPower')
              ? Number(form.get('planPower'))
              : undefined,
            planNote: (form.get('planNote') as string) || undefined,
          },
          request,
        );
    },
    onSuccess: (_, form) => {
      if (!form) setDay(earliest);
      prepare.reset();
      setOffset(false);
      select('');
      setPage(1);
      changed();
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
  );
  const pending =
    prepare.isPending || plan.isPending || quote.isPending || confirm.isPending;
  useDrawerBusy(pending);
  /** 已确认的金额仅可随对应的试算快照提交一次。 */
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (pending) return;
    if (!targetRoomId && selected) plan.mutate(form);
    else if (!balance || (balance.unpaidAmount > 0 && !offset)) return;
    else if (!review) quote.mutate(form);
    else if (allowed && confirm.isIdle)
      confirm.mutate(form.get('method') as PaymentMethod);
  }
  return (
    <FormStack step onSubmit={submit}>
      <OperationError
        error={
          rooms.error ??
          prepare.error ??
          plan.error ??
          quote.error ??
          confirm.error
        }
      />
      {!targetRoomId ? (
        <TransferSchedule
          {...{
            selected,
            select,
            day,
            setDay,
            page,
            setPage,
            earliest,
            end,
            title,
            today,
            lease,
            rooms,
            pending,
          }}
        />
      ) : (
        <>
          <Brief
            title={route}
            detail={
              '预约日期 ' + day + (lease.planNote ? ' · ' + lease.planNote : '')
            }
          />
          <div>
            <Info label="租客">{lease.tenant.name}</Info>
            <Info label="新月租">
              {target?.targetRent ? money(target.targetRent) : '待填写'}
            </Info>
            <Info label="到期日">{end ?? '不定期'}</Info>
          </div>
          {!review && (
            <DrawerFooter>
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
            </DrawerFooter>
          )}
          {day > today ? (
            <small>交接日到达后可办理换房。</small>
          ) : !target ? (
            <small>
              {rooms.isPending
                ? '正在查询目标房间…'
                : '目标房间当前不可换入，请重新预约。'}
            </small>
          ) : (
            <>
              {!review && (
                <TransferHandover
                  pending={pending}
                  prepare={() => prepare.mutate()}
                  balance={balance}
                  offset={offset}
                  setOffset={setOffset}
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
                    reviewing={!!review}
                    pending={pending}
                  />
                  {review && (
                    <TransferConfirmation
                      review={review}
                      input={quote.data.input}
                      allowed={allowed}
                      idle={confirm.isIdle}
                      pending={confirm.isPending}
                      reset={() => {
                        confirm.reset();
                        quote.reset();
                      }}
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

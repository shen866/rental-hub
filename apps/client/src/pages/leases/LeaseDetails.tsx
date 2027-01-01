import { MeterMonths } from '../rooms/RoomMeterTask';
import { ArchivedBills } from './detail/ArchivedBills';
import { canStartCheckout } from './directoryRules';
import { type LeasePanel } from './leasePanels';
import {
  checkoutsControllerList,
  checkoutsControllerVoid,
  leaseChargesControllerDeposit,
  leasesControllerCancelCheckout,
  leasesControllerGetById,
  moveInControllerList,
  type LeaseRowDto,
} from '@rental-hub/api-client';
import type { LeaseTask } from './useLeaseTask';
import { LeaseTaskSummary } from './LeaseTaskSummary';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { useScope } from '../../auth/useScope';
import { Notice, OperationError } from '../../components/business';
import {
  Card,
  DrawerFooter,
  Button,
  FormStack,
  TextInput,
  Note,
  useConfirmation,
  LoadingState,
} from '@rental-hub/ui';
import { money } from '../../lib/money';
import { allPages } from '../../lib/allPages';
import { useRead } from '../../auth/useRead';
import Incidental from '../bills/Incidental';
import Checkout from '../checkouts/Checkout';
import { Amendment } from './Amendment';
import Deposits from './Deposits';
import { isDepositPanel } from './depositPanels';
import { LeaseContract } from './detail/LeaseContract';
import { CheckoutRecord } from './detail/CheckoutRecord';
import { LeaseHistory } from './detail/LeaseHistory';
import { MoveIn } from './detail/MoveIn';
import { TenantProfile } from './detail/TenantProfile';
import { useLeaseWrite } from './detail/useLeaseWrite';
import { LeaseCollection } from './LeaseCollection';
import LeaseHome from './LeaseHome';
import Recurring from './Recurring';
import Renewal from './Renewal';
import Transfer from './Transfer';

export type LeaseSelection = Pick<LeaseRowDto, 'id' | 'apartmentId'> & {
  eventAt?: string;
};

/** 租客、合同与交接记录始终来自同一个公寓和租约。每次写入后重新取详情。 */
export default function LeaseDetails({
  removed,
  row,
  panel: tab,
  task,
  back,
  setPanel,
  openRelated,
  today,
}: {
  removed: () => void;
  row: LeaseSelection;
  panel: LeasePanel;
  task: LeaseTask;
  back: () => void;
  setPanel: (name: LeasePanel) => void;
  openRelated: (id: string) => void;
  today: string;
}) {
  const client = useQueryClient();
  const askUser = useConfirmation();

  const { scope, can, label } = useScope();
  const { apartmentId, id } = row;
  const manage = can(apartmentId, 'lease:manage');

  const amounts = useRead(
    apartmentId,
    ['deposit', id],
    (r) => leaseChargesControllerDeposit(id, r),
    can(apartmentId, 'bill:view'),
  );

  const query = useQuery({
    queryKey: [...scope.queryKey, apartmentId, 'detail', id],
    queryFn: async () => {
      const { request } = await scope.enter(apartmentId);
      const { data: lease } = await leasesControllerGetById(id, request);
      if (!lease) throw Error('未找到合同');
      const { data: moves } = await moveInControllerList(id, request);
      const records = await allPages((page, pageSize) =>
        checkoutsControllerList({ leaseId: id, page, pageSize }, request),
      );
      return { lease, moves, records };
    },
  });
  const changed = async () => {
    await query.refetch();
    if (amounts.isEnabled) await amounts.refetch();
  };
  const write = useLeaseWrite(apartmentId, changed);
  if (query.error)
    return (
      <Notice
        error={query.error}
        busy={query.isFetching}
        retry={() => void query.refetch()}
      />
    );
  if (!query.data) return <LoadingState>正在读取合同…</LoadingState>;
  const { lease, moves, records } = query.data;
  const { tenant } = lease;
  const active = lease.canSettle;

  const canTransfer =
    active &&
    manage &&
    can(apartmentId, 'room:view') &&
    (Boolean(lease.plannedTransferRoomId) ||
      !lease.endDate ||
      (lease.endDate.slice(0, 10) >= today &&
        lease.endDate.slice(0, 10) > lease.startDate.slice(0, 10)));
  const renew =
    active &&
    manage &&
    !lease.plannedTransferRoomId &&
    lease.endDate &&
    !lease.hasExpired &&
    lease.status === 'ACTIVE';
  const apartmentName =
    scope.apartments.find((a) => a.apartmentId === apartmentId)?.name ?? '';
  const info = {
    id,
    apartmentId,
    apartmentName,
    roomNo: lease.room.roomNo,
    tenantName: tenant.name ?? '未登记姓名',
  };
  const title = label(apartmentId, apartmentName) + ' · ' + info.roomNo;
  const period =
    lease.startDate.slice(0, 10) +
    ' 至 ' +
    (lease.endDate?.slice(0, 10) ?? '不定期');
  const monthlyRent =
    amounts.data?.monthlyRent ??
    lease.rentAmount /
      { MONTHLY: 1, QUARTERLY: 3, YEARLY: 12 }[lease.rentCycle];
  const finish = () => {
    void changed();
    back();
  };
  const moveIn =
    !moves.length && manage && active && lease.startDate.slice(0, 10) <= today;
  const completed =
    !lease.transferSuccessorId && !active
      ? records.find((c) => c.settlement && !c.settlement.voidedAt)
      : undefined;
  const canVoidCheckout =
    completed?.settlement?.settlementNetAmount === 0 &&
    can(apartmentId, 'checkout:void');

  /** 取消预约需先向用户核对退房日期。 */
  function go(name: LeasePanel) {
    write.reset();

    const earlyCheckout =
      name === 'checkout' && lease.checkoutPlan?.terminateDate > today;
    if ((name === 'transfer' || earlyCheckout) && lease.checkoutPlan) {
      void askUser(
        title +
          ' · ' +
          (tenant.name ?? '未登记姓名') +
          '，' +
          (earlyCheckout ? '提前交还须先取消 ' : '换房前须取消 ') +
          lease.checkoutPlan.terminateDate +
          ' 的退房预约。' +
          (earlyCheckout
            ? '确认取消并办理退房结算？'
            : '确认取消并选择新房间？'),
        {
          title: '取消退房预约',
          danger: true,
          action: earlyCheckout ? '取消预约并继续' : '取消预约并选房',
        },
      ).then((ok) => {
        if (ok)
          write.mutate((req) => leasesControllerCancelCheckout(id, req), {
            onSuccess: () => setPanel(name),
          });
      });
    } else if (name === 'cancelPlan') {
      void askUser(
        '确认取消 ' + lease.checkoutPlan?.terminateDate + ' 的退房预约？',
        { danger: true },
      ).then((ok) => {
        if (ok) write.mutate((req) => leasesControllerCancelCheckout(id, req));
      });
    } else setPanel(name);
  }
  return (
    <>
      {['renew', 'schedule', 'transfer', 'handover', 'checkout'].includes(
        tab,
      ) && (
        <LeaseTaskSummary
          title={title}
          tenant={tenant.name ?? '未登记姓名'}
          period={period}
          heading={task.heading}
        />
      )}
      {tab === 'home' && (
        <LeaseHome
          removed={removed}
          lease={lease}
          apartmentId={apartmentId}
          title={title}
          today={today}
          summary={amounts.data}
          moveIn={moveIn}
          openRelated={openRelated}
          settlementNet={completed?.settlement?.settlementNetAmount}
          canVoidCheckout={canVoidCheckout}
          renew={!!renew}
          transfer={canTransfer}
          go={go}
        />
      )}
      {amounts.error && (
        <Notice
          error={amounts.error}
          busy={amounts.isFetching}
          retry={() => void amounts.refetch()}
        />
      )}
      {tab === 'archivedBills' &&
        lease.managementHandoverId &&
        can(apartmentId, 'bill:view') && (
          <ArchivedBills apartmentId={apartmentId} leaseId={id} />
        )}
      {tab === 'collect' && !lease.managementHandoverId && (
        <LeaseCollection {...info} done={finish} />
      )}
      {tab === 'meterMonths' &&
        lease.terminatedAt &&
        !lease.managementHandoverId &&
        !lease.isVoided &&
        can(apartmentId, 'bill:view') &&
        can(apartmentId, 'meter:record') && (
          <>
            <p>
              {title} · 原租约 {lease.startDate.slice(0, 10)} 起
            </p>
            <MeterMonths
              apartmentId={apartmentId}
              roomId={lease.roomId}
              roomNo={lease.room.roomNo}
              apartmentName={label(apartmentId)}
              leaseId={lease.id}
              occupied
              complete={finish}
            />
          </>
        )}
      {tab === 'incidental' && (
        <Incidental
          apartmentId={apartmentId}
          lease={lease}
          day={today}
          done={finish}
        />
      )}
      {tab === 'amend' && (
        <Amendment
          lease={lease}
          monthlyRent={monthlyRent}
          title={title}
          apartmentId={apartmentId}
          today={today}
          done={() => {
            void changed();
            setPanel('contract');
          }}
        />
      )}
      {isDepositPanel(tab) && can(apartmentId, 'deposit:view') && (
        <Deposits
          key={tab}
          panel={tab}
          open={setPanel}
          lease={lease}
          apartmentId={apartmentId}
          summary={amounts.data}
          changed={changed}
        />
      )}
      {tab === 'settlement' && completed && (
        <Card stack>
          <h3>
            {title} · {tenant.name ?? '未登记姓名'}
          </h3>
          <CheckoutRecord record={completed} />
        </Card>
      )}
      {tab === 'checkout' && !canStartCheckout(lease, today, manage) && (
        <Notice message="租约状态或权限已变化，当前无法办理退房。请返回租约详情核对。" />
      )}
      {((tab === 'schedule' && active && manage) ||
        (tab === 'checkout' && canStartCheckout(lease, today, manage))) && (
        <Checkout
          mode={tab}
          task={task}
          done={async () => {
            await client.invalidateQueries({ queryKey: scope.queryKey });
            setPanel('home');
          }}
          cancelPlan={() => go('checkout')}
          changed={changed}
          lease={{
            ...info,
            startDate: lease.startDate.slice(0, 10),
            endDate: lease.endDate?.slice(0, 10) ?? null,
            checkoutDate: lease.checkoutPlan?.terminateDate ?? null,
          }}
          today={today}
        />
      )}
      <OperationError error={write.error} />
      {tab === 'recurring' && (
        <Recurring lease={lease} apartmentId={apartmentId} today={today} />
      )}
      {tab === 'contract' && (
        <LeaseContract
          openRelated={openRelated}
          lease={lease}
          title={title}
          period={period}
          monthlyRent={monthlyRent}
          go={go}
          manage={manage}
          active={active}
          info={info}
          apartmentId={apartmentId}
          changed={changed}
          loading={query.isFetching}
        />
      )}
      {tab === 'tenant' && (
        <TenantProfile
          removed={removed}
          lease={lease}
          manage={manage}
          apartmentId={apartmentId}
          changed={changed}
          loading={query.isFetching}
        />
      )}
      {tab === 'history' && (
        <LeaseHistory
          lease={lease}
          title={title}
          period={period}
          moves={moves}
          eventAt={row.eventAt}
          openContract={() => go('contract')}
          records={records}
          apartmentId={apartmentId}
        />
      )}
      {tab === 'voidSettlement' && canVoidCheckout && (
        <FormStack
          onSubmit={(e) => {
            e.preventDefault();
            if (write.isPending || query.isFetching) return;
            const value = new FormData(e.currentTarget).get('reason');
            const reason = typeof value === 'string' ? value.trim() : '';
            if (!reason) return;
            void askUser('确认作废这笔结算并恢复原业务状态？', {
              danger: true,
            }).then((ok) => {
              if (ok)
                write.mutate(
                  (req) =>
                    checkoutsControllerVoid(completed.id, { reason }, req),
                  { onSuccess: () => setPanel('home') },
                );
            });
          }}
        >
          <Note>
            {title} · {tenant.name ?? '未登记姓名'} ·{' '}
            {completed.terminateDate?.slice(0, 10)} 退房 · 结算净额{' '}
            {money(completed.settlement.settlementNetAmount)}
          </Note>
          <TextInput required name="reason" label="作废原因" pattern=".*\S.*" />
          <DrawerFooter>
            <Button
              tone="danger"
              type="submit"
              disabled={write.isPending || query.isFetching}
            >
              作废结算
            </Button>
          </DrawerFooter>
        </FormStack>
      )}
      {tab === 'moveIn' && (
        <MoveIn
          lease={lease}
          title={title}
          canMoveIn={moveIn}
          setPanel={setPanel}
          apartmentId={apartmentId}
          changed={changed}
          loading={query.isFetching}
        />
      )}
      {tab === 'renew' && renew && (
        <Renewal
          edit={task.edit}
          lease={lease}
          apartmentId={apartmentId}
          done={() => setPanel('contract')}
        />
      )}
      {(tab === 'transfer' || tab === 'handover') && canTransfer && (
        <Transfer
          collect={() => go('collect')}
          task={task}
          lease={lease}
          apartmentId={apartmentId}
          today={today}
          changed={async (planned) => {
            await client.invalidateQueries({ queryKey: scope.queryKey });
            setPanel(planned ? 'handover' : 'home');
          }}
        />
      )}
    </>
  );
}

import { datedTermOn } from '../../../common/utils/dated-rates';
import { rentChangesForVersion } from '../../leases/entities/lease.entity';
import { MetersService } from '../../apartments';
import {
  findManagedLease,
  createTransferContract,
  RenewLeaseDto,
  LeasesService,
} from '../../leases';
import { BadRequestException, Injectable } from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { EntityManager } from 'typeorm';
import { depositAvailable, subMoney } from '../../../common/utils/money.util';
import {
  Lease,
  LeaseStatus,
  RentCycle,
  monthlyLeaseAmount,
  leaseRentOn,
  leaseDepositOn,
} from '../../leases/entities/lease.entity';
import type { TransferLeaseDto } from './transfer-lease.dto';
import {
  Deposit,
  DepositType,
} from '../../deposit-accounts/entities/deposit.entity';
import { DepositTransactionType } from '../../deposit-accounts/entities/deposit-transaction.entity';
import { DepositService } from '../../deposit-accounts';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { BillingEngineService } from '../../bills';
import { RoomLifecycleService } from '../../rental-properties';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
} from '../../master-leases/entities/master-lease.entity';

dayjs.extend(utc);

@Injectable()
export class SignTransferLeaseService {
  constructor(
    private readonly depositService: DepositService,
    private readonly outbox: OutboxPublisher,
    private readonly leasesService: LeasesService,
    private readonly meters: MetersService,
    private readonly billingEngine: BillingEngineService,
    private readonly roomLifecycle: RoomLifecycleService,
  ) {}

  /** 在换房事务内签订新合同，并结转已经结清的原合同押金。 */
  async signTransferLease(
    leaseId: string,
    dto: Omit<RenewLeaseDto, 'endDate'> & { endDate: string | null } & Pick<
        TransferLeaseDto,
        'targetRoomId' | 'initialWaterReading' | 'initialPowerReading'
      > & { startDate: string },
    operatorId: string,
    manager: EntityManager,
  ) {
    const oldLease = await findManagedLease(leaseId, manager);
    if (
      oldLease.status === LeaseStatus.ACTIVE ||
      !oldLease.terminatedAt ||
      !!oldLease.managementHandoverId
    )
      throw new BadRequestException('换租前必须先完成原单元现场结算');
    const startDate = dayjs.utc(dto.startDate).startOf('day').toDate();
    const endDate =
      dto.endDate === null
        ? null
        : dayjs.utc(dto.endDate).startOf('day').toDate();
    if (endDate && !dayjs(endDate).isAfter(startDate, 'day'))
      throw new BadRequestException('结束日必须晚于起租日期');
    const roomId = dto.targetRoomId;
    const rentAmount =
      dto.rentAmount ??
      monthlyLeaseAmount(
        oldLease,
        startDate,
        leaseRentOn(oldLease, dayjs.utc(startDate).format('YYYY-MM-DD')),
      );
    const changes = rentChangesForVersion(oldLease);
    const terms = this.leasesService.resolveLeaseTerms({
      rentAmount,
      waterUnitPrice:
        dto.waterUnitPrice ??
        datedTermOn(
          startDate,
          'waterUnitPrice',
          oldLease.waterUnitPrice,
          changes,
        ),
      powerUnitPrice:
        dto.powerUnitPrice ??
        datedTermOn(
          startDate,
          'powerUnitPrice',
          oldLease.powerUnitPrice,
          changes,
        ),
    });
    const { masterLease } = await this.leasesService.assertSignable({
      roomId,
      startDate: startDate.toISOString(),
      endDate: endDate?.toISOString() ?? null,
      rentCycle: RentCycle.MONTHLY,
      ...terms,
    });
    const currentMasterLease = await manager
      .getRepository(MasterLease)
      .findOne({
        where: { id: masterLease.id },
        lock: { mode: 'pessimistic_write' },
      });
    if (
      !currentMasterLease ||
      !EFFECTIVE_MASTER_LEASE_STATUSES.includes(currentMasterLease.status) ||
      currentMasterLease.isTerminating
    )
      throw new BadRequestException('上游拿房合同状态已变化，请刷新后重试');
    const repo = manager.getRepository(Lease);
    const current = await repo.findOne({
      where: { id: oldLease.id },
      lock: { mode: 'pessimistic_write' },
    });
    if (
      !current ||
      current.status === LeaseStatus.ACTIVE ||
      !current.terminatedAt ||
      !!current.managementHandoverId
    )
      throw new BadRequestException('原合同状态已变化，请刷新后重试');
    const deposits = await this.depositService.findByLeaseId(
      current.id,
      manager,
    );
    const roomDeposit = deposits.find(
      (deposit) => deposit.type === DepositType.ROOM,
    );
    const depositAmount =
      dto.roomDepositAmount ?? leaseDepositOn(current, startDate);
    const overlaps = await manager.query<unknown[]>(
      'SELECT 1 FROM leases l WHERE l."roomId"=$1 AND l."deletedAt" IS NULL AND l."legacyStage" IS DISTINCT FROM \'VOID\' AND l."startDate"<=COALESCE($3::date,\'infinity\'::date) AND COALESCE((SELECT MAX(c."terminateDate") FROM checkouts c WHERE c."leaseId"=l.id AND c.status=\'SETTLED\'), l."endDate",\'infinity\'::date)>=$2::date LIMIT 1',
      [roomId, dto.startDate, dto.endDate],
    );
    if (overlaps.length)
      throw new BadRequestException('换房期间与目标房间的历史合同重叠');
    const successor = await createTransferContract(
      manager,
      current,
      dto,
      roomId,
      masterLease.id,
      startDate,
      endDate,
      depositAmount,
      terms,
    );
    await this.roomLifecycle.occupyRoomForLease(
      manager,
      roomId,
      startDate,
      endDate ?? undefined,
    );
    const carried = await this.carryOverDeposits(
      roomDeposit,
      successor,
      operatorId,
      manager,
    );
    await this.meters.saveInitialReadings(
      successor,
      dto.initialWaterReading,
      dto.initialPowerReading,
      manager,
    );
    await this.billingEngine.billUpTo(successor.id, { manager });
    await this.outbox.record(
      {
        eventType: DomainEventType.LeaseSigned,
        aggregateType: AggregateType.Lease,
        aggregateId: successor.id,
        payload: { leaseId: successor.id },
      },
      manager,
    );
    return { leaseId: successor.id, carried };
  }

  /** 旧押金按可用余额转出，新合同台账分别记录约定应收额和实际结转额。 */
  private async carryOverDeposits(
    oldDeposit: Deposit | undefined,
    newLease: Lease,
    operatorId: string,
    manager: EntityManager,
  ) {
    if (!newLease.depositAmount) return [];
    const available = oldDeposit ? depositAvailable(oldDeposit) : 0;
    if (oldDeposit && available > 0)
      await this.depositService.recordTransaction(
        {
          depositId: oldDeposit.id,
          type: DepositTransactionType.DEDUCT,
          amount: available,
          operatorId,
          note: `押金结转至新合同 ${newLease.id}`,
        },
        manager,
      );
    const target = await this.depositService.create(
      {
        leaseId: newLease.id,
        type: DepositType.ROOM,
        amount: newLease.depositAmount,
      },
      manager,
    );
    if (oldDeposit && available > 0)
      await this.depositService.recordTransaction(
        {
          depositId: target.id,
          type: DepositTransactionType.CHARGE,
          amount: available,
          operatorId,
          note: `自旧合同 ${oldDeposit.leaseId} 结转`,
        },
        manager,
      );
    const difference = subMoney(newLease.depositAmount, available);
    if (difference > 0)
      await this.depositService.recordTransaction(
        {
          depositId: target.id,
          type: DepositTransactionType.CHARGE,
          amount: difference,
          operatorId,
          note: '换房结算已补足押金差额',
        },
        manager,
      );
    return available > 0 ? [{ type: DepositType.ROOM, amount: available }] : [];
  }
}

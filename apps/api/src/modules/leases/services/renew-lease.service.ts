import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, EntityManager } from 'typeorm';
import { depositAvailable, subMoney } from '../../../common/utils/money.util';
import { LeaseFee } from '../entities/lease-fee.entity';
import {
  Lease,
  LeaseStatus,
  TRANSFER_OUT_STATUSES,
} from '../entities/lease.entity';
import { isImportedLeaseManaged } from '../entities/import-handover';
import type { TransferLeaseDto } from '../dto/transfer-lease.dto';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { Deposit, DepositType } from '../entities/deposit.entity';
import { DepositTransactionType } from '../entities/deposit-transaction.entity';
import { DepositService } from './deposit.service';
import { LeasesService, replaceLeaseFees } from './leases.service';
import { allocateLeaseRef } from './lease-ref';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';
import { BillingEngineService } from '../../bills';
import { RoomLifecycleService } from '../../apartments';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
} from '../../master-leases/entities/master-lease.entity';

dayjs.extend(utc);

@Injectable()
export class RenewLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
    private readonly outbox: OutboxPublisher,
    private readonly leasesService: LeasesService,
    private readonly billingEngine: BillingEngineService,
    private readonly roomLifecycle: RoomLifecycleService,
  ) {}

  /** 延长同一份合同并保留条款变更记录。 */
  async execute(leaseId: string, dto: RenewLeaseDto, operatorId: string) {
    const lease = await this.findManagedLease(leaseId, this.dataSource.manager);
    if (
      ![LeaseStatus.ACTIVE, LeaseStatus.EXPIRED, LeaseStatus.RENEWING].includes(
        lease.status,
      )
    )
      throw new BadRequestException('仅未解约的合同可以续约');
    const previousEnd = lease.endDate ?? new Date();
    if (!dayjs.utc(dto.endDate).isAfter(dayjs.utc(previousEnd), 'day'))
      throw new BadRequestException('续约结束日必须晚于原结束日');
    if (
      dto.roomDepositAmount !== undefined &&
      dto.roomDepositAmount !== lease.depositAmount
    )
      throw new BadRequestException(
        '原合同续约保留原押金，请通过押金业务办理差额',
      );
    await this.leasesService.applyRenewal(
      lease.id,
      {
        endDate: dto.endDate,
        rentCycle: dto.rentCycle,
        paymentDay: dto.paymentDay,
        rentAmount: dto.rentAmount,
        fees: dto.fees,
        waterUnitPrice: dto.waterUnitPrice,
        powerUnitPrice: dto.powerUnitPrice,
        autoRenew: dto.autoRenew,
      },
      operatorId,
    );
    return { leaseId: lease.id, carried: [] };
  }

  /** 在换房事务内签订新合同，并结转已经结清的原合同押金。 */
  async signTransferLease(
    leaseId: string,
    dto: RenewLeaseDto &
      Pick<
        TransferLeaseDto,
        'targetRoomId' | 'initialWaterReading' | 'initialPowerReading'
      > & { startDate: string },
    operatorId: string,
    manager: EntityManager,
  ) {
    const oldLease = await this.findManagedLease(leaseId, manager);
    if (
      ![
        LeaseStatus.TERMINATED_EARLY,
        LeaseStatus.TERMINATED,
        ...TRANSFER_OUT_STATUSES,
      ].includes(oldLease.status)
    )
      throw new BadRequestException('换租前必须先完成原单元现场结算');
    const startDate = dayjs.utc(dto.startDate).startOf('day').toDate();
    const endDate = dayjs.utc(dto.endDate).startOf('day').toDate();
    if (!dayjs(endDate).isAfter(startDate, 'day'))
      throw new BadRequestException('结束日必须晚于起租日期');
    const roomId = dto.targetRoomId;
    const signable = await this.leasesService.assertSignable({
      roomId,
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      rentCycle: dto.rentCycle ?? oldLease.rentCycle,
      rentAmount: dto.rentAmount ?? oldLease.rentAmount,
      waterUnitPrice: dto.waterUnitPrice ?? oldLease.waterUnitPrice,
      powerUnitPrice: dto.powerUnitPrice ?? oldLease.powerUnitPrice,
    });
    const masterLease = signable.masterLease;
    const terms = this.leasesService.resolveLeaseTerms({
      rentAmount: dto.rentAmount ?? oldLease.rentAmount,
      waterUnitPrice: dto.waterUnitPrice ?? oldLease.waterUnitPrice,
      powerUnitPrice: dto.powerUnitPrice ?? oldLease.powerUnitPrice,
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
      ![
        LeaseStatus.TERMINATED_EARLY,
        LeaseStatus.TERMINATED,
        ...TRANSFER_OUT_STATUSES,
      ].includes(current.status)
    )
      throw new BadRequestException('原合同状态已变化，请刷新后重试');
    const deposits = await this.depositService.findByLeaseId(
      current.id,
      manager,
    );
    const roomDeposit = deposits.find(
      (deposit) => deposit.type === DepositType.ROOM,
    );
    const depositAmount = dto.roomDepositAmount ?? current.depositAmount;
    const successor = await repo.save(
      repo.create({
        ref: await allocateLeaseRef(manager),
        roomId,
        tenantId: oldLease.tenantId,
        transferFromLeaseId: oldLease.id,
        masterLeaseId: masterLease.id,
        startDate,
        endDate,
        signedEndDate: endDate,
        rentCycle: dto.rentCycle ?? oldLease.rentCycle,
        paymentDay: dto.paymentDay ?? oldLease.paymentDay,
        rentAmount: terms.rentAmount,
        waterUnitPrice: terms.waterUnitPrice,
        powerUnitPrice: terms.powerUnitPrice,
        depositAmount,
        status: TRANSFER_OUT_STATUSES.includes(current.status)
          ? LeaseStatus.PENDING_START
          : LeaseStatus.ACTIVE,
        reservedUntil: null,
        autoRenew: dto.autoRenew ?? current.autoRenew,
      }),
    );
    const inherited = await manager
      .getRepository(LeaseFee)
      .findBy({ leaseId: oldLease.id });
    await replaceLeaseFees(
      manager,
      successor.id,
      dto.fees ?? inherited,
      inherited,
    );
    await this.roomLifecycle.occupyRoomForLease(
      manager,
      roomId,
      startDate,
      endDate,
    );
    const carried = await this.carryOverDeposits(
      roomDeposit,
      successor,
      operatorId,
      manager,
    );
    await this.billingEngine.saveInitialReadings(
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

  private async findManagedLease(leaseId: string, manager: EntityManager) {
    const lease = await manager.getRepository(Lease).findOneBy({ id: leaseId });
    if (!lease) throw new NotFoundException('租约不存在');
    if (!isImportedLeaseManaged(lease.importHandover))
      throw new BadRequestException('该租约尚未完成数据迁移');
    return lease;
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

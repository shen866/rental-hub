import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource, EntityManager } from 'typeorm';
import { depositAvailable } from '../../../common/utils/money.util';
import { LeaseFee } from '../entities/lease-fee.entity';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import { isImportedLeaseManaged } from '../entities/import-handover';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { DepositType } from '../entities/deposit.entity';
import { DepositTransactionType } from '../entities/deposit-transaction.entity';
import { DepositService } from './deposit.service';
import { LeasesService } from './leases.service';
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

  /** 续租创建衔接的待首款合同，结转旧押金并生成新合同首期账单。 */
  async execute(
    leaseId: string,
    dto: RenewLeaseDto,
    operatorId: string,
    transactionManager?: EntityManager,
  ) {
    const oldLease = await (transactionManager ?? this.dataSource.manager)
      .getRepository(Lease)
      .findOne({
        where: { id: leaseId },
        relations: { room: { apartment: true } },
      });
    if (!oldLease) throw new NotFoundException('租约不存在');
    if (!isImportedLeaseManaged(oldLease.importHandover))
      throw new BadRequestException('该租约尚未完成数据迁移');
    const isTransfer = Boolean(dto.targetRoomId);
    if (!isTransfer && dto.startDate)
      throw new BadRequestException('普通续租开始日由原合同结束日自动衔接');
    if (
      !isTransfer &&
      ![LeaseStatus.ACTIVE, LeaseStatus.EXPIRED].includes(oldLease.status)
    )
      throw new BadRequestException('仅生效租约可以续租');
    if (
      isTransfer &&
      ![LeaseStatus.TERMINATED_EARLY, LeaseStatus.TERMINATED].includes(
        oldLease.status,
      )
    )
      throw new BadRequestException('换租前必须先完成原单元现场结算');
    if (oldLease.endDate === null && !(isTransfer && dto.startDate))
      throw new BadRequestException('不定期租约请先补定结束日再续租');

    const startDate = dayjs
      .utc(dto.startDate ?? oldLease.endDate)
      .add(dto.startDate ? 0 : 1, 'day')
      .startOf('day')
      .toDate();
    const endDate = dayjs.utc(dto.endDate).startOf('day').toDate();
    if (!dayjs(endDate).isAfter(startDate, 'day'))
      throw new BadRequestException('续租结束日必须晚于衔接开始日');
    const roomId = dto.targetRoomId ?? oldLease.roomId;
    let masterLease: MasterLease;
    let terms: ReturnType<LeasesService['resolveLeaseTerms']>;
    if (isTransfer) {
      const signable = await this.leasesService.assertSignable({
        roomId,
        tenantId: oldLease.tenantId,
        startDate: startDate.toISOString(),
        endDate: endDate.toISOString(),
        rentCycle: dto.rentCycle ?? oldLease.rentCycle,
        rentAmount: dto.rentAmount ?? oldLease.rentAmount,
        managementFee: dto.managementFee ?? oldLease.managementFee,
        waterUnitPrice: dto.waterUnitPrice,
        powerUnitPrice: dto.powerUnitPrice,
      });
      masterLease = signable.masterLease;
      terms = this.leasesService.resolveLeaseTerms(signable.room, masterLease, {
        rentAmount: dto.rentAmount ?? oldLease.rentAmount,
        managementFee: dto.managementFee ?? oldLease.managementFee,
        waterUnitPrice: dto.waterUnitPrice,
        powerUnitPrice: dto.powerUnitPrice,
      });
    } else {
      masterLease = await this.leasesService.assertWithinMasterLease(
        oldLease.room,
        startDate,
        endDate,
      );
      terms = this.leasesService.resolveLeaseTerms(oldLease.room, masterLease, {
        rentAmount: dto.rentAmount ?? oldLease.rentAmount,
        managementFee: dto.managementFee ?? oldLease.managementFee,
        waterUnitPrice: dto.waterUnitPrice ?? oldLease.waterUnitPrice,
        powerUnitPrice: dto.powerUnitPrice ?? oldLease.powerUnitPrice,
      });
    }

    const execute = async (manager: EntityManager) => {
      const leaseRepo = manager.getRepository(Lease);
      const currentMasterLease = await manager
        .getRepository(MasterLease)
        .findOne({
          where: { id: masterLease.id },
          lock: { mode: 'pessimistic_write' },
        });
      if (
        !currentMasterLease ||
        !EFFECTIVE_MASTER_LEASE_STATUSES.includes(currentMasterLease.status)
      ) {
        throw new BadRequestException('上游拿房合同状态已变化，请刷新后重试');
      }
      const currentOldLease = await leaseRepo.findOne({
        where: { id: leaseId },
        lock: { mode: 'pessimistic_write' },
      });
      if (!currentOldLease) throw new NotFoundException('租约不存在');
      const allowedStatuses = isTransfer
        ? [LeaseStatus.TERMINATED_EARLY, LeaseStatus.TERMINATED]
        : [LeaseStatus.ACTIVE, LeaseStatus.EXPIRED];
      if (!allowedStatuses.includes(currentOldLease.status)) {
        throw new BadRequestException('租约状态已变化，请刷新后重试');
      }
      const renewed = await leaseRepo.update(
        { id: leaseId, status: currentOldLease.status },
        { status: LeaseStatus.RENEWED },
      );
      if (!renewed.affected) {
        throw new BadRequestException('租约状态已变化，请刷新后重试');
      }
      const reservedUntil = isTransfer
        ? new Date(Date.now() + 48 * 60 * 60 * 1000)
        : null;
      const newLease = await leaseRepo.save(
        leaseRepo.create({
          ref: await allocateLeaseRef(manager),
          roomId,
          masterLeaseId: masterLease.id,
          tenantId: oldLease.tenantId,
          startDate,
          endDate,
          rentCycle: dto.rentCycle ?? oldLease.rentCycle,
          paymentDay: dto.paymentDay ?? oldLease.paymentDay,
          rentAmount: terms.rentAmount,
          managementFee: terms.managementFee,
          waterUnitPrice: terms.waterUnitPrice,
          powerUnitPrice: terms.powerUnitPrice,
          depositAmount: dto.roomDepositAmount ?? oldLease.depositAmount,
          keyDepositAmount: dto.keyDepositAmount ?? oldLease.keyDepositAmount,
          status: LeaseStatus.PENDING_PAYMENT,
          reservedUntil,
          autoRenew: dto.autoRenew ?? oldLease.autoRenew,
        }),
      );
      const carriedFees = await manager
        .getRepository(LeaseFee)
        .find({ where: { leaseId } });
      if (carriedFees.length)
        await manager.getRepository(LeaseFee).save(
          carriedFees.map((fee) => ({
            leaseId: newLease.id,
            feeTypeId: fee.feeTypeId,
            type: fee.type,
            name: fee.name,
            amount: fee.amount,
          })),
        );
      if (isTransfer)
        await this.roomLifecycle.reserveRoom(manager, roomId, reservedUntil!);
      const carried = await this.carryOverDeposits(
        leaseId,
        newLease,
        dto,
        operatorId,
        manager,
      );
      await this.billingEngine.billUpTo(newLease.id, { manager });
      await this.outbox.record(
        {
          eventType: DomainEventType.LeaseSigned,
          aggregateType: AggregateType.Lease,
          aggregateId: newLease.id,
          payload: { leaseId: newLease.id },
        },
        manager,
      );
      return { leaseId: newLease.id, carried };
    };
    return transactionManager
      ? execute(transactionManager)
      : this.dataSource.transaction(execute);
  }

  /** 旧押金按可用余额转出，再逐笔转入新合同。 */
  private async carryOverDeposits(
    oldLeaseId: string,
    newLease: Lease,
    dto: RenewLeaseDto,
    operatorId: string,
    manager: EntityManager,
  ) {
    const oldDeposits = await this.depositService.findByLeaseId(
      oldLeaseId,
      manager,
    );
    const carried: Array<{ type: DepositType; amount: number }> = [];
    for (const oldDeposit of oldDeposits) {
      const available = depositAvailable(oldDeposit);
      if (available <= 0) continue;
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
      carried.push({ type: oldDeposit.type, amount: available });
    }
    for (const item of carried)
      await this.createCarriedDeposit(
        oldLeaseId,
        newLease,
        item,
        dto,
        operatorId,
        manager,
      );
    return carried;
  }

  private async createCarriedDeposit(
    oldLeaseId: string,
    newLease: Lease,
    item: { type: DepositType; amount: number },
    dto: RenewLeaseDto,
    operatorId: string,
    manager: EntityManager,
  ): Promise<void> {
    const requested =
      item.type === DepositType.ROOM
        ? dto.roomDepositAmount
        : dto.keyDepositAmount;
    const target = Math.max(item.amount, requested ?? item.amount);
    const newDeposit = await this.depositService.create(
      { leaseId: newLease.id, type: item.type, amount: target },
      manager,
    );
    await this.depositService.recordTransaction(
      {
        depositId: newDeposit.id,
        type: DepositTransactionType.CHARGE,
        amount: item.amount,
        operatorId,
        note: `自旧合同 ${oldLeaseId} 结转`,
      },
      manager,
    );
  }
}

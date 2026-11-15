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

  /** 原房续约沿用合同、押金和历史账单；换房仍需先结清原房再创建新合同。 */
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
    if (!dto.targetRoomId) return this.renewOriginal(oldLease, dto, operatorId);
    return this.transfer(oldLease, dto, operatorId, transactionManager);
  }

  /** 延长同一份合同并保留变更记录，不结转押金、不重复生成首期账单。 */
  private async renewOriginal(
    lease: Lease,
    dto: RenewLeaseDto,
    operatorId: string,
  ) {
    if (
      ![LeaseStatus.ACTIVE, LeaseStatus.EXPIRED, LeaseStatus.RENEWING].includes(
        lease.status,
      )
    )
      throw new BadRequestException('仅未解约的合同可以续约');
    if (dto.startDate)
      throw new BadRequestException('原合同续约不改变起租日期');
    const previousEnd = lease.endDate ?? new Date();
    if (!dayjs.utc(dto.endDate).isAfter(dayjs.utc(previousEnd), 'day'))
      throw new BadRequestException('续约结束日必须晚于原结束日');
    if (
      (dto.roomDepositAmount !== undefined &&
        dto.roomDepositAmount !== lease.depositAmount) ||
      (dto.keyDepositAmount !== undefined &&
        dto.keyDepositAmount !== lease.keyDepositAmount)
    )
      throw new BadRequestException(
        '原合同续约保留原押金，请通过押金业务办理差额',
      );
    await this.leasesService.update(
      lease.id,
      {
        endDate: dto.endDate,
        rentCycle: dto.rentCycle,
        paymentDay: dto.paymentDay,
        rentAmount: dto.rentAmount,
        managementFee: dto.managementFee,
        waterUnitPrice: dto.waterUnitPrice,
        powerUnitPrice: dto.powerUnitPrice,
        autoRenew: dto.autoRenew ?? true,
      },
      operatorId,
      { renewal: true },
    );
    return { leaseId: lease.id, carried: [] };
  }

  /** 换房合同也在签约时生效；租期及装修可用性与普通新签一致。 */
  private async transfer(
    oldLease: Lease,
    dto: RenewLeaseDto,
    operatorId: string,
    transactionManager?: EntityManager,
  ) {
    if (
      ![LeaseStatus.TERMINATED_EARLY, LeaseStatus.TERMINATED].includes(
        oldLease.status,
      )
    )
      throw new BadRequestException('换租前必须先完成原单元现场结算');
    if (oldLease.endDate === null && !dto.startDate)
      throw new BadRequestException('换租必须填写新租期开始日');
    const startDate = dayjs
      .utc(dto.startDate ?? oldLease.endDate)
      .add(dto.startDate ? 0 : 1, 'day')
      .startOf('day')
      .toDate();
    const endDate = dayjs.utc(dto.endDate).startOf('day').toDate();
    if (!dayjs(endDate).isAfter(startDate, 'day'))
      throw new BadRequestException('结束日必须晚于起租日期');
    const roomId = dto.targetRoomId!;
    const signable = await this.leasesService.assertSignable({
      roomId,
      tenantId: oldLease.tenantId,
      startDate: startDate.toISOString(),
      endDate: endDate.toISOString(),
      rentCycle: dto.rentCycle ?? oldLease.rentCycle,
      rentAmount: dto.rentAmount ?? oldLease.rentAmount,
      managementFee: dto.managementFee ?? oldLease.managementFee,
      waterUnitPrice: dto.waterUnitPrice ?? oldLease.waterUnitPrice,
      powerUnitPrice: dto.powerUnitPrice ?? oldLease.powerUnitPrice,
    });
    const masterLease = signable.masterLease;
    const terms = this.leasesService.resolveLeaseTerms({
      rentAmount: dto.rentAmount ?? oldLease.rentAmount,
      managementFee: dto.managementFee ?? oldLease.managementFee,
      waterUnitPrice: dto.waterUnitPrice ?? oldLease.waterUnitPrice,
      powerUnitPrice: dto.powerUnitPrice ?? oldLease.powerUnitPrice,
    });
    const execute = async (manager: EntityManager) => {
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
        ![LeaseStatus.TERMINATED_EARLY, LeaseStatus.TERMINATED].includes(
          current.status,
        )
      )
        throw new BadRequestException('原合同状态已变化，请刷新后重试');
      const successor = await repo.save(
        repo.create({
          ref: await allocateLeaseRef(manager),
          roomId,
          tenantId: oldLease.tenantId,
          masterLeaseId: masterLease.id,
          startDate,
          endDate,
          signedEndDate: endDate,
          rentCycle: dto.rentCycle ?? oldLease.rentCycle,
          paymentDay: dto.paymentDay ?? oldLease.paymentDay,
          rentAmount: terms.rentAmount,
          managementFee: terms.managementFee,
          waterUnitPrice: terms.waterUnitPrice,
          powerUnitPrice: terms.powerUnitPrice,
          depositAmount: dto.roomDepositAmount ?? oldLease.depositAmount,
          keyDepositAmount: dto.keyDepositAmount ?? oldLease.keyDepositAmount,
          status: LeaseStatus.ACTIVE,
          reservedUntil: null,
          autoRenew: dto.autoRenew ?? true,
        }),
      );
      const fees = await manager
        .getRepository(LeaseFee)
        .find({ where: { leaseId: oldLease.id } });
      if (fees.length)
        await manager.getRepository(LeaseFee).save(
          fees.map((fee) => ({
            leaseId: successor.id,
            feeTypeId: fee.feeTypeId,
            type: fee.type,
            name: fee.name,
            amount: fee.amount,
          })),
        );
      await this.roomLifecycle.reserveRoom(
        manager,
        roomId,
        null,
        startDate,
        endDate,
      );
      const carried = await this.carryOverDeposits(
        oldLease.id,
        successor,
        dto,
        operatorId,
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

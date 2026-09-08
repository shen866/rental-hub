import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource } from 'typeorm';
import { depositAvailable, subMoney } from '../../../common/utils/money.util';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../../bills/entities/bill-item.entity';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import { isImportedLeaseManaged } from '../entities/import-handover';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { Deposit, DepositType } from '../entities/deposit.entity';
import { DepositTransactionType } from '../entities/deposit-transaction.entity';
import { DepositService } from './deposit.service';
import { AggregateType, DomainEventType } from '../../events/domain-event';
import { OutboxPublisher } from '../../events/outbox-publisher.service';

dayjs.extend(utc);

@Injectable()
export class RenewLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
    private readonly outbox: OutboxPublisher,
  ) {}

  async execute(leaseId: string, dto: RenewLeaseDto, operatorId: string) {
    const oldLease = await this.dataSource.getRepository(Lease).findOne({
      where: { id: leaseId },
    });
    if (!oldLease) throw new NotFoundException('租约不存在');
    if (!isImportedLeaseManaged(oldLease.importHandover))
      throw new BadRequestException('该租约仍在导入模块中，请先完成接管检查');
    if (
      oldLease.status !== LeaseStatus.ACTIVE &&
      oldLease.status !== LeaseStatus.EXPIRED
    ) {
      throw new BadRequestException('仅生效租约可以续租');
    }
    // 自动续租中的不定期租约（F-21）没有结束日作为衔接点，需先补定结束日再续租
    if (oldLease.endDate === null) {
      throw new BadRequestException(
        '不定期租约（自动续租中）无结束日，请先在「变更」中补定结束日后再续租',
      );
    }

    const startDate = dayjs
      .utc(oldLease.endDate)
      .add(1, 'day')
      .startOf('day')
      .toDate();
    const endDate = dayjs.utc(dto.endDate).startOf('day').toDate();
    if (!dayjs(endDate).isAfter(startDate, 'day')) {
      throw new BadRequestException('续租结束日必须晚于衔接开始日');
    }

    return this.dataSource.transaction(async (manager) => {
      const leaseRepo = manager.getRepository(Lease);

      await leaseRepo.update(leaseId, { status: LeaseStatus.RENEWED });

      const newLease = await leaseRepo.save(
        leaseRepo.create({
          roomId: oldLease.roomId,
          tenantId: oldLease.tenantId,
          startDate,
          endDate,
          rentCycle: dto.rentCycle ?? oldLease.rentCycle,
          rentAmount: dto.rentAmount ?? oldLease.rentAmount,
          waterUnitPrice: dto.waterUnitPrice ?? oldLease.waterUnitPrice,
          powerUnitPrice: dto.powerUnitPrice ?? oldLease.powerUnitPrice,
          depositAmount: dto.roomDepositAmount ?? oldLease.depositAmount,
          keyDepositAmount: dto.keyDepositAmount ?? oldLease.keyDepositAmount,
          status: LeaseStatus.ACTIVE,
          // 到期自动续租设置缺省沿用旧租约（F-21）
          autoRenew: dto.autoRenew ?? oldLease.autoRenew,
        }),
      );
      await this.outbox.record(
        {
          eventType: DomainEventType.LeaseActivated,
          aggregateType: AggregateType.Lease,
          aggregateId: newLease.id,
          payload: { leaseId: newLease.id },
        },
        manager,
      );

      const oldDeposits = await this.depositService.findByLeaseId(
        leaseId,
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

      for (const item of carried) {
        const requested =
          item.type === DepositType.ROOM
            ? dto.roomDepositAmount
            : dto.keyDepositAmount;
        const target = Math.max(item.amount, requested ?? item.amount);
        const newDeposit = await this.depositService.create(
          {
            leaseId: newLease.id,
            billId: null,
            type: item.type,
            amount: target,
          },
          manager,
        );
        await this.depositService.recordTransaction(
          {
            depositId: newDeposit.id,
            type: DepositTransactionType.CHARGE,
            amount: item.amount,
            operatorId,
            note: `自旧合同 ${leaseId} 结转`,
          },
          manager,
        );
        const delta = subMoney(target, item.amount);
        if (delta > 0) {
          const bill = await manager.getRepository(Bill).save(
            manager.getRepository(Bill).create({
              leaseId: newLease.id,
              billingDate: startDate,
              dueDate: startDate,
              status: BillStatus.UNPAID,
              source: BillSource.DEPOSIT,
              totalAmount: delta,
              paidAmount: 0,
            }),
          );
          await manager.getRepository(BillItem).save(
            manager.getRepository(BillItem).create({
              billId: bill.id,
              category: BillCategory.DEPOSIT,
              name:
                item.type === DepositType.ROOM
                  ? '房租押金补差'
                  : '钥匙押金补差',
              amount: delta,
              periodStart: startDate,
              periodEnd: endDate,
            }),
          );
          await manager.getRepository(Deposit).update(newDeposit.id, {
            billId: bill.id,
          });
          await this.outbox.record(
            {
              eventType: DomainEventType.BillGenerated,
              aggregateType: AggregateType.Bill,
              aggregateId: bill.id,
              payload: { billId: bill.id, leaseId: newLease.id },
            },
            manager,
          );
        }
      }

      return { leaseId: newLease.id, carried };
    });
  }
}

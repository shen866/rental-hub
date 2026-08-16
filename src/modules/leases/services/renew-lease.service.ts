import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import dayjs from 'dayjs';
import utc from 'dayjs/plugin/utc';
import { DataSource } from 'typeorm';
import { subMoney } from '../../../common/utils/money.util';
import { Bill, BillSource, BillStatus } from '../../bills/entities/bill.entity';
import { BillCategory, BillItem } from '../../bills/entities/bill-item.entity';
import { Lease, LeaseStatus } from '../entities/lease.entity';
import { RenewLeaseDto } from '../dto/renew-lease.dto';
import { Deposit, DepositType } from '../entities/deposit.entity';
import { DepositTransactionType } from '../entities/deposit-transaction.entity';
import { depositAvailable, DepositService } from './deposit.service';

dayjs.extend(utc);

/**
 * 续租编排（lease.renew，§5.2 续租公约）：
 * 同一事务内：新建衔接租约（startDate = 旧 endDate + 1 天）→ 旧租约置 RENEWED（退出排他）
 * → 新租约直接生效（接过房间，房间不回 VACANT）→ 押金结转（旧 DEDUCT 转出 + 新 CHARGE 转入，无现金流）。
 * 递增/免租不自动续接：新合同参数由经办人录入，缺省预填旧租约对应值。
 */
@Injectable()
export class RenewLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly depositService: DepositService,
  ) {}

  async execute(
    organizationId: string,
    leaseId: string,
    dto: RenewLeaseDto,
    operatorId: string,
  ) {
    const oldLease = await this.dataSource.getRepository(Lease).findOne({
      where: { id: leaseId, organizationId },
    });
    if (!oldLease) throw new NotFoundException('租约不存在');
    if (
      oldLease.status !== LeaseStatus.ACTIVE &&
      oldLease.status !== LeaseStatus.EXPIRED
    ) {
      throw new BadRequestException('仅生效租约可以续租');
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

      // 先把旧租约置 RENEWED（退出排他），再插入新 ACTIVE 租约——否则同一房间两行生效违反部分唯一索引
      await leaseRepo.update(leaseId, { status: LeaseStatus.RENEWED });

      const newLease = await leaseRepo.save(
        leaseRepo.create({
          organizationId,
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
        }),
      );

      // 押金结转：旧 DEDUCT 转出 + 新 CHARGE 转入（无现金流，互标对方 id）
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
            organizationId,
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
        // 目标金额高于结转额：差额生成押金账单供继续收取（PARTIAL 押金可通过该账单补足）
        const delta = subMoney(target, item.amount);
        if (delta > 0) {
          const bill = await manager.getRepository(Bill).save(
            manager.getRepository(Bill).create({
              organizationId,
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
        }
      }

      // 旧租约已在事务开头置 RENEWED（退出排他，不触发清算）
      return { leaseId: newLease.id, carried };
    });
  }
}

import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { ApartmentsService } from '../../apartments';
import {
  OCCUPYING_LEASE_STATUSES,
  Lease,
} from '../../leases/entities/lease.entity';
import { ExpenseEngineService } from '../../expenses';
import { RenewMasterLeaseDto } from '../dto/renew-master-lease.dto';
import { LandlordDepositTransactionType } from '../entities/landlord-deposit-transaction.entity';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
  MasterLeaseStatus,
  UtilityBillingMode,
} from '../entities/master-lease.entity';
import { LandlordDepositService } from './landlord-deposit.service';
import { MasterLeasesService } from './master-leases.service';
import { startOfDay } from '../../../common/utils/date.util';
import { depositAvailable, subMoney } from '../../../common/utils/money.util';

/**
 * 续租编排（masterLease.renew），同一事务内：
 * 新建衔接合同 DRAFT（startDate = 旧 endDate + 1 天）→ 旧合同置 RENEWED（退出排他）→
 * 新合同 activate（接过排他与 currentMasterLeaseId）→ 房东押金结转（旧记 DEDUCT、新记 PAY，
 * 无现金流、互标对方 id）→ 新合同首期应付。不触发退房清算，分租租约无空窗。
 */
@Injectable()
export class RenewMasterLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly masterLeasesService: MasterLeasesService,
    private readonly apartmentsService: ApartmentsService,
    private readonly landlordDepositService: LandlordDepositService,
    private readonly expenseEngine: ExpenseEngineService,
  ) {}

  /** 续租编排入口：校验与各步骤职责见类级说明与私有方法 JSDoc */
  async execute(id: string, dto: RenewMasterLeaseDto): Promise<MasterLease> {
    const oldLease = await this.masterLeasesService.getById(id);
    if (!EFFECTIVE_MASTER_LEASE_STATUSES.includes(oldLease.status)) {
      throw new BadRequestException('仅生效中的拿房合同可以续租');
    }
    // 与租约侧 renew-lease 对齐：结束日必须晚于衔接开始日（旧结束日次日）
    const successorStart = startOfDay(oldLease.endDate).add(1, 'day');
    if (!startOfDay(dto.endDate).isAfter(successorStart, 'day')) {
      throw new BadRequestException('续租结束日必须晚于衔接开始日');
    }

    const newLeaseId = await this.dataSource.transaction(async (manager) => {
      const currentLease = await manager.getRepository(MasterLease).findOne({
        where: { id: oldLease.id },
        lock: { mode: 'pessimistic_write' },
      });
      if (
        !currentLease ||
        !EFFECTIVE_MASTER_LEASE_STATUSES.includes(currentLease.status)
      ) {
        throw new BadRequestException('仅生效中的拿房合同可以续租');
      }
      const lockedSuccessorStart = startOfDay(currentLease.endDate).add(
        1,
        'day',
      );
      if (!startOfDay(dto.endDate).isAfter(lockedSuccessorStart, 'day')) {
        throw new BadRequestException('续租结束日必须晚于衔接开始日');
      }
      await this.assertSuccessorCoversLeases(
        currentLease.apartmentId,
        dto.endDate,
        manager,
      );
      const newLease = await this.createSuccessorLease(
        currentLease,
        dto,
        manager,
      );
      // 旧合同置 RENEWED（不生效、退出排他索引）
      const renewed = await manager.getRepository(MasterLease).update(
        {
          id: currentLease.id,
          status: In(EFFECTIVE_MASTER_LEASE_STATUSES),
        },
        { status: MasterLeaseStatus.RENEWED },
      );
      if (!renewed.affected) {
        throw new BadRequestException('拿房合同状态已变化，请刷新后重试');
      }
      // 新合同激活：接过排他与 Apartment.currentMasterLeaseId
      const activeLease =
        await this.masterLeasesService.activateMasterLeaseRecord(
          manager,
          newLease,
        );
      await this.apartmentsService.updateStatusFromMasterLease(
        activeLease,
        manager,
      );
      await this.carryOverLandlordDeposit(currentLease, newLease, manager);
      // 新合同首期应付（游标懒收养：起收租日期起首期，未来起租则空转）
      await this.expenseEngine.billExpensesUpTo(activeLease.id, { manager });
      return newLease.id;
    });

    return this.masterLeasesService.getById(newLeaseId);
  }

  /** 新建衔接合同 DRAFT（startDate = 旧 endDate 次日；递增/免租不自动续接，缺省重置为空） */
  private async createSuccessorLease(
    oldLease: MasterLease,
    dto: RenewMasterLeaseDto,
    manager: EntityManager,
  ): Promise<MasterLease> {
    const newLeaseStart = startOfDay(oldLease.endDate).add(1, 'day').toDate();
    return manager.getRepository(MasterLease).save(
      manager.getRepository(MasterLease).create({
        apartmentId: oldLease.apartmentId,
        landlordId: oldLease.landlordId,
        startDate: newLeaseStart,
        endDate: startOfDay(dto.endDate).toDate(),
        rentCycle: dto.rentCycle ?? oldLease.rentCycle,
        paymentDay: dto.paymentDay ?? oldLease.paymentDay,
        rentAmount: dto.rentAmount,
        depositAmount: dto.depositAmount ?? oldLease.depositAmount,
        utilityBillingMode:
          dto.utilityBillingMode ?? UtilityBillingMode.METERED,
        // 房东直缴时单价可缺省（不参与应付计算），落库置 0
        waterUnitPrice: dto.waterUnitPrice ?? 0,
        powerUnitPrice: dto.powerUnitPrice ?? 0,
        freeRentDays: 0,
        escalations: dto.escalations ?? [],
        // 续租默认从衔接日起已交付（继承原物业交付状态）
        deliveryDate: newLeaseStart,
        deliveredAt: oldLease.deliveredAt ?? new Date(),
        status: MasterLeaseStatus.DRAFT,
      }),
    );
  }

  /** 新拿房合同必须覆盖现存有效分租，不定期分租需先明确结束日。 */
  private async assertSuccessorCoversLeases(
    apartmentId: string,
    successorEndDate: string,
    manager: EntityManager,
  ) {
    const leases = await manager.getRepository(Lease).find({
      where: {
        room: { apartmentId },
        status: In(OCCUPYING_LEASE_STATUSES),
      },
    });
    if (leases.some((lease) => lease.endDate === null)) {
      throw new BadRequestException('存在不定期分租，请先明确租约结束日再续租');
    }
    const latestEndDate = leases.reduce(
      (latest, lease) =>
        lease.endDate && startOfDay(lease.endDate).isAfter(latest, 'day')
          ? startOfDay(lease.endDate)
          : latest,
      startOfDay(successorEndDate).subtract(1, 'day'),
    );
    if (startOfDay(successorEndDate).isBefore(latestEndDate, 'day')) {
      throw new BadRequestException('拿房续租结束日不能早于有效分租结束日');
    }
  }

  /**
   * 押金结转：旧押金记 DEDUCT 转出 + 新合同押金记 PAY 转入（无现金流，互标对方 id）；
   * 承接后仍有未付差额时，为新合同生成押金应付账单（仅出差额，已结转部分不再出账）。
   */
  private async carryOverLandlordDeposit(
    oldLease: MasterLease,
    newLease: MasterLease,
    manager: EntityManager,
  ): Promise<void> {
    const oldDeposit = await this.landlordDepositService.findByMasterLease(
      oldLease.id,
      manager,
    );
    const available = oldDeposit ? depositAvailable(oldDeposit) : 0;
    if (oldDeposit && available > 0) {
      await this.landlordDepositService.recordTransaction(
        {
          landlordDepositId: oldDeposit.id,
          type: LandlordDepositTransactionType.DEDUCT,
          amount: available,
          note: `结转至新合同 ${newLease.id}`,
        },
        manager,
      );
    }
    if (newLease.depositAmount > 0) {
      const newDeposit = await this.landlordDepositService.create(
        {
          masterLeaseId: newLease.id,
          amount: newLease.depositAmount,
        },
        manager,
      );
      if (available > 0) {
        await this.landlordDepositService.recordTransaction(
          {
            landlordDepositId: newDeposit.id,
            type: LandlordDepositTransactionType.PAY,
            amount: available,
            note: `自旧合同 ${oldLease.id} 结转`,
          },
          manager,
        );
      }
      await this.expenseEngine.createDepositExpense(newLease, manager, {
        amount: Math.max(0, subMoney(newLease.depositAmount, available)),
      });
    }
  }
}

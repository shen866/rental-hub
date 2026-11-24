import { isHandedOver } from '../../leases/entities/lease.entity';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { assertBillAmountEditable } from '../utils/bill-amount-lock';
import { DataSource } from 'typeorm';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import { AmountConfirmation, BillCategory } from '../entities/receivable.types';
import { AdjustBillDto } from '../dto/adjust-bill.dto';
import { recordBillAudit, billSnapshot } from '../utils/bill-audit';
import { BillRefund } from '../entities/bill-refund.entity';
import { PaymentsService } from './payments.service';
import { isImportedLeaseManaged } from '../../leases';

@Injectable()
export class BillAdjustmentsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly payments: PaymentsService,
  ) {}

  /** 金额、审计及退款义务在账单锁内一起提交。 */
  async adjust(id: string, input: AdjustBillDto, operatorId: string) {
    return this.dataSource.transaction(async (manager) => {
      const repo = manager.getRepository(Bill);
      const locked = await repo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked) throw new NotFoundException('账单不存在');
      const bill = await repo.findOneOrFail({
        where: { id },
        relations: { lease: true },
      });
      if (
        isHandedOver(bill.lease) ||
        !isImportedLeaseManaged(bill.lease?.importHandover) ||
        [
          BillStatus.VOID,
          BillStatus.WRITTEN_OFF,
          BillStatus.UNVERIFIED,
        ].includes(bill.status)
      )
        throw new BadRequestException('该账单不允许经营金额调整');
      if (
        [
          BillSource.DEPOSIT,
          BillSource.SETTLEMENT,
          BillSource.HISTORY,
        ].includes(bill.source)
      )
        throw new BadRequestException(
          '押金、结算及外部导入账单请使用对应业务纠错流程',
        );
      assertBillAmountEditable(bill);
      if (bill.revision !== input.revision)
        throw new ConflictException('账单已变化，请刷新后重新确认');
      if (!input.reason.trim()) throw new BadRequestException('请填写调整原因');
      if (bill.category === BillCategory.DEPOSIT)
        throw new BadRequestException('押金请使用押金业务纠错流程');
      if (bill.confirmation !== AmountConfirmation.CONFIRMED)
        throw new BadRequestException('未确认水电费用请补录或更正读数');
      await repo.update(id, { totalAmount: input.amount });
      await repo.update(id, { revision: bill.revision + 1 });
      await this.payments.refreshBillTotals(id, manager);
      const updated = await repo.findOneOrFail({
        where: { id },
        relations: {},
      });
      const audit = await recordBillAudit(
        manager,
        bill,
        'ADJUSTMENT',
        input.reason.trim(),
        operatorId,
        billSnapshot(updated),
      );
      await manager
        .getRepository(BillRefund)
        .update({ billId: id }, { auditId: audit.id });
      return updated;
    });
  }
}

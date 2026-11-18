import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Bill, BillSource, BillStatus } from '../entities/bill.entity';
import {
  AmountConfirmation,
  BillCategory,
  BillItem,
} from '../entities/bill-item.entity';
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
        relations: { items: true, lease: true },
      });
      if (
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
      if (bill.revision !== input.revision)
        throw new ConflictException('账单已变化，请刷新后重新确认');
      if (!input.reason.trim()) throw new BadRequestException('请填写调整原因');
      const ids = new Set(input.items.map((item) => item.itemId));
      if (ids.size !== input.items.length)
        throw new BadRequestException('不能重复调整同一条目');
      for (const change of input.items) {
        const item = bill.items.find(
          (candidate) => candidate.id === change.itemId,
        );
        if (!item || item.category === BillCategory.DEPOSIT)
          throw new BadRequestException('调整条目不属于该账单或为押金');
        if (
          item.confirmation &&
          item.confirmation !== AmountConfirmation.CONFIRMED
        )
          throw new BadRequestException(
            '未确认的水电费用请补录或更正读数，不能直接确认金额',
          );
        await manager.getRepository(BillItem).update(item.id, {
          amount: change.amount,
          confirmation: AmountConfirmation.CONFIRMED,
          confirmationReason: null,
        });
      }
      await repo.update(id, { revision: bill.revision + 1 });
      await this.payments.refreshBillTotals(id, manager);
      const updated = await repo.findOneOrFail({
        where: { id },
        relations: { items: true },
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

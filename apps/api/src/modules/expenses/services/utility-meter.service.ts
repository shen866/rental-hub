import {
  Injectable,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { DataSource, Not } from 'typeorm';
import { dateKeyOf } from '../../../common/utils/date.util';
import type { User } from '../../identity/entities/user.entity';
import {
  PERMISSIONS as P,
  hasPermission,
} from '../../identity/permissions.constants';
import {
  utilityHistory,
  recordUtilities,
  type UtilityReadingDto,
} from '../../apartments';
import { lockMasterLease } from '../../master-leases';
import { ManualExpensesService } from './manual-expenses.service';
import { ManualExpenseType } from '../dto/manual-expense.dto';
import {
  Expense,
  ExpenseSource,
  ExpenseStatus,
} from '../entities/expense.entity';
import type { UtilityBillDto } from '../dto/utility-meter.dto';
@Injectable()
export class UtilityMeterService {
  constructor(
    private readonly db: DataSource,
    private readonly manual: ManualExpensesService,
  ) {}

  /** 只返回授权公寓的当前或最后一份合同标识，财务岗无需查看合同条款。 */
  async current() {
    const rows = await this.db.query<{ id: string }[]>(
      'SELECT coalesce("currentMasterLeaseId","lastEndedMasterLeaseId") AS id FROM apartment_management',
    );
    return rows.flatMap((r) => (r.id ? [r.id] : []));
  }
  /** 在同一合同版本下读取总表与未作废的应付。 */
  overview(id: string) {
    return this.db.transaction(async (manager) => {
      const m = await lockMasterLease(manager, id);
      const { base, records } = await utilityHistory(
        manager,
        m.apartmentId,
        id,
      );
      const expenses = await manager.findBy(Expense, {
        utilityContractId: id,
        status: Not(ExpenseStatus.VOID),
      });
      return {
        base,
        records,
        expenses,
        contractExpenses: await manager.find(Expense, {
          where: {
            masterLeaseId: id,
            source: ExpenseSource.CONTRACT,
            status: Not(ExpenseStatus.VOID),
          },
          order: { dueDate: 'ASC', id: 'ASC' },
        }),
        operating: m.performanceStatus === 'OPERATING' && !m.exitMethod,
      };
    });
  }
  /** 持有当前合同锁，核实双表衔接权限后整批写入。 */
  async record(id: string, input: UtilityReadingDto, user: User) {
    if (
      (input.water.transition || input.power.transition) &&
      !hasPermission(user.role?.permissions ?? [], P.METER_TRANSITION_CONFIRM)
    )
      throw new ForbiddenException('缺少换表或回零权限');
    await this.db.transaction(async (manager) => {
      const m = await lockMasterLease(manager, id);
      if (
        m.performanceStatus !== 'OPERATING' ||
        m.exitMethod ||
        input.day < dateKeyOf(m.startDate)
      )
        throw new BadRequestException('请核对接管状态和抄表日期');
      if (
        !hasPermission(
          user.role?.permissions ?? [],
          P.METER_TRANSITION_CONFIRM,
        ) &&
        input.previousId
      ) {
        const { records } = await utilityHistory(manager, m.apartmentId, id);
        const last = records.find((row) => !row.replaced);
        if (
          last &&
          last.day.slice(0, 7) === input.day.slice(0, 7) &&
          (last.water.transition || last.power.transition)
        )
          throw new ForbiddenException('更正换表或回零记录需要衔接权限');
      }
      await recordUtilities(manager, m.apartmentId, id, input, user.id);
    });
    return true;
  }
  /** 按最新双表快照创建唯一未付款单据。 */
  confirm(id: string, input: UtilityBillDto, user: User) {
    return this.db.transaction(async (manager) => {
      const m = await lockMasterLease(manager, id);
      if (m.performanceStatus !== 'OPERATING' || m.exitMethod)
        throw new BadRequestException('当前合同不可登记');
      const { records } = await utilityHistory(manager, m.apartmentId, id);
      const row = records.find((r) => !r.replaced && r.id === input.readingId);
      if (!row) throw new BadRequestException('请重新核对读数');
      if (row.estimate !== input.amount && !input.reason?.trim())
        throw new BadRequestException('请填写差额原因');
      const utilityMonth = row.day.slice(0, 7);
      if (
        await manager.existsBy(Expense, {
          utilityContractId: id,
          utilityMonth,
          status: Not(ExpenseStatus.VOID),
        })
      )
        throw new BadRequestException('本期已有应付，请从原单调整');
      const e = await this.manual.createUnpaid(
        {
          apartmentId: m.apartmentId,
          amount: input.amount,
          expenseCategory: '总表水电',
          expenseType: ManualExpenseType.UTILITY,
          occurredDate: row.day,
          note: [utilityMonth, '估算 ' + row.estimate, input.reason]
            .filter(Boolean)
            .join(' · '),
        },
        user.id,
        manager,
      );
      await manager.update(Expense, e.id, {
        utilityContractId: id,
        utilityMonth,
      });
      return { ...e, utilityContractId: id, utilityMonth };
    });
  }
}

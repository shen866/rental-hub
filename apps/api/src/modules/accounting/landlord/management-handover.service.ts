import {
  archiveHandover,
  ManagementHandoverDto,
  MasterLeaseLifecycleService,
} from '../../master-leases';
import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager, In, Not } from 'typeorm';
import { ApartmentManagementService } from '../../master-leases';
import { LeaseLifecycleService } from '../../leases';
import { Lease } from '../../leases/entities/lease.entity';
import {
  Deposit,
  DepositType,
} from '../../deposit-accounts/entities/deposit.entity';
import { Bill, BillStatus } from '../../bills/entities/bill.entity';
import { Payment } from '../../bills/entities/payment.entity';
import { addMoney, depositAvailable } from '../../../common/utils/money.util';
import { startOfDay } from '../../../common/utils/date.util';
import { ManagementHandover } from '../../master-leases/entities/management-handover.entity';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../../master-leases/entities/master-lease.entity';

@Injectable()
export class ManagementHandoverService {
  constructor(
    private readonly db: DataSource,
    private readonly leases: LeaseLifecycleService,
    private readonly apartments: ApartmentManagementService,
    private readonly lifecycle: MasterLeaseLifecycleService,
  ) {}

  get(masterLeaseId: string) {
    return this.db
      .getRepository(ManagementHandover)
      .findOneBy({ masterLeaseId });
  }

  /** 档案、租约移交与停止运营在同一事务提交，重试读取首次确认的档案。 */
  execute(id: string, dto: ManagementHandoverDto, operatorId: string) {
    return this.db.transaction(async (manager) => {
      const contract = await manager
        .getRepository(MasterLease)
        .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
      if (!contract) throw new NotFoundException('拿房合同不存在');
      const archives = manager.getRepository(ManagementHandover);
      const note = dto.note?.trim() || null;
      const existing = await archives.findOneBy({ masterLeaseId: id });
      if (existing) {
        if (
          existing.recipient !== dto.recipient.trim() ||
          existing.note !== note
        )
          throw new ConflictException('已交割，不能修改原交割档案');
        return existing;
      }
      if (
        contract.performanceStatus === 'ENDED' ||
        contract.exitMethod === 'RETURN' ||
        contract.isTerminating ||
        contract.status === MasterLeaseStatus.TERMINATED
      )
        throw new ConflictException('合同已终止或正在清退，无法交割');
      const leases = await this.leases.handOverApartment(
        manager,
        contract.apartmentId,
        id,
      );
      const rows = await this.snapshot(manager, leases);
      await this.apartments.close(manager, contract, 'HANDOVER');
      await this.lifecycle.completeTermination(manager, id);
      return archiveHandover(manager, {
        masterLeaseId: id,
        handedOverAt: new Date(),
        recipient: dto.recipient.trim(),
        note,
        operatorId,
        leases: rows,
      });
    });
  }

  /** 按原房间保留押金余额、未分配实收以及各账期的应收和核销额。 */
  private async snapshot(manager: EntityManager, leases: Lease[]) {
    if (!leases.length) return [];
    const leaseId = In(leases.map((lease) => lease.id));
    const bills = await manager.getRepository(Bill).find({
      where: { leaseId, status: Not(BillStatus.VOID) },
      order: { periodStart: 'ASC', ref: 'ASC' },
    });
    const deposits = await manager.getRepository(Deposit).findBy({ leaseId });
    const payments = await manager.getRepository(Payment).findBy({ leaseId });
    return leases.map((lease) => {
      const balance = (type: DepositType) =>
        addMoney(
          ...deposits
            .filter((d) => d.leaseId === lease.id && d.type === type)
            .map(depositAvailable),
        );
      return {
        leaseRef: lease.ref,
        tenantName: lease.tenant.name,
        roomNo: lease.room.roomNo,
        status: lease.status,
        roomDeposit: balance(DepositType.ROOM),
        keyDeposit: balance(DepositType.KEY),
        unallocatedAmount: addMoney(
          ...payments
            .filter((p) => p.leaseId === lease.id)
            .map((p) => p.unallocatedAmount),
        ),
        bills: bills
          .filter((b) => b.leaseId === lease.id)
          .map((b) => ({
            ref: b.ref,
            name: b.name,
            periodStart: startOfDay(b.periodStart).format('YYYY-MM-DD'),
            periodEnd: startOfDay(b.periodEnd).format('YYYY-MM-DD'),
            amount: b.totalAmount,
            paidAmount: b.paidAmount,
            status: b.status,
          })),
      };
    });
  }
}

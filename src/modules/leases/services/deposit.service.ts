import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  Deposit,
  DepositStatus,
  DepositType,
} from '../entities/deposit.entity';

/** 创建押金入参 */
export type CreateDepositInput = {
  organizationId: string;
  leaseId: string;
  billId: string;
  type: DepositType;
  amount: number;
};

/**
 * 押金持久化服务：向 bills 等模块提供押金的创建/查询/更新/删除入口，
 * 避免它们直接操作 Deposit 仓库造成反向耦合。
 */
@Injectable()
export class DepositService {
  constructor(private readonly dataSource: DataSource) {}

  private deposits(manager?: EntityManager) {
    return (manager ?? this.dataSource).getRepository(Deposit);
  }

  /** 新建押金记录（初始 UNPAID） */
  create(input: CreateDepositInput, manager?: EntityManager): Promise<Deposit> {
    return this.deposits(manager).save(
      this.deposits(manager).create({
        ...input,
        status: DepositStatus.UNPAID,
      }),
    );
  }

  /** 按账单查押金 */
  findByBillId(
    billId: string,
    manager?: EntityManager,
  ): Promise<Deposit | null> {
    return this.deposits(manager).findOne({ where: { billId } });
  }

  /** 更新押金的已付金额与状态 */
  async updatePaidAmount(
    id: string,
    paidAmount: number,
    status: DepositStatus,
    manager?: EntityManager,
  ): Promise<void> {
    await this.deposits(manager).update(id, { paidAmount, status });
  }

  /** 删除押金记录 */
  async remove(id: string, manager?: EntityManager): Promise<void> {
    await this.deposits(manager).delete(id);
  }
}

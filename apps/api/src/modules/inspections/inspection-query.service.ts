import { Injectable } from '@nestjs/common';
import { DataSource, EntityManager, IsNull, Not } from 'typeorm';
import { paginate } from '../../common/utils/paginate';
import { Checkout, CheckoutStatus } from './entities/checkout.entity';

type InspectionFilters = {
  status?: CheckoutStatus;
  leaseId?: string;
  masterLeaseId?: string;
  page?: number;
  pageSize?: number;
};

@Injectable()
export class InspectionQueryService {
  constructor(private readonly dataSource: DataSource) {}
  page(
    { status, leaseId, masterLeaseId, page, pageSize }: InspectionFilters,
    side: 'both' | 'tenant' | 'landlord',
  ) {
    const sideWhere =
      side === 'both'
        ? {}
        : side === 'tenant'
          ? { leaseId: Not(IsNull()) }
          : { masterLeaseId: Not(IsNull()) };
    return paginate(
      this.dataSource.getRepository(Checkout),
      {
        where: {
          ...sideWhere,
          ...(status ? { status } : {}),
          ...(leaseId ? { leaseId } : {}),
          ...(masterLeaseId ? { masterLeaseId } : {}),
        },
        relations: {
          lease: { room: { apartment: true }, tenant: true },
          masterLease: { apartment: true, landlord: true },
        },
        order: { createdAt: 'DESC', id: 'DESC' },
      },
      page,
      pageSize,
    );
  }
  detail(id: string) {
    return this.dataSource.getRepository(Checkout).findOne({
      where: { id },
      relations: {
        lease: { room: { apartment: true }, tenant: true },
        masterLease: { apartment: true, landlord: true },
      },
    });
  }
  lockForVoid(manager: EntityManager, id: string) {
    return manager.getRepository(Checkout).findOne({
      select: {
        id: true,
        leaseId: true,
        masterLeaseId: true,
        status: true,
        createdAt: true,
        settlementBillIds: true,
      },
      where: { id },
      lock: { mode: 'pessimistic_write' },
    });
  }
}

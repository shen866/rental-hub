import type { EntityManager } from 'typeorm';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FindOptionsRelations,
  ILike,
  In,
  IsNull,
  LessThan,
  LessThanOrEqual,
  Raw,
  Repository,
} from 'typeorm';
import {
  Lease,
  LegacyLeaseStage,
  LeaseStatus,
  monthlyLeaseAmount,
  leaseRentOn,
} from '../entities/lease.entity';

/** 日常查询仅包含原生租约和已接管的迁入租约。 */
export function managedLeaseHandover() {
  return Raw(
    (alias) =>
      `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
  );
}

function autoRenewCriteria(cutoff: Date) {
  return {
    status: In([LeaseStatus.ACTIVE, LeaseStatus.EXPIRED]),
    occupiesRoom: true,
    autoRenew: true,
    legacyStage: IsNull(),
    endDate: LessThan(cutoff),
  };
}

@Injectable()
export class LeaseQueryService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
  ) {}

  /** 工作台只补本页月租，和分页读取共用同一公寓事务快照。 */
  async monthlyRents(manager: EntityManager, ids: string[], today: string) {
    const leases = ids.length
      ? await manager.findBy(Lease, { id: In(ids) })
      : [];
    return new Map(
      leases.map((lease) => [
        lease.id,
        monthlyLeaseAmount(lease, today, leaseRentOn(lease, today)),
      ]),
    );
  }

  findById(
    id: string,
    relations?: FindOptionsRelations<Lease>,
  ): Promise<Lease | null> {
    return this.leasesRepository.findOne({
      where: {
        id,
        importHandover: managedLeaseHandover(),
      },
      relations,
    });
  }

  /** 补抄续租首期时批量加载上期租约，沿用单条查询的迁入可见范围。 */
  findReadingOwners(ids: string[]) {
    return this.leasesRepository.find({
      where: {
        id: In(ids),
        importHandover: managedLeaseHandover(),
      },
      relations: { room: { apartment: true } },
    });
  }

  /** 批量查询当前页租客占用的房间，包含到期未退的租约。 */
  findEffectiveByTenantIds(tenantIds: string[]): Promise<Lease[]> {
    if (tenantIds.length === 0) return Promise.resolve([]);
    return this.leasesRepository.find({
      where: {
        tenantId: In(tenantIds),
        occupiesRoom: true,
        importHandover: managedLeaseHandover(),
      },
      relations: { room: { apartment: true } },
      order: { startDate: 'DESC', id: 'ASC' },
    });
  }

  /** 查询全部在管的生效租约，可按公寓和房间号缩小抄表范围。 */
  findActive(
    relations?: FindOptionsRelations<Lease>,
    filter?: { apartmentId?: string; keyword?: string },
  ): Promise<Lease[]> {
    const room = {
      ...(filter?.apartmentId ? { apartmentId: filter.apartmentId } : {}),
      ...(filter?.keyword ? { roomNo: ILike(`%${filter.keyword}%`) } : {}),
    };
    return this.leasesRepository.find({
      where: {
        ...(Object.keys(room).length ? { room } : {}),
        occupiesRoom: true,
        legacyStage: IsNull(),
        importHandover: managedLeaseHandover(),
      },
      relations,
      order: { startDate: 'DESC' },
    });
  }

  /** 当日现场抄表归属实际占房的租约；起租前的读数可无租约。 */
  findByRoomOnDate(roomId: string, date: Date): Promise<Lease | null> {
    return this.leasesRepository.findOne({
      where: {
        roomId,
        occupiesRoom: true,
        startDate: LessThanOrEqual(date),
        importHandover: managedLeaseHandover(),
      },
    });
  }
  /** 合同状态互斥，履约计划仅统计仍占用房间的租约。 */
  statusCounts() {
    const query = this.leasesRepository
      .createQueryBuilder('lease')
      .select('lease.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .addSelect(
        'COUNT(*) FILTER (WHERE lease."occupiesRoom")::int',
        'occupied',
      )
      .addSelect(
        'COUNT(*) FILTER (WHERE lease."occupiesRoom" AND EXISTS (SELECT FROM lease_checkout_plans p WHERE p."leaseId"=lease.id))::int',
        'planned',
      )
      .addSelect(
        'COUNT(*) FILTER (WHERE lease."occupiesRoom" AND EXISTS (SELECT FROM lease_transfer_plans p WHERE p."leaseId"=lease.id))::int',
        'transfers',
      )
      .where(
        `NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=lease.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED')`,
      )
      .groupBy('lease.status');
    return query.getRawMany<{
      status: LeaseStatus;
      count: number;
      occupied: number;
      planned: number;
      transfers: number;
    }>();
  }

  pendingFirstPayments() {
    return this.leasesRepository.find({
      where: { legacyStage: LegacyLeaseStage.PENDING_PAYMENT },
      select: {
        id: true,
        reservedUntil: true,
        room: { id: true, roomNo: true },
        tenant: { id: true, name: true },
      },
      relations: { room: true, tenant: true },
    });
  }

  occupiedEndingBy(end: Date) {
    return this.leasesRepository.find({
      where: {
        occupiesRoom: true,
        status: In([LeaseStatus.ACTIVE, LeaseStatus.EXPIRED]),
        endDate: LessThanOrEqual(end),
      },
      select: {
        id: true,
        endDate: true,
        room: { id: true, roomNo: true },
        tenant: { id: true, name: true },
      },
      relations: { room: true, tenant: true },
    });
  }

  checkoutDueBy(date: string) {
    return this.leasesRepository.find({
      where: {
        occupiesRoom: true,
        checkoutPlan: Raw(
          (column) => `(${column}) ->> 'terminateDate' <= :today`,
          {
            today: date,
          },
        ),
      },
      relations: { room: true, tenant: true },
    });
  }

  occupiedInApartments(apartmentIds: string[]) {
    return this.leasesRepository.find({
      where: {
        room: {
          apartmentId: In(apartmentIds),
        },
        occupiesRoom: true,
      },
      select: {
        id: true,
        endDate: true,
        room: { id: true, roomNo: true, apartmentId: true },
        tenant: { id: true, name: true },
      },
      relations: { room: true, tenant: true },
    });
  }

  autoRenewCandidates(cutoff: Date) {
    return this.leasesRepository.find({
      where: autoRenewCriteria(cutoff),
      select: { id: true },
      order: { id: 'ASC' },
    });
  }
  /** 候选扫描不持锁。办理时重新核验，取得行锁后再读取最新退房和换房计划。 */
  async lockAutoRenewCandidate(
    manager: EntityManager,
    id: string,
    cutoff: Date,
  ) {
    const repo = manager.getRepository(Lease);
    const locked = await repo.findOne({
      where: { id, ...autoRenewCriteria(cutoff) },
      select: { id: true },
      lock: { mode: 'pessimistic_write' },
    });
    return locked ? repo.findOneByOrFail({ id }) : null;
  }
}

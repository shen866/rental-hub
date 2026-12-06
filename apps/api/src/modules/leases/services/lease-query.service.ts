import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FindOptionsRelations,
  ILike,
  In,
  IsNull,
  LessThanOrEqual,
  MoreThanOrEqual,
  Raw,
  Repository,
} from 'typeorm';
import {
  EFFECTIVE_LEASE_STATUSES,
  OCCUPYING_LEASE_STATUSES,
  TRANSFER_OUT_STATUSES,
  Lease,
  LeaseStatus,
} from '../entities/lease.entity';

@Injectable()
export class LeaseQueryService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
  ) {}

  findById(
    id: string,
    relations?: FindOptionsRelations<Lease>,
  ): Promise<Lease | null> {
    return this.leasesRepository.findOne({
      where: {
        id,
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations,
    });
  }

  /** 批量查询当前页租客占用的房间，包含到期未退的租约。 */
  findEffectiveByTenantIds(tenantIds: string[]): Promise<Lease[]> {
    if (tenantIds.length === 0) return Promise.resolve([]);
    return this.leasesRepository.find({
      where: {
        tenantId: In(tenantIds),
        status: In([...EFFECTIVE_LEASE_STATUSES, ...TRANSFER_OUT_STATUSES]),
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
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
        status: In(EFFECTIVE_LEASE_STATUSES),
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations,
      order: { startDate: 'DESC' },
    });
  }

  findEffectiveByApartment(apartmentId: string): Promise<Lease[]> {
    return this.findByApartmentStatuses(apartmentId, [
      ...EFFECTIVE_LEASE_STATUSES,
      ...TRANSFER_OUT_STATUSES,
    ]);
  }

  /** 上游退出使用占用口径，包含待首款与退租中的租约。 */
  findOccupyingByApartment(apartmentId: string): Promise<Lease[]> {
    return this.findByApartmentStatuses(apartmentId, OCCUPYING_LEASE_STATUSES);
  }

  /**
   * 查找抄表日期内房间归属的租约（可能为空，如入住前初始读数）。
   * 自动续租的不定期租约无固定结束日，视为在其后的任意日期仍生效。
   */
  findByRoomOnDate(roomId: string, date: Date): Promise<Lease | null> {
    return this.leasesRepository.findOne({
      where: [
        {
          roomId,
          startDate: LessThanOrEqual(date),
          endDate: MoreThanOrEqual(date),
          importHandover: Raw(
            (alias) =>
              `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
          ),
        },
        {
          roomId,
          startDate: LessThanOrEqual(date),
          endDate: IsNull(),
          importHandover: Raw(
            (alias) =>
              `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
          ),
        },
      ],
      order: { startDate: 'DESC' },
    });
  }

  private findByApartmentStatuses(
    apartmentId: string,
    statuses: LeaseStatus[],
  ): Promise<Lease[]> {
    return this.leasesRepository.find({
      where: statuses.map((status) => ({
        status,
        room: { apartmentId },
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      })),
      relations: { room: true },
      order: { startDate: 'DESC' },
    });
  }
}

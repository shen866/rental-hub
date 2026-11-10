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
import { PaginatedResult } from '../../../common/dto/paginated-result.dto';
import { paginate } from '../../../common/utils/paginate';
import {
  EFFECTIVE_LEASE_STATUSES,
  OCCUPYING_LEASE_STATUSES,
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
        status: In(EFFECTIVE_LEASE_STATUSES),
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      },
      relations: { room: { apartment: true } },
      order: { startDate: 'DESC', id: 'ASC' },
    });
  }

  findActive(relations?: FindOptionsRelations<Lease>): Promise<Lease[]> {
    return this.leasesRepository.find({
      where: EFFECTIVE_LEASE_STATUSES.map((status) => ({
        status,
        importHandover: Raw(
          (alias) =>
            `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
        ),
      })),
      relations,
      order: { startDate: 'DESC' },
    });
  }

  /** 分页查询生效中租约（可按公寓/房间号筛选），用于抄表等待办列表 */
  findActivePaginated(query: {
    page?: number;
    pageSize?: number;
    apartmentId?: string;
    keyword?: string;
  }): Promise<PaginatedResult<Lease>> {
    // 公寓与房间号条件需合并到同一个 room 对象，避免互相覆盖
    const room = {
      ...(query.apartmentId ? { apartmentId: query.apartmentId } : {}),
      ...(query.keyword ? { roomNo: ILike(`%${query.keyword}%`) } : {}),
    };
    return paginate(
      this.leasesRepository,
      {
        where: EFFECTIVE_LEASE_STATUSES.map((status) => ({
          ...(Object.keys(room).length > 0 ? { room } : {}),
          status,
          importHandover: Raw(
            (alias) =>
              `(${alias} IS NULL OR ${alias} @> '{"managementStatus":"MANAGED"}'::jsonb)`,
          ),
        })),
        relations: { room: { apartment: true } },
        order: { startDate: 'DESC' },
      },
      query.page,
      query.pageSize,
    );
  }

  findEffectiveByApartment(apartmentId: string): Promise<Lease[]> {
    return this.findByApartmentStatuses(apartmentId, EFFECTIVE_LEASE_STATUSES);
  }

  /** 上游退出使用占用口径，包含待首款预定与退租中的租约。 */
  findOccupyingByApartment(apartmentId: string): Promise<Lease[]> {
    return this.findByApartmentStatuses(apartmentId, OCCUPYING_LEASE_STATUSES);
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
}

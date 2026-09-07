import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FindOptionsRelations,
  In,
  IsNull,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { EFFECTIVE_LEASE_STATUSES, Lease } from '../entities/lease.entity';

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
      where: { id },
      relations,
    });
  }

  /** 批量查询当前页租客占用的房间，包含到期未退的租约。 */
  findEffectiveByTenantIds(tenantIds: string[]): Promise<Lease[]> {
    if (tenantIds.length === 0) return Promise.resolve([]);
    return this.leasesRepository.find({
      where: { tenantId: In(tenantIds), status: In(EFFECTIVE_LEASE_STATUSES) },
      relations: { room: { apartment: true } },
      order: { startDate: 'DESC', id: 'ASC' },
    });
  }

  findActive(relations?: FindOptionsRelations<Lease>): Promise<Lease[]> {
    return this.leasesRepository.find({
      where: EFFECTIVE_LEASE_STATUSES.map((status) => ({
        status,
      })),
      relations,
      order: { startDate: 'DESC' },
    });
  }

  findEffectiveByApartment(apartmentId: string): Promise<Lease[]> {
    return this.leasesRepository.find({
      where: EFFECTIVE_LEASE_STATUSES.map((status) => ({
        status,
        room: { apartmentId },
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
        },
        {
          roomId,
          startDate: LessThanOrEqual(date),
          endDate: IsNull(),
        },
      ],
      order: { startDate: 'DESC' },
    });
  }
}

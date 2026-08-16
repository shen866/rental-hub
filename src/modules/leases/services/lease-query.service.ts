import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FindOptionsRelations,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { EFFECTIVE_LEASE_STATUSES, Lease } from '../entities/lease.entity';

/**
 * 租约只读查询：向 bills 等模块提供跨模块读取租约的唯一入口，
 * 避免它们直接操作 Lease 仓库造成反向耦合。
 */
@Injectable()
export class LeaseQueryService {
  constructor(
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
  ) {}

  /** 按组织 + id 查单个租约 */
  findById(
    organizationId: string,
    id: string,
    relations?: FindOptionsRelations<Lease>,
  ): Promise<Lease | null> {
    return this.leasesRepository.findOne({
      where: { id, organizationId },
      relations,
    });
  }

  /** 查组织内所有生效（ACTIVE + EXPIRED 占用中）租约（按起租日倒序） */
  findActive(
    organizationId: string,
    relations?: FindOptionsRelations<Lease>,
  ): Promise<Lease[]> {
    return this.leasesRepository.find({
      where: EFFECTIVE_LEASE_STATUSES.map((status) => ({
        organizationId,
        status,
      })),
      relations,
      order: { startDate: 'DESC' },
    });
  }

  /** 查公寓下所有生效（ACTIVE + EXPIRED，仍占用房间）租约，供退房前置校验 */
  findEffectiveByApartment(
    organizationId: string,
    apartmentId: string,
  ): Promise<Lease[]> {
    return this.leasesRepository.find({
      where: EFFECTIVE_LEASE_STATUSES.map((status) => ({
        organizationId,
        status,
        room: { apartmentId },
      })),
      relations: { room: true },
      order: { startDate: 'DESC' },
    });
  }

  /** 查某房间在指定日期生效的租约（可能为空） */
  findByRoomOnDate(
    organizationId: string,
    roomId: string,
    date: Date,
  ): Promise<Lease | null> {
    return this.leasesRepository.findOne({
      where: {
        organizationId,
        roomId,
        startDate: LessThanOrEqual(date),
        endDate: MoreThanOrEqual(date),
      },
      order: { startDate: 'DESC' },
    });
  }
}

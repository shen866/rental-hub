import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  FindOptionsRelations,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { Lease, LeaseStatus } from '../entities/lease.entity';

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

  /** 查组织内所有 ACTIVE 租约（按起租日倒序） */
  findActive(
    organizationId: string,
    relations?: FindOptionsRelations<Lease>,
  ): Promise<Lease[]> {
    return this.leasesRepository.find({
      where: { organizationId, status: LeaseStatus.ACTIVE },
      relations,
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

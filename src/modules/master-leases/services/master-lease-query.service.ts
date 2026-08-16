import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsRelations, Repository } from 'typeorm';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
} from '../entities/master-lease.entity';

/**
 * 拿房合同只读查询：向 expenses 等模块提供跨模块读取拿房合同的唯一入口，
 * 避免它们直接操作 MasterLease 仓库造成反向耦合。
 */
@Injectable()
export class MasterLeaseQueryService {
  constructor(
    @InjectRepository(MasterLease)
    private readonly masterLeasesRepository: Repository<MasterLease>,
  ) {}

  /** 按组织 + id 查单个拿房合同 */
  findById(
    organizationId: string,
    id: string,
    relations?: FindOptionsRelations<MasterLease>,
  ): Promise<MasterLease | null> {
    return this.masterLeasesRepository.findOne({
      where: { id, organizationId },
      relations,
    });
  }

  /** 查组织内所有生效（ACTIVE + EXPIRED）拿房合同 */
  findEffective(
    organizationId: string,
    relations?: FindOptionsRelations<MasterLease>,
  ): Promise<MasterLease[]> {
    return this.masterLeasesRepository.find({
      where: EFFECTIVE_MASTER_LEASE_STATUSES.map((status) => ({
        organizationId,
        status,
      })),
      relations,
      order: { startDate: 'DESC' },
    });
  }

  /** 查公寓当前生效的拿房合同（排他约束下最多一份） */
  findEffectiveByApartment(
    organizationId: string,
    apartmentId: string,
  ): Promise<MasterLease | null> {
    return this.masterLeasesRepository.findOne({
      where: EFFECTIVE_MASTER_LEASE_STATUSES.map((status) => ({
        organizationId,
        apartmentId,
        status,
      })),
    });
  }
}

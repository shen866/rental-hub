import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsRelations, IsNull, Repository } from 'typeorm';
import {
  EFFECTIVE_MASTER_LEASE_STATUSES,
  MasterLease,
  MasterLeaseStatus,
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

  /** 按 id 查单个拿房合同 */
  findById(
    id: string,
    relations?: FindOptionsRelations<MasterLease>,
  ): Promise<MasterLease | null> {
    return this.masterLeasesRepository.findOne({
      where: { id },
      relations,
    });
  }

  /** 查所有生效（ACTIVE + EXPIRED）拿房合同 */
  findEffective(
    relations?: FindOptionsRelations<MasterLease>,
  ): Promise<MasterLease[]> {
    return this.masterLeasesRepository.find({
      where: EFFECTIVE_MASTER_LEASE_STATUSES.map((status) => ({
        status,
        terminatedAt: IsNull(),
        isTerminating: false,
      })),
      relations,
      order: { startDate: 'DESC' },
    });
  }

  /** 查公寓当前生效的拿房合同（排他约束下最多一份） */
  findEffectiveByApartment(apartmentId: string): Promise<MasterLease | null> {
    return this.masterLeasesRepository.findOne({
      where: {
        apartmentId,
        status: MasterLeaseStatus.ACTIVE,
        isTerminating: false,
      },
    });
  }
}

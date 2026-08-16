import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LeaseQueryService } from '../../leases/services/lease-query.service';
import { TerminateLeaseService } from '../../leases/services/terminate-lease.service';
import { TerminateMasterLeaseDto } from '../dto/terminate-master-lease.dto';
import { MasterLease } from '../entities/master-lease.entity';
import { TerminateMasterLeaseService } from './terminate-master-lease.service';

/**
 * 强制清退（masterLease.forceTerminate，§5.4 出口 B）：
 * 逐个走 lease.terminate 完整退租流程（继承本审批语义，阶段三接入 TaskRun 后由审批覆盖），
 * 再走 masterLease.terminate 退房。清退造成的空置/纠纷损失 v1 不自动入 OTHER 应付条目，
 * 由人工在 expenses 侧补记（避免在无量化口径时凭空造数）。
 */
@Injectable()
export class ForceTerminateMasterLeaseService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly leaseQueries: LeaseQueryService,
    private readonly terminateLeaseService: TerminateLeaseService,
    private readonly terminateMasterLeaseService: TerminateMasterLeaseService,
  ) {}

  async execute(
    organizationId: string,
    masterLeaseId: string,
    dto: TerminateMasterLeaseDto,
    operatorId: string,
  ) {
    const masterLease = await this.dataSource
      .getRepository(MasterLease)
      .findOne({ where: { id: masterLeaseId, organizationId } });
    if (!masterLease) throw new NotFoundException('拿房合同不存在');
    if (!['ACTIVE', 'EXPIRED'].includes(masterLease.status)) {
      throw new BadRequestException('仅生效中的拿房合同可以强制清退');
    }

    const leases = await this.leaseQueries.findEffectiveByApartment(
      organizationId,
      masterLease.apartmentId,
    );
    const terminatedLeases: Array<{ leaseId: string }> = [];
    for (const lease of leases) {
      await this.terminateLeaseService.execute(
        organizationId,
        lease.id,
        {
          inspectionNote: dto.inspectionNote ?? '强制清退',
          damageDeduction: 0,
        },
        operatorId,
      );
      terminatedLeases.push({ leaseId: lease.id });
    }

    const result = await this.terminateMasterLeaseService.execute(
      organizationId,
      masterLeaseId,
      dto,
      operatorId,
    );
    return { terminatedLeases, ...result };
  }
}

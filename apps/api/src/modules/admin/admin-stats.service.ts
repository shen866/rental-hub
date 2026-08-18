import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Bill } from '../bills/entities/bill.entity';
import { Lease } from '../leases/entities/lease.entity';
import { OrgMember } from '../organizations/entities/org-member.entity';
import {
  Organization,
  OrganizationStatus,
} from '../organizations/entities/organization.entity';
import { User } from '../users/entities/user.entity';

/** 单个组织的用量聚合 */
export interface OrganizationUsageRow {
  organizationId: string;
  organizationName: string;
  status: OrganizationStatus;
  memberCount: number;
  apartmentCount: number;
  leaseCount: number;
  billCount: number;
}

/** 平台用量总览 */
export interface StatsOverview {
  organizationTotal: number;
  organizationActive: number;
  userTotal: number;
  organizations: OrganizationUsageRow[];
}

/** 平台用量统计：跨租户聚合各组织的业务数据量 */
@Injectable()
export class AdminStatsService {
  constructor(
    @InjectRepository(Organization)
    private readonly orgsRepository: Repository<Organization>,
    @InjectRepository(OrgMember)
    private readonly membersRepository: Repository<OrgMember>,
    @InjectRepository(Apartment)
    private readonly apartmentsRepository: Repository<Apartment>,
    @InjectRepository(Lease)
    private readonly leasesRepository: Repository<Lease>,
    @InjectRepository(Bill)
    private readonly billsRepository: Repository<Bill>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
  ) {}

  /** 平台总览：组织/用户总量 + 各组织用量聚合 */
  async getOverview(): Promise<StatsOverview> {
    const [organizationTotal, organizationActive, userTotal, organizations] =
      await Promise.all([
        this.orgsRepository.count(),
        this.orgsRepository.count({
          where: { status: OrganizationStatus.ACTIVE },
        }),
        this.usersRepository.count(),
        this.orgsRepository.find({ order: { createdAt: 'DESC' } }),
      ]);

    const [memberCounts, apartmentCounts, leaseCounts, billCounts] =
      await Promise.all([
        this.countByOrganization(this.membersRepository),
        this.countByOrganization(this.apartmentsRepository),
        this.countByOrganization(this.leasesRepository),
        this.countByOrganization(this.billsRepository),
      ]);

    return {
      organizationTotal,
      organizationActive,
      userTotal,
      organizations: organizations.map((organization) => ({
        organizationId: organization.id,
        organizationName: organization.name,
        status: organization.status,
        memberCount: memberCounts.get(organization.id) ?? 0,
        apartmentCount: apartmentCounts.get(organization.id) ?? 0,
        leaseCount: leaseCounts.get(organization.id) ?? 0,
        billCount: billCounts.get(organization.id) ?? 0,
      })),
    };
  }

  /** 按组织分组统计某实体数量 */
  private async countByOrganization(
    repository: Repository<OrgMember | Apartment | Lease | Bill>,
  ): Promise<Map<string, number>> {
    const rows: Array<{ organizationId: string; count: string }> =
      await repository
        .createQueryBuilder('row')
        .select('row.organizationId', 'organizationId')
        .addSelect('COUNT(*)', 'count')
        .groupBy('row.organizationId')
        .getRawMany();
    return new Map(rows.map((row) => [row.organizationId, Number(row.count)]));
  }
}

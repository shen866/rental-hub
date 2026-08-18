import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import * as bcrypt from 'bcryptjs';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { Apartment } from '../apartments/entities/apartment.entity';
import { Bill } from '../bills/entities/bill.entity';
import { Lease } from '../leases/entities/lease.entity';
import {
  OrgMember,
  OrgMemberStatus,
} from '../organizations/entities/org-member.entity';
import {
  Organization,
  OrganizationStatus,
} from '../organizations/entities/organization.entity';
import { RolesService } from '../organizations/roles.service';
import { UsersService } from '../users/users.service';
import { AdminCreateOrganizationDto } from './dto/admin-create-organization.dto';
import { AdminListOrganizationsQueryDto } from './dto/admin-list-organizations-query.dto';
import { AdminUpdateOrganizationDto } from './dto/admin-update-organization.dto';
import { Plan } from './entities/plan.entity';

/** 组织列表项：组织 + 套餐 + 成员/公寓数量 */
export interface AdminOrganizationListItem {
  id: string;
  name: string;
  status: OrganizationStatus;
  plan: { id: string; code: string; name: string } | null;
  planExpiresAt: Date | null;
  memberCount: number;
  apartmentCount: number;
  createdAt: Date;
}

/** 组织用量统计 */
export interface OrganizationUsage {
  memberCount: number;
  apartmentCount: number;
  leaseCount: number;
  billCount: number;
}

/** 平台侧组织管理：跨租户的组织查询与配置 */
@Injectable()
export class AdminOrganizationsService {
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
    @InjectRepository(Plan)
    private readonly plansRepository: Repository<Plan>,
    private readonly usersService: UsersService,
    private readonly rolesService: RolesService,
    private readonly configService: ConfigService,
  ) {}

  /** 全量组织列表（含套餐与成员/公寓数量），支持名称搜索与状态过滤 */
  async listOrganizations(
    query: AdminListOrganizationsQueryDto,
  ): Promise<AdminOrganizationListItem[]> {
    const where: FindOptionsWhere<Organization> = {};
    if (query.keyword) where.name = ILike(`%${query.keyword}%`);
    if (query.status) where.status = query.status;

    const organizations = await this.orgsRepository.find({
      where,
      relations: { plan: true },
      order: { createdAt: 'DESC' },
    });
    const memberCounts = await this.countByOrganization(this.membersRepository);
    const apartmentCounts = await this.countByOrganization(
      this.apartmentsRepository,
    );

    return organizations.map((organization) => ({
      id: organization.id,
      name: organization.name,
      status: organization.status,
      plan: organization.plan
        ? {
            id: organization.plan.id,
            code: organization.plan.code,
            name: organization.plan.name,
          }
        : null,
      planExpiresAt: organization.planExpiresAt ?? null,
      memberCount: memberCounts.get(organization.id) ?? 0,
      apartmentCount: apartmentCounts.get(organization.id) ?? 0,
      createdAt: organization.createdAt,
    }));
  }

  /** 平台代建组织：owner 手机号未注册时自动开户，并绑定 owner 角色 */
  async createOrganization(
    dto: AdminCreateOrganizationDto,
  ): Promise<Organization> {
    if (dto.planId) await this.assertPlanExists(dto.planId);

    let user = await this.usersService.findByPhone(dto.ownerPhone);
    if (!user) {
      const rounds =
        this.configService.get<number>('app.bcryptSaltRounds') ?? 10;
      const passwordHash = await bcrypt.hash(
        dto.ownerPassword ?? '123456',
        rounds,
      );
      user = await this.usersService.createUser({
        phone: dto.ownerPhone,
        username: dto.ownerUsername ?? dto.ownerPhone,
        passwordHash,
      });
    }

    const organization = await this.orgsRepository.save(
      this.orgsRepository.create({
        name: dto.name,
        planId: dto.planId ?? null,
        planExpiresAt: dto.planExpiresAt ? new Date(dto.planExpiresAt) : null,
      }),
    );

    const ownerRole = await this.rolesService.findByCode('owner');
    if (!ownerRole) throw new NotFoundException('系统预置角色未初始化');
    await this.membersRepository.save(
      this.membersRepository.create({
        organizationId: organization.id,
        userId: user.id,
        roleId: ownerRole.id,
        status: OrgMemberStatus.ACTIVE,
      }),
    );
    return organization;
  }

  /** 组织详情（含套餐与用量统计） */
  async getOrganizationDetail(id: string) {
    const organization = await this.orgsRepository.findOne({
      where: { id },
      relations: { plan: true },
    });
    if (!organization) throw new NotFoundException('组织不存在');
    const usage = await this.getOrganizationUsage(id);
    return { ...organization, usage };
  }

  /** 更新组织名称/状态/套餐 */
  async updateOrganization(
    id: string,
    dto: AdminUpdateOrganizationDto,
  ): Promise<void> {
    const organization = await this.orgsRepository.findOneBy({ id });
    if (!organization) throw new NotFoundException('组织不存在');
    if (dto.planId) await this.assertPlanExists(dto.planId);
    await this.orgsRepository.update(id, {
      ...(dto.name !== undefined ? { name: dto.name } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      ...(dto.planId !== undefined ? { planId: dto.planId } : {}),
      ...(dto.planExpiresAt !== undefined
        ? {
            planExpiresAt: dto.planExpiresAt
              ? new Date(dto.planExpiresAt)
              : null,
          }
        : {}),
    });
  }

  /** 组织成员列表（平台视角，不做成员身份校验） */
  async listMembers(organizationId: string) {
    const organization = await this.orgsRepository.findOneBy({
      id: organizationId,
    });
    if (!organization) throw new NotFoundException('组织不存在');
    const members = await this.membersRepository.find({
      where: { organizationId },
      relations: { user: true, role: true },
      order: { createdAt: 'ASC' },
    });
    return members.map((member) => ({
      id: member.id,
      status: member.status,
      createdAt: member.createdAt,
      user: {
        id: member.user.id,
        phone: member.user.phone,
        username: member.user.username,
      },
      role: member.role
        ? { id: member.role.id, code: member.role.code, name: member.role.name }
        : null,
    }));
  }

  /** 单组织用量统计 */
  async getOrganizationUsage(
    organizationId: string,
  ): Promise<OrganizationUsage> {
    const [memberCount, apartmentCount, leaseCount, billCount] =
      await Promise.all([
        this.membersRepository.count({ where: { organizationId } }),
        this.apartmentsRepository.count({ where: { organizationId } }),
        this.leasesRepository.count({ where: { organizationId } }),
        this.billsRepository.count({ where: { organizationId } }),
      ]);
    return { memberCount, apartmentCount, leaseCount, billCount };
  }

  /** 按组织分组统计某实体数量 */
  private async countByOrganization(
    repository: Repository<OrgMember | Apartment>,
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

  private async assertPlanExists(planId: string): Promise<Plan> {
    const plan = await this.plansRepository.findOneBy({ id: planId });
    if (!plan) throw new NotFoundException('套餐不存在');
    return plan;
  }
}

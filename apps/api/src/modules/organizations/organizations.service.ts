import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UsersService } from '../users/users.service';
import { OrgMember, OrgMemberStatus } from './entities/org-member.entity';
import {
  Organization,
  OrganizationStatus,
} from './entities/organization.entity';
import { RolesService } from './roles.service';
import { hasPermission } from './permissions.constants';

/** 组织与成员管理 */
@Injectable()
export class OrganizationsService {
  constructor(
    @InjectRepository(Organization)
    private readonly orgsRepository: Repository<Organization>,
    @InjectRepository(OrgMember)
    private readonly membersRepository: Repository<OrgMember>,
    private readonly rolesService: RolesService,
    private readonly usersService: UsersService,
  ) {}

  /** 创建组织，创建者自动成为 owner 成员 */
  async createOrganization(
    userId: string,
    data: { name: string },
  ): Promise<Organization> {
    const organization = await this.orgsRepository.save(
      this.orgsRepository.create({ name: data.name }),
    );
    const ownerRole = await this.rolesService.findByCode('owner');
    if (!ownerRole) throw new NotFoundException('系统预置角色未初始化');
    await this.membersRepository.save(
      this.membersRepository.create({
        organizationId: organization.id,
        userId,
        roleId: ownerRole.id,
        status: OrgMemberStatus.ACTIVE,
      }),
    );
    return organization;
  }

  /** 列出当前用户加入的活跃组织 */
  async listMyOrganizations(userId: string): Promise<OrgMember[]> {
    return this.membersRepository.find({
      where: { userId, status: OrgMemberStatus.ACTIVE },
      relations: { organization: true, role: true },
      order: { createdAt: 'ASC' },
    });
  }

  /** 组织详情（要求当前用户是活跃成员） */
  async getOrganization(
    organizationId: string,
    userId: string,
  ): Promise<Organization> {
    await this.assertActiveMember(organizationId, userId);
    const organization = await this.orgsRepository.findOneBy({
      id: organizationId,
    });
    if (!organization) throw new NotFoundException('组织不存在');
    return organization;
  }

  /** 更新组织信息（需 org:manage 权限） */
  async updateOrganization(
    organizationId: string,
    userId: string,
    data: { name?: string },
  ): Promise<void> {
    await this.assertOrgPermission(organizationId, userId, 'org:manage');
    const organization = await this.orgsRepository.findOneBy({
      id: organizationId,
    });
    if (!organization) throw new NotFoundException('组织不存在');
    await this.orgsRepository.update(organizationId, data);
  }

  /** 删除组织（需 org:manage 权限，成员记录级联删除） */
  async deleteOrganization(
    organizationId: string,
    userId: string,
  ): Promise<void> {
    await this.assertOrgPermission(organizationId, userId, 'org:manage');
    const organization = await this.orgsRepository.findOneBy({
      id: organizationId,
    });
    if (!organization) throw new NotFoundException('组织不存在');
    await this.orgsRepository.delete(organizationId);
  }

  /** 列出组织成员（脱敏用户信息） */
  async listMembers(organizationId: string, userId: string) {
    await this.assertActiveMember(organizationId, userId);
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

  /** 按手机号添加成员（需 member:manage 权限） */
  async addMember(
    organizationId: string,
    actorId: string,
    data: { phone: string; roleId: string },
  ): Promise<OrgMember> {
    await this.assertOrgPermission(organizationId, actorId, 'member:manage');

    const user = await this.usersService.findByPhone(data.phone);
    if (!user) throw new NotFoundException('该手机号未注册');

    const role = await this.rolesService.findById(data.roleId);
    if (!role) throw new NotFoundException('角色不存在');

    const existing = await this.membersRepository.findOneBy({
      organizationId,
      userId: user.id,
    });
    if (existing) throw new ConflictException('该用户已是组织成员');

    return this.membersRepository.save(
      this.membersRepository.create({
        organizationId,
        userId: user.id,
        roleId: role.id,
        status: OrgMemberStatus.ACTIVE,
      }),
    );
  }

  /** 更新成员角色或状态（需 member:manage 权限） */
  async updateMember(
    organizationId: string,
    memberId: string,
    actorId: string,
    data: { roleId?: string; status?: OrgMemberStatus },
  ): Promise<void> {
    await this.assertOrgPermission(organizationId, actorId, 'member:manage');
    const member = await this.membersRepository.findOne({
      where: { id: memberId, organizationId },
    });
    if (!member) throw new NotFoundException('成员不存在');
    if (data.roleId) {
      const role = await this.rolesService.findById(data.roleId);
      if (!role) throw new NotFoundException('角色不存在');
    }
    await this.membersRepository.update(memberId, data);
  }

  /** 移除成员（需 member:manage 权限，不能移除自己） */
  async removeMember(
    organizationId: string,
    memberId: string,
    actorId: string,
  ): Promise<void> {
    const actorMember = await this.assertOrgPermission(
      organizationId,
      actorId,
      'member:manage',
    );
    const member = await this.membersRepository.findOne({
      where: { id: memberId, organizationId },
    });
    if (!member) throw new NotFoundException('成员不存在');
    if (member.id === actorMember.id) {
      throw new BadRequestException('不能移除自己');
    }
    await this.membersRepository.delete(memberId);
  }

  /** 校验组织存在且未被停用（平台运营侧停用后成员禁止访问） */
  async assertOrganizationActive(organizationId: string): Promise<void> {
    const organization = await this.orgsRepository.findOneBy({
      id: organizationId,
    });
    if (!organization) throw new NotFoundException('组织不存在');
    if (organization.status === OrganizationStatus.SUSPENDED) {
      throw new ForbiddenException('组织已被停用');
    }
  }

  /** 校验用户是组织的活跃成员，返回成员记录（含角色） */
  async assertActiveMember(
    organizationId: string,
    userId: string,
  ): Promise<OrgMember> {
    const member = await this.membersRepository.findOne({
      where: { organizationId, userId, status: OrgMemberStatus.ACTIVE },
      relations: { role: true },
    });
    if (!member) throw new ForbiddenException('不是该组织成员');
    return member;
  }

  /** 校验用户在组织内拥有指定权限，返回成员记录 */
  async assertOrgPermission(
    organizationId: string,
    userId: string,
    permission: string,
  ): Promise<OrgMember> {
    const member = await this.assertActiveMember(organizationId, userId);
    if (!hasPermission(member.role?.permissions ?? [], permission)) {
      throw new ForbiddenException('缺少操作权限');
    }
    return member;
  }
}

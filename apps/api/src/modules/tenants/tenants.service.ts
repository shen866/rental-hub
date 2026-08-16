import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { Tenant } from './entities/tenant.entity';

/** 租客档案管理 */
@Injectable()
export class TenantsService {
  constructor(
    @InjectRepository(Tenant)
    private readonly tenantsRepository: Repository<Tenant>,
  ) {}

  /** 按组织列出租客，keyword 匹配姓名或手机号 */
  async list(organizationId: string, keyword?: string): Promise<Tenant[]> {
    const where = keyword
      ? [
          { organizationId, name: ILike(`%${keyword}%`) },
          { organizationId, phone: ILike(`%${keyword}%`) },
        ]
      : { organizationId };
    return this.tenantsRepository.find({
      where,
      order: { createdAt: 'DESC' },
    });
  }

  /** 创建租客；同组织同手机号视为同一租客，重复创建报错 */
  async create(
    organizationId: string,
    data: { name: string; phone: string; idNumber?: string; note?: string },
  ): Promise<Tenant> {
    const existing = await this.tenantsRepository.findOne({
      where: { organizationId, phone: data.phone },
    });
    if (existing) throw new ConflictException('该手机号的租客已存在');
    return this.tenantsRepository.save(
      this.tenantsRepository.create({ ...data, organizationId }),
    );
  }

  /** 按 ID 获取组织内的租客 */
  async getById(organizationId: string, id: string): Promise<Tenant> {
    const tenant = await this.tenantsRepository.findOne({
      where: { id, organizationId },
    });
    if (!tenant) throw new NotFoundException('租客不存在');
    return tenant;
  }

  /** 更新租客信息 */
  async update(
    organizationId: string,
    id: string,
    data: Partial<Pick<Tenant, 'name' | 'phone' | 'idNumber' | 'note'>>,
  ): Promise<void> {
    const tenant = await this.getById(organizationId, id);
    if (data.phone && data.phone !== tenant.phone) {
      const existing = await this.tenantsRepository.findOne({
        where: { organizationId, phone: data.phone },
      });
      if (existing) throw new ConflictException('该手机号的租客已存在');
    }
    await this.tenantsRepository.update(id, data);
  }

  /** 删除租客（软删） */
  async remove(organizationId: string, id: string): Promise<void> {
    await this.getById(organizationId, id);
    await this.tenantsRepository.softDelete(id);
  }
}

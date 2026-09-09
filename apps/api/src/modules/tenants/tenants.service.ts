import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ILike, Repository } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { Tenant } from './entities/tenant.entity';
import { PLACEHOLDER_PHONE_PATTERN } from './placeholder-phone';

/** 租客档案管理 */
@Injectable()
export class TenantsService {
  constructor(
    @InjectRepository(Tenant)
    private readonly tenantsRepository: Repository<Tenant>,
  ) {}

  /** 列出租客，keyword 匹配姓名或手机号 */
  async list(
    keyword?: string,
    page?: number,
    pageSize?: number,
  ): Promise<PaginatedResult<Tenant>> {
    const where = keyword
      ? [{ name: ILike(`%${keyword}%`) }, { phone: ILike(`%${keyword}%`) }]
      : {};
    return paginate(
      this.tenantsRepository,
      { where, order: { createdAt: 'DESC' } },
      page,
      pageSize,
    );
  }

  /** 创建租客；同手机号视为同一租客，重复创建报错 */
  async create(data: {
    name: string;
    phone: string;
    idNumber?: string;
    note?: string;
    isPlaceholder?: boolean;
  }): Promise<Tenant> {
    const existing = await this.tenantsRepository.findOne({
      where: { phone: data.phone },
    });
    if (existing) throw new ConflictException('该手机号的租客已存在');
    return this.tenantsRepository.save(
      this.tenantsRepository.create({ isPlaceholder: false, ...data }),
    );
  }

  /** 按 ID 获取租客 */
  async getById(id: string): Promise<Tenant> {
    const tenant = await this.tenantsRepository.findOne({
      where: { id },
    });
    if (!tenant) throw new NotFoundException('租客不存在');
    return tenant;
  }

  /** 更新租客信息 */
  async update(
    id: string,
    data: Partial<Pick<Tenant, 'name' | 'phone' | 'idNumber' | 'note'>>,
  ): Promise<void> {
    const tenant = await this.getById(id);
    if (data.phone && data.phone !== tenant.phone) {
      const existing = await this.tenantsRepository.findOne({
        where: { phone: data.phone },
      });
      if (existing) throw new ConflictException('该手机号的租客已存在');
    }
    const update: Partial<Tenant> = { ...data };
    if (
      tenant.isPlaceholder &&
      data.phone &&
      !this.isPlaceholderPhone(data.phone)
    ) {
      update.isPlaceholder = false;
    }
    await this.tenantsRepository.update(id, update);
  }

  /** 占位租客使用 1990000 + 4 位序列号，共 11 位 */
  private isPlaceholderPhone(phone: string): boolean {
    return PLACEHOLDER_PHONE_PATTERN.test(phone);
  }

  /** 删除租客（软删） */
  async remove(id: string): Promise<void> {
    await this.getById(id);
    await this.tenantsRepository.softDelete(id);
  }
}

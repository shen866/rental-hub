import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, ILike, IsNull, Not, Repository } from 'typeorm';
import { PaginatedResult } from '../../common/dto/paginated-result.dto';
import { paginate } from '../../common/utils/paginate';
import { LeaseQueryService } from '../leases';
import { TenantListItemDto } from './dto/tenant-list-item.dto';
import { Lease } from '../leases/entities/lease.entity';
import { Tenant } from './entities/tenant.entity';

/** 租客档案管理 */
@Injectable()
export class TenantsService {
  constructor(
    @InjectRepository(Tenant)
    private readonly tenantsRepository: Repository<Tenant>,
    private readonly leaseQueryService: LeaseQueryService,
  ) {}

  /** 列出租客，keyword 匹配姓名或手机号 */
  async list(
    keyword?: string,
    page?: number,
    pageSize?: number,
    isPlaceholder?: boolean,
  ): Promise<PaginatedResult<TenantListItemDto>> {
    const where = this.buildListConditions(keyword, isPlaceholder);
    const result = await paginate(
      this.tenantsRepository,
      { where, order: { createdAt: 'DESC' } },
      page,
      pageSize,
    );
    const leases = await this.leaseQueryService.findEffectiveByTenantIds(
      result.items.map((tenant) => tenant.id),
    );
    return { ...result, items: this.attachCurrentRooms(result.items, leases) };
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

  /** 迁入按租约行独立建档，批次完成前档案不可见。 */
  createImportedTenant(
    manager: EntityManager,
    tenant: Pick<
      Tenant,
      'name' | 'phone' | 'emergencyContact' | 'isPlaceholder' | 'importBatchId'
    >,
  ) {
    return manager.getRepository(Tenant).save({ ...tenant, managedAt: null });
  }

  enableImportedTenant(manager: EntityManager, id: string) {
    return manager.getRepository(Tenant).update(id, { managedAt: new Date() });
  }

  updateImportedContact(
    manager: EntityManager,
    id: string,
    contact: Pick<Tenant, 'name' | 'phone'>,
  ) {
    return manager.getRepository(Tenant).update(id, {
      ...contact,
      isPlaceholder: !contact.name || !contact.phone,
    });
  }

  /** 按 ID 获取租客 */
  async getById(id: string): Promise<Tenant> {
    const tenant = await this.tenantsRepository.findOne({
      where: [
        { id, importBatchId: IsNull() },
        { id, managedAt: Not(IsNull()) },
      ],
    });
    if (!tenant) throw new NotFoundException('租客不存在');
    return tenant;
  }

  /** 更新租客信息 */
  async update(
    id: string,
    data: Partial<Pick<Tenant, 'name' | 'phone' | 'idNumber' | 'note'>>,
  ): Promise<void> {
    const tenant = await this.tenantsRepository.findOne({ where: { id } });
    if (!tenant) throw new NotFoundException('租客不存在');
    if (data.phone && data.phone !== tenant.phone) {
      const existing = await this.tenantsRepository.findOne({
        where: { phone: data.phone },
      });
      if (existing) throw new ConflictException('该手机号的租客已存在');
    }
    const update: Partial<Tenant> = { ...data };
    const name = (data.name ?? tenant.name).trim();
    const phone = data.phone ?? tenant.phone;
    if (
      tenant.isPlaceholder &&
      name &&
      !name.startsWith('待补录-') &&
      /^1\d{10}$/.test(phone) &&
      (phone !== tenant.phone || !this.isPlaceholderPhone(phone))
    ) {
      update.isPlaceholder = false;
    }
    await this.tenantsRepository.update(id, update);
  }

  /** 删除租客（软删） */
  async remove(id: string): Promise<void> {
    await this.getById(id);
    await this.tenantsRepository.softDelete(id);
  }

  /** 将可见范围与待补录条件应用于每个姓名或电话匹配分支。 */
  private buildListConditions(keyword?: string, isPlaceholder?: boolean) {
    const status = isPlaceholder === undefined ? {} : { isPlaceholder };
    const visibility = [
      { importBatchId: IsNull() },
      { managedAt: Not(IsNull()) },
    ];
    return keyword
      ? visibility.flatMap((visible) => [
          { ...status, ...visible, name: ILike(`%${keyword}%`) },
          { ...status, ...visible, phone: ILike(`%${keyword}%`) },
        ])
      : visibility.map((visible) => ({ ...status, ...visible }));
  }

  /** 将占用房间按租客聚合，不改变分页结果与租客顺序。 */
  private attachCurrentRooms(
    tenants: Tenant[],
    leases: Lease[],
  ): TenantListItemDto[] {
    const rooms = new Map<string, TenantListItemDto['currentRooms']>();
    for (const lease of leases) {
      if (!lease.room) continue;
      const current = rooms.get(lease.tenantId) ?? [];
      if (!current.some((room) => room.id === lease.room.id)) {
        current.push({
          id: lease.room.id,
          roomNo: lease.room.roomNo,
          apartmentName: lease.room.apartment?.name ?? '',
        });
      }
      rooms.set(lease.tenantId, current);
    }
    return tenants.map((tenant) => ({
      ...tenant,
      currentRooms: rooms.get(tenant.id) ?? [],
    }));
  }

  /** 占位租客使用 1990000 + 4 位序列号，共 11 位 */
  private isPlaceholderPhone(phone: string): boolean {
    return /^1990000\d{4}$/.test(phone);
  }
}

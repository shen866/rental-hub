import { nullableText } from '../../common/utils/nullable-text';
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
import { Tenant, TenantProfileStatus } from './entities/tenant.entity';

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
    profileStatus?: TenantProfileStatus,
  ): Promise<PaginatedResult<TenantListItemDto>> {
    const where = this.buildListConditions(keyword, profileStatus);
    const result = await paginate(
      this.tenantsRepository,
      { where, order: { createdAt: 'DESC', id: 'DESC' } },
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
    emergencyContact?: string;
    idNumber?: string;
    note?: string;
  }): Promise<Tenant> {
    const existing = await this.tenantsRepository.findOne({
      where: { phone: data.phone },
    });
    if (existing) throw new ConflictException('该手机号的租客已存在');
    return this.tenantsRepository.save(
      this.tenantsRepository.create({
        ...data,
        emergencyContact: nullableText(data.emergencyContact),
        idNumber: nullableText(data.idNumber),
        note: nullableText(data.note),
        profileStatus: TenantProfileStatus.COMPLETE,
      }),
    );
  }

  /** 迁入按租约行独立建档，批次完成前档案不可见。 */
  createImportedTenant(
    manager: EntityManager,
    tenant: Pick<
      Tenant,
      'name' | 'phone' | 'emergencyContact' | 'importBatchId'
    > & { id?: string },
  ) {
    return manager.getRepository(Tenant).save({
      ...tenant,
      name: nullableText(tenant.name),
      phone: nullableText(tenant.phone),
      emergencyContact: nullableText(tenant.emergencyContact),
      profileStatus: this.profileStatus(tenant.name, tenant.phone),
      managedAt: null,
    });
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
      name: nullableText(contact.name),
      phone: nullableText(contact.phone),
      profileStatus: this.profileStatus(contact.name, contact.phone),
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
    data: Partial<
      Pick<Tenant, 'name' | 'phone' | 'idNumber' | 'emergencyContact' | 'note'>
    >,
  ): Promise<void> {
    await this.tenantsRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(Tenant);
      const tenant = await repository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!tenant) throw new NotFoundException('租客不存在');
      if (data.phone && data.phone !== tenant.phone) {
        const existing = await repository.findOne({
          where: { phone: data.phone },
        });
        if (existing) throw new ConflictException('该手机号的租客已存在');
      }
      const update: Partial<Tenant> = { ...data };
      for (const field of [
        'name',
        'phone',
        'idNumber',
        'emergencyContact',
        'note',
      ] as const)
        if (field in data) update[field] = nullableText(data[field]);
      if (data.name !== undefined || data.phone !== undefined) {
        const status = this.profileStatus(
          data.name === undefined ? tenant.name : data.name,
          data.phone === undefined ? tenant.phone : data.phone,
        );
        if (status !== tenant.profileStatus) update.profileStatus = status;
      }
      await repository.update(id, update);
    });
  }

  /** 删除租客（软删） */
  async remove(id: string): Promise<void> {
    await this.getById(id);
    await this.tenantsRepository.softDelete(id);
  }

  /** 将可见范围与待补录条件应用于每个姓名或电话匹配分支。 */
  private buildListConditions(
    keyword?: string,
    profileStatus?: TenantProfileStatus,
  ) {
    const status = profileStatus === undefined ? {} : { profileStatus };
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

  private profileStatus(name: string | null, phone: string | null) {
    return name?.trim() && phone?.trim()
      ? TenantProfileStatus.COMPLETE
      : TenantProfileStatus.PENDING;
  }
}

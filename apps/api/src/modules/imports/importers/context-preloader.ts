import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { Room } from '../../apartments/entities/room.entity';
import {
  EFFECTIVE_LEASE_STATUSES,
  Lease,
} from '../../leases/entities/lease.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { HistoryImportData } from '../types/history-row.type';
import { ImportContext } from './import-context.model';

@Injectable()
export class ContextPreloader {
  /** 预加载缓存：公寓 / 租客 / 房间 / 已有租约 / 占位租客 */
  async preload(
    manager: EntityManager,
    data: HistoryImportData,
  ): Promise<ImportContext> {
    const context: ImportContext = {
      apartments: await this.loadApartments(manager, data),
      rooms: new Map(),
      roomById: new Map(),
      tenants: await this.loadTenants(manager, data),
      placeholderTenants: new Map(),
      leasesByRoom: new Map(),
      meters: new Map(),
      entries: [],
    };
    await this.loadRooms(manager, data, context);
    await this.loadLeases(manager, context);
    await this.loadPlaceholderTenants(manager, context);
    return context;
  }

  /** 房间存在导入之外的生效租约时拒绝（避免违反唯一部分索引 / 误覆盖线上租约） */
  assertNoForeignEffectiveLease(context: ImportContext): void {
    const importedLeaseIds = new Set(context.entries.map((e) => e.lease.id));
    for (const [roomId, leases] of context.leasesByRoom) {
      const foreign = leases.find(
        (lease) =>
          EFFECTIVE_LEASE_STATUSES.includes(lease.status) &&
          !importedLeaseIds.has(lease.id),
      );
      if (foreign) {
        const room = context.roomById.get(roomId);
        throw new BadRequestException(
          `房间「${room?.roomNo ?? roomId}」已存在生效租约，请先处理后再导入`,
        );
      }
    }
  }

  /** 加载涉及公寓（必须已存在，缺失即拒绝整批） */
  private async loadApartments(
    manager: EntityManager,
    data: HistoryImportData,
  ): Promise<Map<string, Apartment>> {
    const names = [
      ...new Set(data.leases.map((l) => l.apartmentName.toLowerCase())),
    ];
    const apartments = names.length
      ? await manager
          .getRepository(Apartment)
          .createQueryBuilder('a')
          .where('LOWER(a.name) IN (:...names)', { names })
          .getMany()
      : [];
    const map = new Map(apartments.map((a) => [a.name.toLowerCase(), a]));
    for (const name of names) {
      if (!map.has(name)) {
        throw new BadRequestException(
          `公寓「${name}」不存在，请先在系统中创建`,
        );
      }
    }
    return map;
  }

  /** 加载涉及租客；已存在但姓名不一致则拒绝整批 */
  private async loadTenants(
    manager: EntityManager,
    data: HistoryImportData,
  ): Promise<Map<string, Tenant>> {
    const phones = [
      ...new Set(data.leases.map((l) => l.tenantPhone).filter(Boolean)),
    ];
    const tenants = phones.length
      ? await manager
          .getRepository(Tenant)
          .find({ where: { phone: In(phones) } })
      : [];
    const map = new Map(tenants.map((t) => [t.phone, t]));
    const nameByPhone = new Map(
      data.leases
        .filter((l) => l.tenantPhone)
        .map((l) => [l.tenantPhone!, l.tenantName ?? ''] as const),
    );
    for (const tenant of tenants) {
      const expected = nameByPhone.get(tenant.phone);
      if (expected && expected !== tenant.name) {
        throw new BadRequestException(
          `手机号 ${tenant.phone} 已存在租客「${tenant.name}」，与导入姓名「${expected}」不一致`,
        );
      }
    }
    return map;
  }

  /** 加载涉及公寓下的已有房间 */
  private async loadRooms(
    manager: EntityManager,
    data: HistoryImportData,
    context: ImportContext,
  ): Promise<void> {
    const apartmentIds = [...context.apartments.values()].map((a) => a.id);
    const roomNos = [...new Set(data.leases.map((l) => l.roomNo))];
    if (apartmentIds.length === 0 || roomNos.length === 0) return;
    const rooms = await manager.getRepository(Room).find({
      where: { apartmentId: In(apartmentIds), roomNo: In(roomNos) },
    });
    for (const room of rooms) {
      context.rooms.set(`${room.apartmentId}|${room.roomNo}`, room);
      context.roomById.set(room.id, room);
    }
  }

  /** 加载涉及房间的已有租约（任意状态，供幂等键匹配与生效冲突检查） */
  private async loadLeases(
    manager: EntityManager,
    context: ImportContext,
  ): Promise<void> {
    const roomIds = [...context.roomById.keys()];
    if (roomIds.length === 0) return;
    const leases = await manager.getRepository(Lease).find({
      where: { roomId: In(roomIds) },
    });
    for (const lease of leases) {
      const group = context.leasesByRoom.get(lease.roomId) ?? [];
      group.push(lease);
      context.leasesByRoom.set(lease.roomId, group);
    }
  }

  /** 加载本次涉及房间已有租约的占位租客，供缺失租客信息时复用 */
  private async loadPlaceholderTenants(
    manager: EntityManager,
    context: ImportContext,
  ): Promise<void> {
    const roomIds = [...context.roomById.keys()];
    if (roomIds.length === 0) return;
    const tenantIds = [
      ...new Set(
        [...context.leasesByRoom.values()]
          .flat()
          .map((lease) => lease.tenantId),
      ),
    ];
    if (tenantIds.length === 0) return;
    const tenants = await manager.getRepository(Tenant).find({
      where: { id: In(tenantIds), isPlaceholder: true },
    });
    const tenantById = new Map(tenants.map((t) => [t.id, t]));
    for (const leases of context.leasesByRoom.values()) {
      for (const lease of leases) {
        const tenant = tenantById.get(lease.tenantId);
        if (tenant) {
          context.placeholderTenants.set(lease.roomId, tenant);
          break;
        }
      }
    }
  }
}

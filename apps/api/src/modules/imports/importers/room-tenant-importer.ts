import { BadRequestException, Injectable } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { Room, RoomStatus } from '../../apartments/entities/room.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { FeeType, LeaseFee } from '../../leases/entities/lease-fee.entity';
import {
  Lease,
  LeaseStatus,
  RentCycle,
} from '../../leases/entities/lease.entity';
import {
  HistoryImportData,
  HistoryLeaseCommand,
} from '../types/history-row.type';
import { dateKeyOf } from '../validators/history-row.validator';
import { dbDateKey, ImportContext, ImportStats } from './import-context.model';

@Injectable()
export class RoomTenantImporter {
  /** 遍历租约命令：创建房间 / 租客 / 租约（DRAFT），幂等命中则跳过 */
  async importRoomsTenantsLeases(
    manager: EntityManager,
    context: ImportContext,
    data: HistoryImportData,
    stats: ImportStats,
  ): Promise<void> {
    for (const command of data.leases) {
      const room = await this.findOrCreateRoom(
        manager,
        context,
        command,
        stats,
      );
      const tenant = await this.findOrCreateTenant(
        manager,
        context,
        command,
        room,
        stats,
      );
      const existing = this.findExistingLease(
        context,
        room.id,
        tenant.id,
        command,
      );
      if (existing) {
        context.entries.push({ command, lease: existing, isNew: false });
        continue;
      }
      const lease = await this.createLease(manager, room, tenant, command);
      await this.createLeaseFees(manager, lease.id, command);
      context.leasesByRoom.get(room.id)!.push(lease);
      context.entries.push({ command, lease, isNew: true });
      stats.leases += 1;
    }
  }

  /** 房间 upsert：不存在则创建（空置） */
  private async findOrCreateRoom(
    manager: EntityManager,
    context: ImportContext,
    command: HistoryLeaseCommand,
    stats: ImportStats,
  ): Promise<Room> {
    const apartment = context.apartments.get(
      command.apartmentName.toLowerCase(),
    )!;
    const key = `${apartment.id}|${command.roomNo}`;
    let room = context.rooms.get(key);
    if (!room) {
      room = await manager.getRepository(Room).save(
        manager.getRepository(Room).create({
          apartmentId: apartment.id,
          roomNo: command.roomNo,
          layout: '未知',
          status: RoomStatus.VACANT,
        }),
      );
      context.rooms.set(key, room);
      context.roomById.set(room.id, room);
      context.leasesByRoom.set(room.id, []);
      stats.rooms += 1;
    }
    return room;
  }

  /** 租客 upsert：按手机号复用或创建；缺失时按房间复用/创建占位租客 */
  private async findOrCreateTenant(
    manager: EntityManager,
    context: ImportContext,
    command: HistoryLeaseCommand,
    room: Room,
    stats: ImportStats,
  ): Promise<Tenant> {
    if (command.tenantPhone && command.tenantName) {
      let tenant = context.tenants.get(command.tenantPhone);
      if (!tenant) {
        tenant = await manager.getRepository(Tenant).save(
          manager.getRepository(Tenant).create({
            name: command.tenantName,
            phone: command.tenantPhone,
          }),
        );
        context.tenants.set(tenant.phone, tenant);
        stats.tenants += 1;
      }
      return tenant;
    }

    let tenant = context.placeholderTenants.get(room.id);
    if (!tenant) {
      const phone = await this.nextPlaceholderPhone(manager);
      tenant = await manager.getRepository(Tenant).save(
        manager.getRepository(Tenant).create({
          name: this.placeholderTenantName(context, room),
          phone,
          isPlaceholder: true,
        }),
      );
      context.placeholderTenants.set(room.id, tenant);
      stats.tenants += 1;
    }
    return tenant;
  }

  /** 占位租客姓名 */
  private placeholderTenantName(context: ImportContext, room: Room): string {
    const apartment =
      [...context.apartments.values()].find((a) => a.id === room.apartmentId)
        ?.name ?? '';
    return `待补录-${apartment}-${room.roomNo}`;
  }

  /** 生成下一个占位手机号：1990000 + 4 位自增序列 */
  private async nextPlaceholderPhone(manager: EntityManager): Promise<string> {
    const result = await manager
      .getRepository(Tenant)
      .createQueryBuilder('t')
      .select('MAX(CAST(SUBSTRING(t.phone FROM 8) AS INTEGER))', 'max')
      .where('t.phone LIKE :prefix', { prefix: '1990000%' })
      .getRawOne<{ max: string | null }>();
    const max = parseInt(result?.max ?? '0', 10) || 0;
    const next = max + 1;
    if (next > 9999) {
      throw new BadRequestException('占位租客数量已达上限，请补充真实租客信息');
    }
    return `1990000${String(next).padStart(4, '0')}`;
  }

  /** 幂等键匹配：roomId + tenantId + startDate（日历日） */
  private findExistingLease(
    context: ImportContext,
    roomId: string,
    tenantId: string,
    command: HistoryLeaseCommand,
  ): Lease | undefined {
    return (context.leasesByRoom.get(roomId) ?? []).find(
      (lease) =>
        lease.tenantId === tenantId &&
        dbDateKey(lease.startDate) === dateKeyOf(command.startDate),
    );
  }

  /** 创建租约（先 DRAFT，账单生成阶段再置生效） */
  private async createLease(
    manager: EntityManager,
    room: Room,
    tenant: Tenant,
    command: HistoryLeaseCommand,
  ): Promise<Lease> {
    return manager.getRepository(Lease).save(
      manager.getRepository(Lease).create({
        roomId: room.id,
        tenantId: tenant.id,
        startDate: command.startDate,
        endDate: command.endDate,
        rentAmount: command.rentAmount,
        rentCycle: RentCycle.MONTHLY,
        depositAmount: command.depositAmount,
        keyDepositAmount: command.keyDepositAmount,
        waterUnitPrice: command.waterUnitPrice,
        powerUnitPrice: command.powerUnitPrice,
        note: command.note ?? null,
        status: LeaseStatus.DRAFT,
        autoRenew: true,
      }),
    );
  }

  /** 写租约附加费用（金额 > 0 才写，name 用中文列名） */
  private async createLeaseFees(
    manager: EntityManager,
    leaseId: string,
    command: HistoryLeaseCommand,
  ): Promise<void> {
    const fees: Array<[FeeType, string, number]> = [
      [FeeType.MANAGEMENT, '管理费', command.managementFee],
      [FeeType.SANITATION, '卫生费', command.sanitationFee],
      [FeeType.NETWORK, '网费', command.networkFee],
    ];
    const rows = fees
      .filter(([, , amount]) => amount > 0)
      .map(([type, name, amount]) =>
        manager.getRepository(LeaseFee).create({ leaseId, type, name, amount }),
      );
    if (rows.length > 0) {
      await manager.getRepository(LeaseFee).save(rows);
    }
  }
}

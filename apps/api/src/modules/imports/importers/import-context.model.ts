import dayjs from 'dayjs';
import { Apartment } from '../../apartments/entities/apartment.entity';
import { Meter } from '../../apartments/entities/meter.entity';
import { Room } from '../../apartments/entities/room.entity';
import { Lease } from '../../leases/entities/lease.entity';
import { Tenant } from '../../tenants/entities/tenant.entity';
import { HistoryLeaseCommand } from '../types/history-row.type';

/** 实体创建统计 */
export interface ImportStats {
  [key: string]: number;
  rooms: number;
  tenants: number;
  leases: number;
  deposits: number;
  meters: number;
  meterReadings: number;
  bills: number;
  payments: number;
}

/** 租约条目：导入命令 + 落库租约（isNew=false 表示幂等命中、本次跳过建账） */
export interface LeaseEntry {
  command: HistoryLeaseCommand;
  lease: Lease;
  isNew: boolean;
}

/** 导入上下文：预加载缓存 */
export interface ImportContext {
  /** lower(公寓名) → 公寓 */
  apartments: Map<string, Apartment>;
  /** `${apartmentId}|${roomNo}` → 房间 */
  rooms: Map<string, Room>;
  /** roomId → 房间 */
  roomById: Map<string, Room>;
  /** 手机号 → 租客 */
  tenants: Map<string, Tenant>;
  /** roomId → 占位租客（缺失租客信息时复用） */
  placeholderTenants: Map<string, Tenant>;
  /** roomId → 该房间全部租约（含本次新建） */
  leasesByRoom: Map<string, Lease[]>;
  /** `${roomId}|${type}` → 表计 */
  meters: Map<string, Meter>;
  /** 按文件顺序的租约条目 */
  entries: LeaseEntry[];
}

/** 数据库 date 列读回后为本地零点，按本地日历还原为 YYYY-MM-DD */
export const dbDateKey = (date: Date): string =>
  dayjs(date).format('YYYY-MM-DD');

/** 空统计（全部计数为 0） */
export const emptyStats = (): ImportStats => ({
  rooms: 0,
  tenants: 0,
  leases: 0,
  deposits: 0,
  meters: 0,
  meterReadings: 0,
  bills: 0,
  payments: 0,
});

import { ApartmentStatus } from '../apartments/entities/apartment.entity';
import { RoomStatus, type Room } from '../apartments/entities/room.entity';
import type { Lease } from '../leases/entities/lease.entity';
import type { Tenant } from '../tenants/entities/tenant.entity';

/** 列表与发布共用的完整阻塞原因；发布时仍在锁定数据后重新检查。 */
export function getPublishBlockers(
  lease: Pick<Lease, 'importHandover'> & {
    tenant?: Tenant | null;
    room?: Room | null;
  },
  unverifiedBillCount: number,
): string[] {
  const state = lease.importHandover;
  if (!state) return ['缺少导入信息'];
  if (state.managementStatus === 'MANAGED') return [];
  const blockers: string[] = [];
  if (!lease.tenant || lease.tenant.isPlaceholder)
    blockers.push('补齐真实租客姓名和手机号');
  if (unverifiedBillCount)
    blockers.push(`核实 ${unverifiedBillCount} 笔账单期初已收`);
  if (state.occupancy === '待核实') blockers.push('核实居住情况');
  if (state.occupancy !== '在住') return blockers;
  if (state.termType === '待核实') blockers.push('核实合同期限');
  if (!state.rentFrom) blockers.push('确认首个新租金账期');
  for (const [prefix, label] of [
    ['water', '水'],
    ['power', '电'],
  ] as const) {
    if (!state[`${prefix}BillingMode`]) blockers.push(`确认${label}费计费方式`);
    else if (
      state[`${prefix}BillingMode`] === 'METERED' &&
      !state[`${prefix}ReadingId`]
    )
      blockers.push(`补齐${label}表起算读数`);
  }
  if (!state.depositKnown) blockers.push('核实房租押金余额');
  if (!state.keyDepositKnown) blockers.push('核实钥匙押金余额');
  if (!lease.room) blockers.push('房间不存在');
  else {
    if (lease.room.status !== RoomStatus.VACANT)
      blockers.push('房间已被其他经营数据占用');
    if (lease.room.apartment?.status !== ApartmentStatus.DELIVERED)
      blockers.push('公寓尚未交付或已停止经营');
  }
  return blockers;
}

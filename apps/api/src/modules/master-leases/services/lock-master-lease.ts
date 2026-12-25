import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';
import { businessToday, dateKeyOf } from '../../../common/utils/date.util';
import {
  MasterLease,
  MasterLeaseStatus,
} from '../entities/master-lease.entity';

/** 等待合同锁后另起读语句，确保当前经营关系反映并发续签或退出的提交结果。 */
export async function lockMasterLease(manager: EntityManager, id: string) {
  const repo = manager.getRepository(MasterLease);
  const locked = await repo.findOne({
    where: { id },
    select: { id: true },
    lock: { mode: 'pessimistic_write' },
  });
  if (!locked) throw new NotFoundException('承包合同不存在');
  const contract = await repo.findOne({ where: { id } });
  if (!contract) throw new NotFoundException('承包合同不存在');
  return contract;
}

/** 新签、换入共用租务资格检查，调用方事务持锁到租约与账务一并提交。 */
export async function lockRentableMasterLease(
  manager: EntityManager,
  id: string,
) {
  const contract = await lockMasterLease(manager, id);
  if (
    contract.status !== MasterLeaseStatus.ACTIVE ||
    contract.performanceStatus !== 'OPERATING' ||
    contract.exitMethod ||
    dateKeyOf(contract.endDate) < businessToday()
  )
    throw new BadRequestException(
      '承包合同未接管、已过期或正在退出，无法新增出租',
    );
  return contract;
}

/** 只取锁定的主行，保留缺失结果，由各用例决定报错或跳过。 */
export function lockMasterLeaseRow(manager: EntityManager, id: string) {
  return manager
    .getRepository(MasterLease)
    .findOne({ where: { id }, lock: { mode: 'pessimistic_write' } });
}

export function holdMasterLeaseForRead(manager: EntityManager, id: string) {
  return manager.findOneOrFail(MasterLease, {
    where: { id },
    select: { id: true },
    lock: { mode: 'pessimistic_read' },
  });
}

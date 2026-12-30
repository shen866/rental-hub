import { exitImpact } from './exit-impact';
import { LeaseLifecycleService } from '../../leases';
import { MasterLeaseLifecycleService } from './master-lease-lifecycle.service';
import { lockMasterLease } from './lock-master-lease';
import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { RoomLifecycleService } from '../../rental-properties';
import { MasterLease } from '../entities/master-lease.entity';

@Injectable()
export class ApartmentManagementService {
  constructor(
    private readonly db: DataSource,
    private readonly leases: LeaseLifecycleService,
    private readonly lifecycle: MasterLeaseLifecycleService,
    private readonly rooms: RoomLifecycleService,
  ) {}

  /** 首签或续签在同一事务切换当前合同。连续经营直接承接旧约已交付的经营权。 */
  async register(manager: EntityManager, contract: MasterLease) {
    await manager.query(
      'SELECT id FROM apartments WHERE id=$1 FOR NO KEY UPDATE',
      [contract.apartmentId],
    );
    const [previous] = await manager.query<
      {
        deliveredAt: Date | null;
        exitMethod: string | null;
        status: string;
      }[]
    >(
      `SELECT m."deliveredAt",m."exitMethod",m.status FROM apartment_management r
       JOIN master_leases m ON m.id=r."currentMasterLeaseId" WHERE r."apartmentId"=$1 FOR UPDATE OF m`,
      [contract.apartmentId],
    );
    if (previous && (previous.status !== 'EXPIRED' || previous.exitMethod))
      throw new ConflictException('公寓当前合同尚未到期或正在办理退出');
    await manager.query(
      `INSERT INTO apartment_management ("apartmentId","currentMasterLeaseId") VALUES ($1,$2)
      ON CONFLICT ("apartmentId") DO UPDATE SET "currentMasterLeaseId"=EXCLUDED."currentMasterLeaseId"`,
      [contract.apartmentId, contract.id],
    );
    if (previous?.deliveredAt && !contract.takenOverAt) {
      await manager
        .getRepository(MasterLease)
        .update(contract.id, { takenOverAt: new Date() });
    }
    if (previous?.deliveredAt || contract.takenOverAt)
      await this.rooms.activateRooms(manager, contract.apartmentId);
  }

  /** 确认实际接管并启用房间，重复确认保留首次接管时间。 */
  async takeOver(id: string) {
    return this.db.transaction(async (manager) => {
      const contract = await this.lockCurrent(manager, id);
      if (contract.takenOverAt) return;
      if (contract.exitMethod)
        throw new ConflictException('退出办理中，无法确认接管');
      await manager
        .getRepository(MasterLease)
        .update(id, { takenOverAt: new Date() });
      await this.rooms.activateRooms(manager, contract.apartmentId);
    });
  }

  async previewExit(id: string) {
    return this.db.transaction(async (manager) => {
      const m = await this.lockCurrent(manager, id);
      return exitImpact(manager, m.apartmentId, id);
    });
  }
  /** 锁住当前合同，在同一事务内结束经营、解约并登记退出收支。 */
  async exit(
    id: string,
    exitedAt: Date,
    income: number,
    expense: number,
    previewToken: string,
  ) {
    await this.db.transaction(async (manager) => {
      const contract = await lockMasterLease(manager, id);
      if (
        contract.exitIncome != null &&
        contract.terminatedAt?.getTime() === exitedAt.getTime() &&
        Number(contract.exitIncome) === income &&
        Number(contract.exitExpense) === expense
      )
        return;
      if (contract.performanceStatus === 'ENDED')
        throw new ConflictException('合同已结束');
      if (exitedAt.getTime() > Date.now())
        throw new BadRequestException('退出时间不能晚于当前时间');
      await manager.query(
        'SELECT 1 FROM apartment_access WHERE "apartmentId"=$1 FOR UPDATE',
        [contract.apartmentId],
      );
      if (
        (await exitImpact(manager, contract.apartmentId, id)).token !==
        previewToken
      )
        throw new ConflictException('退出影响已变化，请重新核对');
      await this.leases.terminateForApartmentExit(
        manager,
        contract.apartmentId,
        exitedAt,
      );
      await manager.query(
        'UPDATE apartment_management SET "lastEndedMasterLeaseId"="currentMasterLeaseId","currentMasterLeaseId"=NULL WHERE "currentMasterLeaseId"=$1',
        [id],
      );
      await manager.getRepository(MasterLease).update(id, {
        exitMethod: null,
        exitIncome: income,
        exitExpense: expense,
      });
      await this.lifecycle.completeTermination(manager, id, exitedAt);
      await this.rooms.exitRooms(manager, contract.apartmentId);
    });
  }

  /** 撤回退房时只恢复空闲的经营关系，保留当初是否已确认接管。 */
  async restore(manager: EntityManager, contract: MasterLease) {
    const rows = await manager.query<{ id: string }[]>(
      `WITH restored AS (
      UPDATE apartment_management SET "currentMasterLeaseId"=$1 WHERE "apartmentId"=$2 AND "currentMasterLeaseId" IS NULL AND "lastEndedMasterLeaseId"=$1
      RETURNING "apartmentId" AS id) SELECT id FROM restored`,
      [contract.id, contract.apartmentId],
    );
    if (!rows.length)
      throw new ConflictException('公寓已由新合同接管，不能恢复历史合同');
    await manager
      .getRepository(MasterLease)
      .update(contract.id, { exitMethod: null });
    if (contract.takenOverAt)
      await this.rooms.restoreExitedRooms(manager, contract.apartmentId);
    else await this.rooms.restorePreparingRooms(manager, contract.apartmentId);
  }

  private async lockCurrent(manager: EntityManager, id: string) {
    const contract = await lockMasterLease(manager, id);
    if (contract.performanceStatus === 'ENDED')
      throw new BadRequestException('只能办理当前承包合同');
    return contract;
  }
}

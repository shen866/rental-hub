import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MemberQueryService } from '../../identity';
import { DataSource } from 'typeorm';
import { businessToday, dateKeyOf } from '../../../common/utils/date.util';
import { Lease } from '../entities/lease.entity';
import { isImportedLeaseManaged } from '../entities/import-handover';
import type { MoveInDto } from '../dto/move-in.dto';

@Injectable()
export class MoveInService {
  constructor(
    private readonly db: DataSource,
    private readonly members: MemberQueryService,
  ) {}
  async list(id: string) {
    const moves = await this.db.query<MoveInDto[]>(
      'SELECT m.note,m."receivedAt",m."operatorId" FROM lease_move_ins m JOIN leases l ON l.id=m."leaseId" WHERE m."leaseId"=$1 AND l."deletedAt" IS NULL',
      [id],
    );
    const names = await this.members.names(
      this.db.manager,
      moves.map((m) => m.operatorId),
    );
    return moves.map((m) => ({ ...m, operatorName: names.get(m.operatorId) }));
  }
  /** 锁内复核起租与占房，交接只记录事实，不二次出账或改变收款。 */
  record(id: string, note: string, operator: string) {
    return this.db.transaction(async (manager) => {
      const lease = await manager.findOne(Lease, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!lease) throw new NotFoundException('租约不存在');
      if (
        !lease.occupiesRoom ||
        lease.legacyStage ||
        !isImportedLeaseManaged(lease.importHandover) ||
        dateKeyOf(lease.startDate) > businessToday()
      )
        throw new ConflictException('仅已起租且仍占房的租约可办理入住交接');
      const rows = await manager.query<MoveInDto[]>(
        'INSERT INTO lease_move_ins ("leaseId",note,"operatorId") VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING note,"receivedAt","operatorId"',
        [id, note.trim(), operator],
      );
      if (!rows.length) throw new ConflictException('已完成交接，请刷新查看');
      return rows[0];
    });
  }
}

import { businessToday, startOfDay } from '../../common/utils/date.util';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { resolvePagination } from '../../common/utils/paginate';
import { RoomStateService } from '../rental-properties';
import type { User } from '../identity/entities/user.entity';
import type {
  VisitDto,
  VisitInputDto,
  UpdateVisitDto,
  VisitQueryDto,
} from './dto/visit.dto';

@Injectable()
export class VisitsService {
  constructor(
    private readonly db: DataSource,
    private readonly states: RoomStateService,
  ) {}
  /** 未结束的预约排在前面，关闭后仍能回查原跟进记录。 */
  list(query: VisitQueryDto) {
    const { skip, take } = resolvePagination(query.page, query.pageSize);
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const source =
        'FROM leasing_visits v JOIN rooms r ON r.id=v."roomId" WHERE r."deletedAt" IS NULL AND ($1::uuid IS NULL OR v."roomId"=$1)';
      const args = [query.roomId ?? null];
      const [{ total }] = await manager.query<{ total: number }[]>(
        'SELECT count(*)::int AS total ' + source,
        args,
      );
      const items = await manager.query<VisitDto[]>(
        `SELECT v.id,v."contactName",v.phone,v.note,v."roomId",v."startsAt",v."closedAt",v.version,r."roomNo" ${source} ORDER BY v."closedAt" IS NOT NULL,v."startsAt",v.id LIMIT $2 OFFSET $3`,
        [...args, take, skip],
      );
      return { items, total };
    });
  }
  /** 只约定带看时刻，不写房间占用。已成租后仍可补记反馈或结束带看。 */
  async save(
    input: VisitInputDto,
    user: User,
    change?: { id: string; dto: UpdateVisitDto },
  ) {
    const time = new Date(input.startsAt);
    const closing = change?.dto.closed ?? false;
    const existing = change
      ? (
          await this.db.query<{ startsAt: Date }[]>(
            'SELECT "startsAt" FROM leasing_visits WHERE id=$1 AND "roomId"=$2 AND "closedAt" IS NULL',
            [change.id, input.roomId],
          )
        )[0]
      : undefined;
    if (change && !existing) throw new NotFoundException('带看已结束或不存在');
    if (!closing && existing?.startsAt.getTime() !== time.getTime()) {
      if (time.getTime() < Date.now())
        throw new BadRequestException('请选择未来的带看时间');
      const { items } = await this.states.list(
        { roomId: input.roomId },
        user.role?.permissions ?? [],
      );
      const day = items[0]?.days[0];
      const today = businessToday();
      const expiring =
        day?.occupancy === 'OCCUPIED' &&
        day.endDate &&
        day.endDate >= today &&
        day.endDate <= startOfDay(today).add(7, 'day').format('YYYY-MM-DD');
      if (
        !day ||
        day.operation !== 'OPERATING' ||
        day.maintenance !== 'NONE' ||
        day.booking !== 'NONE' ||
        (day.signing !== 'DIRECT' &&
          !expiring &&
          !['CHECKOUT', 'TRANSFER_OUT', 'HANDOVER'].includes(day.plan))
      )
        throw new ConflictException('房态已变化，请重新选择可带看房间');
    }
    const args = [
      input.roomId,
      input.contactName.trim(),
      input.phone,
      time,
      input.note.trim(),
      user.id,
    ];
    try {
      const rows = change
        ? await this.db
            .query<[{ id: string }[], number]>(
              `UPDATE leasing_visits SET "contactName"=$2,phone=$3,"startsAt"=$4,note=$5,"operatorId"=$6,version=version+1,"closedAt"=CASE WHEN $7 THEN now() END WHERE id=$8 AND version=$9 AND "roomId"=$1 AND "closedAt" IS NULL RETURNING id`,
              [...args, closing, change.id, change.dto.version],
            )
            .then(([items]) => items)
        : await this.db.query<{ id: string }[]>(
            `INSERT INTO leasing_visits ("roomId","contactName",phone,"startsAt",note,"operatorId") VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`,
            args,
          );
      if (!rows.length) throw new ConflictException('带看已被修改，请刷新');
      return { success: true };
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === '23505')
        throw new ConflictException('该房间同一时间已有带看，请调整时间');
      throw error;
    }
  }
}

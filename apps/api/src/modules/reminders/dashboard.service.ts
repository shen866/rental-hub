import {
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { businessContext } from '../../shared/database/business-context';
import { ApartmentSessionService } from '../identity';
import { hasPermission, PERMISSIONS } from '../identity/permissions.constants';
import { User } from '../identity/entities/user.entity';
import { BillsService, MeterReadingsService, StatementView } from '../bills';
import { Lease } from '../leases/entities/lease.entity';
import { Room, RoomStatus } from '../apartments/entities/room.entity';
import type {
  CardSummaryDto,
  DashboardQueryDto,
  LeaseCountDto,
  RoomCountDto,
} from './dashboard.dto';

const readingWindowDays = 5;

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);
  constructor(
    private readonly db: DataSource,
    private readonly sessions: ApartmentSessionService,
    private readonly bills: BillsService,
    private readonly meters: MeterReadingsService,
  ) {}

  /** 每次只绑定一套公寓，查询期间若撤权，整张卡片都不再返回。 */
  async cards(user: User, ids: string[]) {
    const scopes = await this.sessions.summaryScopes(user, ids);
    const result: CardSummaryDto[] = [];
    for (const { context, membershipId, apartmentId, permissions } of scopes) {
      const card: CardSummaryDto = {
        membershipId,
        apartmentId,
        canViewLedger: hasPermission(permissions, PERMISSIONS.LEDGER_VIEW),
        unavailable: [],
      };
      try {
        await businessContext.run(context, () =>
          this.populate(card, permissions),
        );
        result.push(card);
      } catch (error) {
        if (
          !(error instanceof HttpException) ||
          ![401, 403, 404].includes(error.getStatus())
        )
          throw error;
      }
    }
    return result;
  }

  /** 独立公寓只使用已授权的会话范围，单组织必须指定一套公寓。 */
  async summary(
    permissions: string[],
    { apartmentId, billingMonth }: DashboardQueryDto,
  ) {
    if (process.env.APARTMENT_MODE === 'true') {
      if (!businessContext.getStore()?.membershipId || apartmentId)
        throw new NotFoundException();
    } else if (!apartmentId) throw new NotFoundException();
    const [rooms, leases, statements] = await Promise.all([
      hasPermission(permissions, PERMISSIONS.ROOM_VIEW)
        ? this.rooms(apartmentId)
        : undefined,
      hasPermission(permissions, PERMISSIONS.LEASE_VIEW)
        ? this.leases(apartmentId)
        : undefined,
      hasPermission(permissions, PERMISSIONS.BILL_VIEW)
        ? this.bills.statementSummary(billingMonth, apartmentId)
        : undefined,
    ]);
    return { rooms, leases, statements };
  }

  /** 分项失败不影响同卡其余入口，鉴权失败交给外层丢弃整卡。 */
  private async populate(card: CardSummaryDto, permissions: string[]) {
    const read = async (key: string, load: () => Promise<void>) => {
      try {
        await load();
      } catch (error) {
        if (error instanceof HttpException) throw error;
        this.logger.error(
          '公寓摘要读取失败 ' + key,
          error instanceof Error ? error.stack : undefined,
        );
        card.unavailable.push(key);
      }
    };
    if (hasPermission(permissions, PERMISSIONS.ROOM_VIEW))
      await read('rooms', async () => {
        const rooms = await this.rooms();
        card.rooms = rooms.reduce((n, row) => n + row.count, 0);
        card.vacant =
          rooms.find((row) => row.status === RoomStatus.VACANT)?.count ?? 0;
      });
    if (hasPermission(permissions, PERMISSIONS.LEASE_VIEW))
      await read('leases', async () => {
        card.plannedCheckouts = (await this.leases()).reduce(
          (n, row) => n + row.planned,
          0,
        );
      });
    if (hasPermission(permissions, PERMISSIONS.BILL_VIEW)) {
      await read('bills', async () => {
        const totals = await this.bills.statementSummary();
        const due = totals.find(
          (row) => row.view === StatementView.COLLECTIBLE,
        )!;
        card.collectibleCount = due.count;
        card.collectibleAmount = due.amount;
      });
      await read('readings', async () => {
        card.readingTasks = (
          await this.meters.listTasks({ upcomingDays: readingWindowDays })
        ).total;
      });
    }
  }

  /** 仅统计已纳入管理的房间，范围与房间列表一致。 */
  private rooms(apartmentId?: string) {
    const query = this.db
      .getRepository(Room)
      .createQueryBuilder('room')
      .select('room.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .where('(room."importBatchId" IS NULL OR room."managedAt" IS NOT NULL)')
      .groupBy('room.status');
    if (apartmentId)
      query.andWhere('room."apartmentId" = :apartmentId', { apartmentId });
    return query.getRawMany<RoomCountDto>();
  }

  /** 合同状态互斥，履约计划仅统计仍占用房间的租约。 */
  private leases(apartmentId?: string) {
    const query = this.db
      .getRepository(Lease)
      .createQueryBuilder('lease')
      .select('lease.status', 'status')
      .addSelect('COUNT(*)::int', 'count')
      .addSelect(
        'COUNT(*) FILTER (WHERE lease."occupiesRoom")::int',
        'occupied',
      )
      .addSelect(
        'COUNT(*) FILTER (WHERE lease."occupiesRoom" AND EXISTS (SELECT FROM lease_checkout_plans p WHERE p."leaseId"=lease.id))::int',
        'planned',
      )
      .addSelect(
        'COUNT(*) FILTER (WHERE lease."occupiesRoom" AND EXISTS (SELECT FROM lease_transfer_plans p WHERE p."leaseId"=lease.id))::int',
        'transfers',
      )
      .where(
        `NOT EXISTS (SELECT FROM lease_import_handovers h WHERE h."leaseId"=lease.id AND h."managementStatus" IS DISTINCT FROM 'MANAGED')`,
      )
      .groupBy('lease.status');
    if (apartmentId)
      query
        .innerJoin('lease.room', 'room')
        .andWhere('room."apartmentId" = :apartmentId', { apartmentId });
    return query.getRawMany<LeaseCountDto>();
  }
}

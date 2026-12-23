import { BadRequestException, Injectable } from '@nestjs/common';
import { Apartment } from '../apartments/entities/apartment.entity';
import { addMoney } from '../../common/utils/money.util';
import { RoomStateService } from '../rental-properties';
import { LeaseQueryService } from '../leases';
import { StatementDataService, StatementView } from '../bills';
import { hasPermission, PERMISSIONS } from '../identity/permissions.constants';
import type { User } from '../identity/entities/user.entity';
import type {
  WorkspaceSummaryDto,
  WorkspaceSummaryQueryDto,
  WorkspaceRoomsDto,
  WorkspaceRoomsQueryDto,
  WorkspaceLeasesDto,
  WorkspaceLeasesQueryDto,
  WorkspaceStatementsDto,
  WorkspaceStatementsQueryDto,
} from './workspace.dto';
import { WorkspaceReader } from './workspace-reader.service';
import { apartmentWindow, mergePage } from './workspace-page';

const { ROOM_VIEW, LEASE_VIEW, BILL_VIEW } = PERMISSIONS;

@Injectable()
export class WorkspaceService {
  constructor(
    private readonly reader: WorkspaceReader,
    private readonly roomStates: RoomStateService,
    private readonly leaseData: LeaseQueryService,
    private readonly statementData: StatementDataService,
  ) {}

  /** 同栋指标共享事务快照，金额只累加有账单权限且完整读取成功的公寓。 */
  async summary(
    user: User,
    query: WorkspaceSummaryQueryDto,
  ): Promise<WorkspaceSummaryDto> {
    const { coverage, success } = await this.reader.read(
      user,
      query,
      'summary',
      [ROOM_VIEW, LEASE_VIEW, BILL_VIEW],
      async ({ apartmentId, manager, window, permissions, today }) => {
        const profile = hasPermission(permissions, PERMISSIONS.APARTMENT_VIEW)
          ? await manager.getRepository(Apartment).findOneOrFail({
              where: { id: apartmentId },
              select: { address: true, status: true },
            })
          : undefined;
        const rooms = hasPermission(permissions, ROOM_VIEW)
          ? await this.roomStates.summary(manager, window.keyword, today)
          : undefined;
        const leases = hasPermission(permissions, LEASE_VIEW)
          ? await this.leaseData.window(manager, window, today, 'OCCUPIED')
          : undefined;
        const bills = hasPermission(permissions, BILL_VIEW)
          ? await this.statementData.window(
              manager,
              window,
              query.billingMonth,
              StatementView.COLLECTIBLE,
            )
          : undefined;
        return {
          profile,
          occupiedRooms: rooms?.occupied,
          rooms: rooms?.total,
          vacant: rooms?.vacant,
          occupiedLeases: leases?.total,
          expiring: leases?.expiring,
          plannedCheckouts: leases?.planned,
          collectibleCount: bills?.total,
          collectibleAmount: bills?.collectibleAmount,
        };
      },
    );
    const apartments = success.map(
      ({ label, result: { profile, ...result } }) => ({
        ...label,
        address: profile?.address,
        status: profile?.status,
        ...result,
      }),
    );
    const sum = (
      key: Exclude<keyof (typeof success)[number]['result'], 'profile'>,
    ) => apartments.reduce((n, a) => n + (a[key] ?? 0), 0);
    return {
      ...coverage,
      apartments,
      rooms: sum('rooms'),
      occupiedRooms: sum('occupiedRooms'),
      vacant: sum('vacant'),
      occupiedLeases: sum('occupiedLeases'),
      expiring: sum('expiring'),
      plannedCheckouts: sum('plannedCheckouts'),
      collectibleCount: sum('collectibleCount'),
      collectibleAmount: addMoney(
        ...apartments.map((a) => a.collectibleAmount ?? 0),
      ),
      roomScopeCount: apartments.filter((a) => a.rooms !== undefined).length,
      leaseScopeCount: apartments.filter((a) => a.occupiedLeases !== undefined)
        .length,
      billScopeCount: apartments.filter((a) => a.collectibleCount !== undefined)
        .length,
    };
  }

  /** 返回当日六维房态与相同范围下的空置数。 */
  async rooms(
    user: User,
    query: WorkspaceRoomsQueryDto,
  ): Promise<WorkspaceRoomsDto> {
    const data = await this.reader.read(
      user,
      query,
      'rooms',
      ROOM_VIEW,
      ({ manager, window, permissions, today }) =>
        this.roomStates.window(
          manager,
          window,
          permissions,
          today,
          query.vacantOnly ?? false,
        ),
    );
    return {
      ...mergePage(data),
      vacant: data.success.reduce((n, s) => n + s.result.vacant, 0),
    };
  }

  /** 近期到期与已预约退房分开计数，不从截止日推断退房。 */
  async leases(
    user: User,
    query: WorkspaceLeasesQueryDto,
  ): Promise<WorkspaceLeasesDto> {
    const ledger = ['DEPOSITS', 'HELD', 'RETURNED', 'UNCHARGED'].includes(
      query.view ?? '',
    );
    const data = await this.reader.read(
      user,
      query,
      'leases',
      LEASE_VIEW,
      ({ manager, window, today, permissions, apartmentName }) =>
        this.leaseData.window(
          manager,
          apartmentWindow(window, apartmentName),
          today,
          query.view ?? 'OCCUPIED',
          ledger && hasPermission(permissions, PERMISSIONS.DEPOSIT_VIEW),
        ),
    );
    return {
      ...mergePage(data),
      expiringSoon: data.success.reduce((n, s) => n + s.result.expiringSoon, 0),
      ...(ledger
        ? {
            roomTotal: addMoney(
              ...data.success.map((s) => s.result.roomTotal ?? 0),
            ),
            keyTotal: addMoney(
              ...data.success.map((s) => s.result.keyTotal ?? 0),
            ),
          }
        : {}),
      expiring: data.success.reduce((n, s) => n + s.result.expiring, 0),
      plannedCheckouts: data.success.reduce((n, s) => n + s.result.planned, 0),
    };
  }

  /** 默认只看待收，整单待收和应退分列，筛选合计不随游标变化。 */
  async statements(
    user: User,
    query: WorkspaceStatementsQueryDto,
  ): Promise<WorkspaceStatementsDto> {
    if (query.from && query.to && query.from > query.to)
      throw new BadRequestException('起始日期不能晚于截止日期');
    const view =
      query.view === 'ALL'
        ? undefined
        : (query.view ?? StatementView.COLLECTIBLE);
    const data = await this.reader.read(
      user,
      query,
      'statements',
      BILL_VIEW,
      ({ manager, window, apartmentName, today }) =>
        this.statementData.window(
          manager,
          apartmentWindow(window, apartmentName),
          query.billingMonth,
          view,
          {
            from: query.from,
            to: query.to,
            kind: query.kind,
            leaseId: query.leaseId,
            today,
          },
        ),
    );
    return {
      ...mergePage(data),
      collectibleAmount: addMoney(
        ...data.success.map((s) => s.result.collectibleAmount),
      ),
      refundAmount: addMoney(...data.success.map((s) => s.result.refundAmount)),
    };
  }
}

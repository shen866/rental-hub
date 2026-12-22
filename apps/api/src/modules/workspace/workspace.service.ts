import { Apartment } from '../apartments/entities/apartment.entity';
import {
  ConflictException,
  BadRequestException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { businessContext } from '../../shared/database/business-context';
import { businessToday } from '../../common/utils/date.util';
import { addMoney } from '../../common/utils/money.util';
import type { QueryWindow } from '../../common/utils/query-window';
import {
  OperatingScopeService,
  type OperatingPermission,
} from '../operating-scope';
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
  WorkspacePageQueryDto,
} from './workspace.dto';
import { workspaceCursor } from './workspace-cursor';

type Scope = Awaited<
  ReturnType<OperatingScopeService['resolve']>
>['scopes'][number];
type ReadContext = {
  apartmentName: string;
  apartmentId: string;
  manager: EntityManager;
  permissions: string[];
  window: QueryWindow;
  today: string;
};
const { ROOM_VIEW, LEASE_VIEW, BILL_VIEW } = PERMISSIONS;
const concurrency = 3;

@Injectable()
export class WorkspaceService {
  private readonly logger = new Logger(WorkspaceService.name);
  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly operating: OperatingScopeService,
    private readonly roomStates: RoomStateService,
    private readonly leaseData: LeaseQueryService,
    private readonly statementData: StatementDataService,
  ) {}

  /** 同栋指标共享事务快照，金额只累加有账单权限且完整读取成功的公寓。 */
  async summary(
    user: User,
    query: WorkspaceSummaryQueryDto,
  ): Promise<WorkspaceSummaryDto> {
    const { coverage, success } = await this.read(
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
    const data = await this.read(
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
    const data = await this.read(
      user,
      query,
      'leases',
      LEASE_VIEW,
      ({ manager, window, today, permissions, apartmentName }) =>
        this.leaseData.window(
          manager,
          window.keyword &&
            apartmentName.toLowerCase().includes(window.keyword.toLowerCase())
            ? { ...window, keyword: undefined }
            : window,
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
    const data = await this.read(
      user,
      query,
      'statements',
      BILL_VIEW,
      ({ manager, window, apartmentName, today }) =>
        this.statementData.window(
          manager,
          window.keyword &&
            apartmentName.toLowerCase().includes(window.keyword.toLowerCase())
            ? { ...window, keyword: undefined }
            : window,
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

  /** 每次翻页重算权限并校验游标。分批使用受限连接，不在同一事务中切换公寓。 */
  private async read<T>(
    user: User,
    query: WorkspacePageQueryDto,
    kind: string,
    required: OperatingPermission | OperatingPermission[],
    load: (ctx: ReadContext) => Promise<T>,
  ) {
    const { cursor, limit = 20, ...filters } = query;
    const today = businessToday();
    const { scopes, groupVersion } = await this.operating
      .resolve(user, query, required)
      .catch((error: unknown) => {
        if (
          cursor &&
          error instanceof HttpException &&
          [403, 404].includes(error.getStatus())
        )
          throw new ConflictException('经营范围已变化，请重新查询');
        throw error;
      });
    const identity = JSON.stringify([
      kind,
      user.id,
      user.sessionVersion,
      today,
      groupVersion,
      Object.entries(filters).sort(([a], [b]) => a.localeCompare(b)),
      scopes.map((s) => [
        s.apartmentId,
        s.membershipId,
        s.accessVersion,
        s.memberVersion,
        s.permissions,
      ]),
    ]);
    const codec = workspaceCursor(
      this.config.getOrThrow<string>('app.jwtSecret'),
      identity,
    );
    const window = {
      after: codec.decode(cursor),
      take: kind === 'summary' ? 0 : limit + 1,
      keyword: query.keyword?.trim(),
    };
    const failedApartmentIds: string[] = [];
    const success: {
      label: { apartmentId: string; apartmentName: string };
      result: T;
    }[] = [];
    for (let i = 0; i < scopes.length; i += concurrency) {
      const batch = await Promise.all(
        scopes
          .slice(i, i + concurrency)
          .map((scope) => this.readApartment(scope, window, today, load)),
      );
      for (const item of batch) {
        if (item.ok) success.push(item);
        else failedApartmentIds.push(item.label.apartmentId);
      }
    }
    const partial = failedApartmentIds.length > 0;
    if (partial && (query.requireComplete || cursor || !success.length))
      throw new ServiceUnavailableException('公寓数据未完整读取，请稍后重试');
    const coverage = {
      businessDay: today,
      scopeCount: scopes.length,
      partial,
      failedApartmentIds,
    };
    return { coverage, success, limit, encode: codec.encode };
  }

  /** 权限变化时中止整次读取，不将撤权误报为可忽略的统计缺失。 */
  private async readApartment<T>(
    scope: Scope,
    window: QueryWindow,
    today: string,
    load: (ctx: ReadContext) => Promise<T>,
  ) {
    const label = { apartmentId: scope.apartmentId, apartmentName: scope.name };
    try {
      const result = await businessContext.run(scope.context, () =>
        this.db.transaction('REPEATABLE READ', (manager) =>
          load({
            apartmentName: scope.name,
            apartmentId: scope.apartmentId,
            manager,
            permissions: scope.permissions,
            window,
            today,
          }),
        ),
      );
      return { label, result, ok: true as const };
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() < 500)
        throw error;
      this.logger.error(
        '经营数据读取失败 ' + scope.apartmentId,
        error instanceof Error ? error.stack : undefined,
      );
      return { label, ok: false as const };
    }
  }
}

type WindowResult<T> = { total: number; items: (T & { sortKey: string })[] };

/** 每栋只需前 limit+1 项，排序规则与 PostgreSQL 的 C 排序一致，失败的首页不生成下一页。 */
function mergePage<T>(data: {
  coverage: {
    partial: boolean;
    scopeCount: number;
    failedApartmentIds: string[];
    businessDay: string;
  };
  success: {
    label: { apartmentId: string; apartmentName: string };
    result: WindowResult<T>;
  }[];
  limit: number;
  encode: (key: string) => string;
}) {
  const { coverage, limit, success, encode } = data;
  const candidates = success.flatMap(({ label, result }) =>
    result.items.map((item) => ({ ...item, ...label })),
  );
  candidates.sort((a, b) =>
    Buffer.compare(Buffer.from(a.sortKey), Buffer.from(b.sortKey)),
  );
  const items = candidates
    .slice(0, limit)
    .map(({ sortKey: _, ...item }) => item);
  const nextCursor =
    !coverage.partial && candidates.length > limit
      ? encode(candidates[limit - 1].sortKey)
      : undefined;
  return {
    ...coverage,
    items,
    nextCursor,
    total: success.reduce((n, s) => n + s.result.total, 0),
  };
}

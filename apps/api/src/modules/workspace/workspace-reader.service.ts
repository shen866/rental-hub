import {
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager } from 'typeorm';
import { businessContext } from '../../shared/database/business-context';
import { businessToday } from '../../common/utils/date.util';
import type { QueryWindow } from '../../common/utils/query-window';
import {
  OperatingScopeService,
  type OperatingPermission,
} from '../operating-scope';
import type { User } from '../identity/entities/user.entity';
import type { WorkspacePageQueryDto } from './workspace.dto';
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
const maxConcurrentApartments = 3;
const defaultPageSize = 20;

@Injectable()
export class WorkspaceReader {
  private readonly logger = new Logger(WorkspaceReader.name);
  constructor(
    private readonly db: DataSource,
    private readonly config: ConfigService,
    private readonly operating: OperatingScopeService,
  ) {}
  /** 每次翻页重算权限并校验游标。分批使用受限连接，不在同一事务中切换公寓。 */
  async read<T>(
    user: User,
    query: WorkspacePageQueryDto,
    kind: 'leases' | 'rooms' | 'summary' | 'statements',
    required: OperatingPermission | OperatingPermission[],
    load: (ctx: ReadContext) => Promise<T>,
  ) {
    const { cursor, limit = defaultPageSize, ...filters } = query;
    const today = businessToday();
    const { scopes, groupVersion } = await this.operating
      .resolve(user, query, required)
      .catch((error: unknown) => {
        if (
          cursor &&
          error instanceof HttpException &&
          [403, 404].includes(error.getStatus())
        )
          throw new ConflictException('公寓组合已变化，请重新查询');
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
    for (let i = 0; i < scopes.length; i += maxConcurrentApartments) {
      const batch = await Promise.all(
        scopes
          .slice(i, i + maxConcurrentApartments)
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

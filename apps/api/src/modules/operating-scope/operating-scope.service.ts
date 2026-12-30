import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApartmentGroupsService } from '../apartment-groups';
import { ApartmentSessionService } from '../identity';
import { hasPermission } from '../identity/permissions.constants';
import type { User } from '../identity/entities/user.entity';
import type {
  OperatingPermission,
  OperatingScopeDto,
  ResolveOperatingScopeDto,
  ScopeSelectionDto,
} from './operating-scope.dto';

@Injectable()
export class OperatingScopeService {
  constructor(
    private readonly db: DataSource,
    private readonly groups: ApartmentGroupsService,
    private readonly sessions: ApartmentSessionService,
  ) {}

  /** 只返回可用范围和缓存分区信息，不序列化业务上下文或签发组合令牌。 */
  async preview(
    user: User,
    input: ResolveOperatingScopeDto,
  ): Promise<OperatingScopeDto> {
    const { groupVersion, scopes } = await this.resolve(
      user,
      input,
      input.permission,
    );
    return {
      accountId: user.id,
      sessionVersion: user.sessionVersion,
      groupVersion,
      apartments: scopes.map(({ context: _, ...apartment }) => apartment),
    };
  }

  /** 业务调用方指定权限。仅允许在已授权范围内缩小筛选，空结果不得回退到全部公寓。 */
  resolve(
    user: User,
    selection: ScopeSelectionDto,
    required: OperatingPermission | readonly OperatingPermission[],
  ) {
    const { type, id, apartmentIds } = selection;
    if (
      !['ALL', 'GROUP', 'APARTMENT'].includes(type) ||
      (type === 'ALL' ? id !== undefined : !id)
    )
      throw new BadRequestException('公寓组合类型与标识不匹配');
    return this.db.transaction('REPEATABLE READ', async (manager) => {
      const members = await this.sessions.operatingScopes(manager, user);
      const byId = new Map(
        members.map((member) => [member.apartmentId, member]),
      );
      const group =
        type === 'GROUP'
          ? await this.groups.selection(manager, user.id, id!)
          : undefined;
      const ids =
        group?.ids ??
        (type === 'APARTMENT' ? [id!.toLowerCase()] : [...byId.keys()]);
      if (type === 'APARTMENT' && !byId.has(ids[0]))
        throw new NotFoundException('公寓不可用');
      const permissions = typeof required === 'string' ? [required] : required;
      const available = ids.flatMap((key) => {
        const member = byId.get(key);
        return member &&
          permissions.some((permission) =>
            hasPermission(member.permissions, permission),
          )
          ? [member]
          : [];
      });
      const filter =
        apartmentIds && new Set(apartmentIds.map((key) => key.toLowerCase()));
      const scopes = filter
        ? available.filter((member) => filter.has(member.apartmentId))
        : available;
      if (filter && scopes.length !== filter.size)
        throw new ForbiddenException('所选公寓不在当前公寓组合中或无权访问');
      return { groupVersion: group?.version, scopes };
    });
  }
}

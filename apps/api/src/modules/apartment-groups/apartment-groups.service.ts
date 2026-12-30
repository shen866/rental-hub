import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ApartmentSessionService } from '../identity';
import type {
  ApartmentGroupDto,
  CreateApartmentGroupDto,
  OrderedGroupDto,
  RenameApartmentGroupDto,
  ReplaceGroupItemsDto,
} from './apartment-groups.dto';

type GroupRow = Pick<
  ApartmentGroupDto,
  'id' | 'name' | 'version' | 'sortOrder'
> & { ids: string[] };
const stale = () => new ConflictException('组合已变化，请刷新后重试');
const missing = () => new NotFoundException('组合不存在');

@Injectable()
export class ApartmentGroupsService {
  constructor(
    private readonly db: DataSource,
    private readonly sessions: ApartmentSessionService,
  ) {}

  list(userId: string) {
    return this.db.transaction('REPEATABLE READ', (m) => this.read(m, userId));
  }
  detail(userId: string, id: string) {
    return this.db.transaction('REPEATABLE READ', (m) =>
      this.one(m, userId, id),
    );
  }
  /** 仅用于在调用方的读快照内解析组合，成员是否可用由身份域判定。 */
  async selection(manager: EntityManager, userId: string, id: string) {
    const [group] = await manager.query<{ version: number; ids: string[] }[]>(
      `SELECT g.version, ARRAY(SELECT i."apartmentId" FROM apartment_group_items i
        WHERE i."groupId"=g.id ORDER BY i."sortOrder", i."apartmentId") ids
       FROM apartment_groups g WHERE g."userId"=$1 AND g.id=$2`,
      [userId, id],
    );
    if (!group) throw missing();
    return group;
  }

  /** 同一账号的新增与排序共享账号锁，避免排序过程中插入新组合。 */
  create(userId: string, dto: CreateApartmentGroupDto) {
    return this.db.transaction(async (m) => {
      await this.lockOwner(m, userId);
      await this.checkMembers(m, userId, dto.apartmentIds);
      const [created] = await m.query<{ id: string }[]>(
        `INSERT INTO apartment_groups ("userId",name,"sortOrder")
    SELECT $1,$2,coalesce(max("sortOrder"),-1)+1 FROM apartment_groups WHERE "userId"=$1
    ON CONFLICT ("userId",name) DO NOTHING RETURNING id`,
        [userId, dto.name],
      );
      if (!created) throw new ConflictException('组合名称已存在');
      await this.addItems(m, created.id, dto.apartmentIds);
      return this.one(m, userId, created.id);
    });
  }
  /** 仅替换仍可操作的关联，暂时停用的公寓在恢复授权后仍属于原组合。 */
  replace(userId: string, id: string, dto: ReplaceGroupItemsDto) {
    return this.db.transaction(async (m) => {
      await this.lockOwner(m, userId);
      const visible = await this.checkMembers(m, userId, dto.apartmentIds);
      await this.lockGroup(m, userId, id, dto.version);
      await m.query(
        'DELETE FROM apartment_group_items WHERE "groupId"=$1 AND "apartmentId"=ANY($2::uuid[])',
        [id, visible],
      );
      await this.addItems(m, id, dto.apartmentIds);
      await m.query(
        'UPDATE apartment_groups SET version=version+1,"updatedAt"=now() WHERE id=$1',
        [id],
      );
      return this.one(m, userId, id);
    });
  }
  /** 锁内校验同账号重名，允许保持原名称。 */
  rename(userId: string, id: string, dto: RenameApartmentGroupDto) {
    return this.db.transaction(async (m) => {
      await this.lockOwner(m, userId);
      await this.lockGroup(m, userId, id, dto.version);
      const exists = await m.query<unknown[]>(
        'SELECT FROM apartment_groups WHERE "userId"=$1 AND name=$2 AND id<>$3',
        [userId, dto.name, id],
      );
      if (exists.length) throw new ConflictException('组合名称已存在');
      await m.query(
        'UPDATE apartment_groups SET name=$2,version=version+1,"updatedAt"=now() WHERE id=$1',
        [id, dto.name],
      );
      return this.one(m, userId, id);
    });
  }
  remove(userId: string, id: string, version: number) {
    return this.db.transaction(async (m) => {
      await this.lockOwner(m, userId);
      await this.lockGroup(m, userId, id, version);
      await m.query(
        'DELETE FROM apartment_groups WHERE id=$1 AND "userId"=$2',
        [id, userId],
      );
      return { success: true };
    });
  }
  /** 全量比对版本和集合，任一组合缺失或变化均回滚。 */
  reorder(userId: string, groups: OrderedGroupDto[]) {
    return this.db.transaction(async (m) => {
      await this.lockOwner(m, userId);
      const rows = await m.query<OrderedGroupDto[]>(
        'SELECT id,version FROM apartment_groups WHERE "userId"=$1 ORDER BY id FOR UPDATE',
        [userId],
      );
      const expected = new Map(
        groups.map((g) => [g.id.toLowerCase(), g.version]),
      );
      if (expected.size !== groups.length)
        throw new BadRequestException('组合不能重复');
      if (
        rows.length !== groups.length ||
        rows.some((r) => expected.get(r.id) !== r.version)
      )
        throw stale();
      await m.query(
        `UPDATE apartment_groups g SET "sortOrder"=o.pos-1,version=version+1,"updatedAt"=now()
    FROM unnest($2::uuid[]) WITH ORDINALITY o(id,pos) WHERE g.id=o.id AND g."userId"=$1`,
        [userId, groups.map((g) => g.id)],
      );
      return this.read(m, userId);
    });
  }
  private async lockOwner(m: EntityManager, userId: string) {
    await m.query('SELECT id FROM users WHERE id=$1 FOR NO KEY UPDATE', [
      userId,
    ]);
  }
  /** 先验证归属，再检查版本，避免向其他账号透露组合状态。 */
  private async lockGroup(
    m: EntityManager,
    userId: string,
    id: string,
    version: number,
  ) {
    const [row] = await m.query<{ version: number }[]>(
      'SELECT version FROM apartment_groups WHERE "userId"=$1 AND id=$2 FOR UPDATE',
      [userId, id],
    );
    if (!row) throw missing();
    if (row.version !== version) throw stale();
  }
  /** 锁定未结束的成员关系，避免退出清理与写入组合交错。 */
  private async checkMembers(m: EntityManager, userId: string, ids: string[]) {
    await m.query(
      'SELECT id FROM apartment_members WHERE "userId"=$1 AND "endedAt" IS NULL ORDER BY id FOR SHARE',
      [userId],
    );
    const visible = (await this.sessions.groupChoices(m, userId)).map(
      (a) => a.apartmentId,
    );
    const allowed = new Set(visible);
    if (ids.some((id) => !allowed.has(id.toLowerCase())))
      throw new BadRequestException('包含不可用公寓');
    return visible;
  }
  private async addItems(m: EntityManager, id: string, ids: string[]) {
    await m.query(
      `INSERT INTO apartment_group_items ("groupId","apartmentId","sortOrder")
   SELECT $1,item,pos-1 FROM unnest($2::uuid[]) WITH ORDINALITY a(item,pos)`,
      [id, ids],
    );
  }
  private async one(m: EntityManager, userId: string, id: string) {
    const [group] = await this.read(m, userId, id);
    if (!group) throw missing();
    return group;
  }
  /** 一次读取分组和顺序，再按实时成员关系投影，空组合也返回。 */
  private async read(
    m: EntityManager,
    userId: string,
    id?: string,
  ): Promise<ApartmentGroupDto[]> {
    const rows = await m.query<GroupRow[]>(
      `SELECT g.id,g.name,g.version,g."sortOrder",
   ARRAY(SELECT i."apartmentId" FROM apartment_group_items i WHERE i."groupId"=g.id ORDER BY i."sortOrder",i."apartmentId") ids
   FROM apartment_groups g WHERE g."userId"=$1 AND ($2::uuid IS NULL OR g.id=$2) ORDER BY g."sortOrder",g.id`,
      [userId, id ?? null],
    );
    const choices = new Map(
      (await this.sessions.groupChoices(m, userId)).map((a) => [
        a.apartmentId,
        a,
      ]),
    );
    return rows.map(({ ids, ...group }) => {
      const available = ids.flatMap((key) => choices.get(key) ?? []);
      return {
        ...group,
        apartments: available.map(({ apartmentId, name }) => ({
          apartmentId,
          name,
        })),
        apartmentCount: available.length,
        roomCount: available.reduce((n, a) => n + (a.rooms ?? 0), 0),
        roomScopeCount: available.filter((a) => a.rooms !== null).length,
      };
    });
  }
}

import { Injectable } from '@nestjs/common';
import { EntityManager, In } from 'typeorm';
import { User } from './entities/user.entity';
@Injectable()
export class MemberQueryService {
  /** 历史经办人即使离职也保留署名，只读取显示所需字段。 */
  async names(manager: EntityManager, ids: string[]) {
    if (!ids.length) return new Map<string, string>();
    const users = await manager.getRepository(User).find({
      select: { id: true, username: true },
      where: { id: In([...new Set(ids)]) },
    });
    return new Map(users.map((user) => [user.id, user.username]));
  }
  /** 调用方事务内锁定账号，在职、启用和公寓归属使用同一条查询核对。 */
  async activeNameForAssignment(
    manager: EntityManager,
    apartmentId: string,
    userId: string,
  ) {
    const [member] = await manager.query<{ username: string }[]>(
      `SELECT u.username FROM apartment_members m JOIN users u ON u.id=m."userId"
 WHERE m."userId"=$1 AND m."apartmentId"=$2 AND m."endedAt" IS NULL
 AND m."disabledAt" IS NULL AND u."disabledAt" IS NULL FOR SHARE OF u`,
      [userId, apartmentId],
    );
    return member?.username;
  }
}

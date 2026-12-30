import type { EntityManager } from 'typeorm';
import { User } from './entities/user.entity';

export function hasAccounts(manager: EntityManager) {
  return manager.exists(User);
}

/** 调用方持有初始化状态行锁并已确认空库。账号与首位平台管理员身份在同一事务创建。 */
export async function createInitialAdmin(
  manager: EntityManager,
  input: Pick<User, 'account' | 'username' | 'passwordHash'>,
) {
  const user = await manager.save(
    manager.create(User, { ...input, phone: input.account }),
  );
  await manager.query('INSERT INTO system_admin ("userId") VALUES ($1)', [
    user.id,
  ]);
  return user.id;
}

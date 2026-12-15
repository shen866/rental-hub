import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { bindApartment } from './apartment-context';

export interface BusinessContext {
  apartmentId: string;
  membershipId?: string;
  actorId?: string;
  authorizeAndBind: (manager: EntityManager) => Promise<void>;
}
export const businessContext = new AsyncLocalStorage<BusinessContext>();

/** 只为当前异步调用链创建的连接绑定身份。已有领域事务保留原有提交边界，独立语句使用短事务。 */
@Injectable()
export class BusinessConnections implements OnModuleInit {
  constructor(private readonly db: DataSource) {}
  onModuleInit() {
    if (process.env.APARTMENT_MODE !== 'true') return;
    const create = this.db.createQueryRunner.bind(
      this.db,
    ) as DataSource['createQueryRunner'];
    this.db.createQueryRunner = (mode) => {
      const runner = create(mode);
      const scope = businessContext.getStore();
      if (scope) this.bindRunner(runner, scope);
      return runner;
    };
  }
  /** 每个真实事务开始后持有共享授权锁，外部调用和文件解析不占用数据库连接。 */
  private bindRunner(runner: QueryRunner, scope: BusinessContext) {
    const start = runner.startTransaction.bind(
      runner,
    ) as QueryRunner['startTransaction'];
    const query = runner.query.bind(runner) as (
      ...args: Parameters<QueryRunner['query']>
    ) => Promise<unknown>;
    runner.startTransaction = async (isolation) => {
      const nested = runner.isTransactionActive;
      await start(isolation);
      if (nested) return;
      try {
        await scope.authorizeAndBind(runner.manager);
      } catch (error) {
        await runner.rollbackTransaction();
        throw error;
      }
    };
    runner.query = (async (...args: Parameters<QueryRunner['query']>) => {
      if (runner.isTransactionActive) return query(...args);
      await runner.startTransaction();
      try {
        const result: unknown = await query(...args);
        await runner.commitTransaction();
        return result;
      } catch (error) {
        if (runner.isTransactionActive) await runner.rollbackTransaction();
        throw error;
      }
    }) as QueryRunner['query'];
  }
}

/** 后台运行前和每次提交前都不能沿用停用前的任务身份。 */
export function systemContext(
  apartmentId: string,
  version: number,
): BusinessContext {
  return {
    apartmentId,
    authorizeAndBind: async (manager) => {
      const active = await manager.query<unknown[]>(
        'SELECT 1 FROM apartment_access WHERE "apartmentId"=$1 AND "accessVersion"=$2 AND NOT suspended FOR SHARE',
        [apartmentId, version],
      );
      if (!active.length) throw new Error('公寓任务授权已变更');
      await bindApartment(manager, apartmentId);
    },
  };
}

export function runningApartments(manager: EntityManager) {
  return manager.query<{ apartmentId: string; accessVersion: number }[]>(
    'SELECT "apartmentId","accessVersion" FROM apartment_access WHERE NOT suspended ORDER BY "apartmentId"',
  );
}

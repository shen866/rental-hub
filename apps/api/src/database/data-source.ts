import { resolve } from 'node:path';
import { DataSource } from 'typeorm';

/**
 * TypeORM 迁移基础设施（单一事实来源）。
 *
 * 用途：
 * - CLI：migration:generate / migration:run / migration:revert / migration:show / schema:log
 *   （CLI 独立进程运行，不经过 Nest 的 ConfigModule，需自行加载根目录 .env.local；
 *    部署场景无 .env.local 时依赖系统环境变量 DATABASE_URL）
 * - e2e 测试：test/global-setup.ts 复用 createDataSource(TEST_DATABASE_URL) 跑迁移建表，
 *   替代旧的 synchronize 自动建表，让测试天然校验迁移文件正确性
 *
 * 路径为 TS 源码 glob（CLI / 测试经 typeorm-ts-node-commonjs / ts-jest 直接执行 TS）；
 * Nest 运行时（编译后 dist）的 migrations 配置见 src/shared/database/database.module.ts，
 * 指向 dist/database/migrations/*.js —— 与这里的 src 路径同目录同名，二者保持一致。
 *
 * schema 变更一律走迁移文件，任何环境都不依赖 synchronize。
 */
/**
 * 根据运行文件扩展名自动切换 glob：
 * - 本地 / CLI（TS 源码）匹配 *.ts
 * - 生产镜像（编译后的 JS）匹配 *.js
 * 保证 typeorm CLI 在两种环境下都能正确找到实体与迁移文件。
 */
const ext = __filename.endsWith('.ts') ? 'ts' : 'js';
const entities = [resolve(__dirname, `../**/*.entity.${ext}`)];
const migrations = [resolve(__dirname, `./migrations/*.${ext}`)];

export function createDataSource(url: string, synchronize = false): DataSource {
  return new DataSource({
    type: 'postgres',
    url,
    entities,
    migrations,
    synchronize,
    // 每个迁移独立事务：PG 禁止在添加枚举值的同一事务内使用该新值
    // （如 HistoryImportHandover 的 ADD VALUE 'HISTORY' 与 AddBillName 的回填 UPDATE），
    // 'all'（默认）会把首次部署的全部迁移塞进一个事务，导致全新库部署/e2e 建库失败
    migrationsTransactionMode: 'each',
  });
}

try {
  process.loadEnvFile(resolve(__dirname, '../../../../.env.local'));
} catch {
  // .env.local 不存在或不可读时忽略，依赖系统环境变量（部署场景）
}

const url = process.env.DATABASE_URL;
if (!url) {
  throw new Error(
    '环境变量 DATABASE_URL 未配置（TypeORM CLI 需要 PostgreSQL 连接串，参考根目录 .env.example）',
  );
}

/** CLI 入口：typeorm -d src/database/data-source.ts 使用该实例 */
export const AppDataSource = createDataSource(url);

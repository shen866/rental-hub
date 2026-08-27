import { registerAs } from '@nestjs/config';

/** PostgreSQL 连接配置；schema 变更一律走 TypeORM 迁移，任何环境默认关闭 synchronize */
export default registerAs('database', () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      '环境变量 DATABASE_URL 未配置。请在部署时显式设置 PostgreSQL 连接字符串（例如通过 .env.local 文件或系统环境变量）。',
    );
  }
  return {
    url,
    // 默认关闭；仅本地调试可显式设置 DB_SYNCHRONIZE=true 临时开启（勿用于生产）
    synchronize: process.env.DB_SYNCHRONIZE === 'true',
  };
});

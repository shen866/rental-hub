import { registerAs } from '@nestjs/config';

/** PostgreSQL 连接配置；非生产环境开启 synchronize 自动建表 */
export default registerAs('database', () => ({
  url:
    process.env.DATABASE_URL ??
    'postgres://postgres:postgres@localhost:5432/t_harness',
  synchronize: process.env.NODE_ENV !== 'production',
}));

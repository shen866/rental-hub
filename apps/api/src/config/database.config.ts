import { registerAs } from '@nestjs/config';

/** PostgreSQL 连接配置；非生产环境开启 synchronize 自动建表 */
export default registerAs('database', () => {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      '环境变量 DATABASE_URL 未配置。请在部署时显式设置 PostgreSQL 连接字符串（例如通过 .env.local 文件或系统环境变量）。',
    );
  }
  return {
    url,
    synchronize: process.env.NODE_ENV !== 'production',
  };
});

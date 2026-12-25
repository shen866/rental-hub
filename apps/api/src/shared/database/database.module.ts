import { resolve } from 'node:path';
import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { postgresTime } from './postgres-time';

// pg 同时限制新建连接和排队取连接，给容器 3.5 秒就绪探针留出响应时间。
const CONNECTION_TIMEOUT_MS = 2500;

/** 全局数据库模块：按 database 命名空间配置创建 DataSource */
@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        connectTimeoutMS: CONNECTION_TIMEOUT_MS,
        url: config.get<string>('database.url'),
        autoLoadEntities: true,
        synchronize: config.get<boolean>('database.synchronize'),
        // 随当前 API 加载同一编译目录中的迁移，执行仍由 migration:run 负责。
        migrations: [resolve(__dirname, '../../database/migrations/*.js')],
        migrationsTableName: 'migrations',
        // 与 src/database/data-source.ts 保持一致：每迁移独立事务，
        // 避免「事务内加枚举值后同批使用」在全新库首次部署时失败
        migrationsTransactionMode: 'each' as const,
        // 测试环境每个用例独立创建 App/连接池，限制池大小避免触及 PostgreSQL max_connections
        extra: {
          ...postgresTime,
          ...(process.env.NODE_ENV === 'test' ? { max: 3 } : {}),
        },
      }),
    }),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}

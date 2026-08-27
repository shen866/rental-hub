import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

/** 全局数据库模块：按 database 命名空间配置创建 DataSource */
@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        url: config.get<string>('database.url'),
        autoLoadEntities: true,
        synchronize: config.get<boolean>('database.synchronize'),
        // 运行时迁移挂载编译产物（dist）；开发/CI 用 CLI 的 src 路径跑迁移，
        // 二者同目录同名（见 src/database/data-source.ts 注释）。
        // 迁移执行由部署脚本显式调用 `migration:run`，此处不自动运行。
        migrations: ['dist/database/migrations/*.js'],
        migrationsTableName: 'migrations',
      }),
    }),
  ],
  exports: [TypeOrmModule],
})
export class DatabaseModule {}

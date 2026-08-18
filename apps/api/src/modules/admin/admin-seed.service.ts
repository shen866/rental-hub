import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { SystemRole } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';

const DEFAULT_ADMIN_PHONE = '19900000000';
const DEFAULT_ADMIN_PASSWORD = 'REDACTED';

/** 平台管理员账号初始化：启动时确保 ADMIN 账号存在 */
@Injectable()
export class AdminSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(AdminSeedService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly configService: ConfigService,
  ) {}

  /** 按 ADMIN_PHONE / ADMIN_PASSWORD 环境变量确保管理员账号存在 */
  async onApplicationBootstrap(): Promise<void> {
    const phone = this.configService.get<string>('app.adminPhone')!;
    const password = this.configService.get<string>('app.adminPassword')!;

    const isProd = this.configService.get<string>('NODE_ENV') === 'production';
    if (
      isProd &&
      (phone === DEFAULT_ADMIN_PHONE || password === DEFAULT_ADMIN_PASSWORD)
    ) {
      throw new Error(
        '生产环境必须显式配置 ADMIN_PHONE / ADMIN_PASSWORD，禁止使用默认值',
      );
    }

    const existing = await this.usersService.findByPhone(phone);
    if (existing) {
      if (existing.systemRole !== SystemRole.ADMIN) {
        await this.usersService.updateSystemRole(existing.id, SystemRole.ADMIN);
        this.logger.log(`已将 ${phone} 提升为系统管理员`);
      }
      return;
    }

    const rounds = this.configService.get<number>('app.bcryptSaltRounds') ?? 10;
    const passwordHash = await bcrypt.hash(password, rounds);
    await this.usersService.createUser({
      phone,
      username: '平台管理员',
      passwordHash,
      systemRole: SystemRole.ADMIN,
    });
    this.logger.log(`平台管理员账号已创建：${phone}`);
  }
}

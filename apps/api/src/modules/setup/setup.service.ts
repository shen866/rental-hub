import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { hashPassword } from '../../common/utils/password.util';
import { secretsEqual } from '../../common/utils/secret.util';
import { AuditService } from '../audit';
import { Role } from '../identity/entities/role.entity';
import { User } from '../identity/entities/user.entity';
import { InitializeResultDto } from './dto/initialize-result.dto';
import { InitializeSystemDto } from './dto/initialize-system.dto';
import { SetupStatusDto } from './dto/setup-status.dto';
import { UpdateSystemSettingsDto } from './dto/update-system-settings.dto';
import {
  DEFAULT_METER_READING_REMINDER_DAYS,
  DEFAULT_SKIP_WORK_ORDER_ACCEPTANCE,
  SystemState,
} from './entities/system-state.entity';

const STATE_KEY = 'default';

/** 系统首次初始化：创建组织与首个 owner 账号 */
@Injectable()
export class SetupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(SetupService.name);

  constructor(
    @InjectRepository(SystemState)
    private readonly stateRepository: Repository<SystemState>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  onApplicationBootstrap(): void {
    if (
      process.env.NODE_ENV === 'production' &&
      !this.configService.get<string | null>('app.setupToken')
    ) {
      this.logger.warn('生产环境必须配置至少 32 字符的 SETUP_TOKEN');
    }
  }

  async getStatus(): Promise<SetupStatusDto> {
    const state = await this.stateRepository.findOneBy({ key: STATE_KEY });
    const initialized = state?.initialized ?? false;
    return {
      initialized,
      setupRequired: !initialized,
      setupTokenRequired:
        this.configService.get<string | null>('app.setupToken') !== null,
      organizationName: initialized ? (state?.organizationName ?? '') : '',
    };
  }

  async isInitialized(): Promise<boolean> {
    const state = await this.stateRepository.findOneBy({ key: STATE_KEY });
    return state?.initialized ?? false;
  }

  /**
   * 一次性初始化（SystemReadyGuard 放行条件）：校验 SETUP_TOKEN 与密码确认 →
   * 事务内悲观锁复查未初始化 → 创建 owner 角色管理员 → 落初始化状态。
   * 初始化完成后本接口永久 409。
   */
  async initialize(dto: InitializeSystemDto): Promise<InitializeResultDto> {
    const expectedToken = this.configService.get<string | null>(
      'app.setupToken',
    );
    if (expectedToken && !secretsEqual(dto.setupToken, expectedToken)) {
      throw new BadRequestException('初始化令牌错误');
    }
    if (dto.password !== dto.confirmPassword) {
      throw new BadRequestException('两次输入的密码不一致');
    }

    const passwordHash = await hashPassword(dto.password, this.configService);

    return this.dataSource.transaction(async (manager) => {
      const state = await manager.findOne(SystemState, {
        where: { key: STATE_KEY },
        lock: { mode: 'pessimistic_write' },
      });
      if (state?.initialized) {
        throw new ConflictException('系统已完成初始化');
      }

      const ownerRole = await manager.findOneBy(Role, { code: 'owner' });
      if (!ownerRole) {
        throw new InternalServerErrorException('系统预置角色缺失');
      }

      const existing = await manager.findOneBy(User, { account: dto.account });
      if (existing) {
        throw new ConflictException('该账号已注册');
      }

      const user = await manager.save(
        manager.create(User, {
          account: dto.account,
          phone: dto.phone ?? null,
          username: dto.username,
          passwordHash,
          roleId: ownerRole.id,
        }),
      );

      await manager.update(
        SystemState,
        { key: STATE_KEY },
        {
          initialized: true,
          organizationName: dto.organizationName,
          initializedAt: new Date(),
          initializedBy: user.id,
        },
      );

      await this.auditService.record(
        {
          action: 'system.initialize',
          actorId: user.id,
          targetType: 'user',
          targetId: user.id,
          details: { organizationName: dto.organizationName },
        },
        manager,
      );
      this.logger.log(`系统初始化完成：${dto.organizationName}`);
      return { userId: user.id };
    });
  }

  /** 读取全局业务配置，缺少配置字段时使用系统默认值。 */
  async getSystemSettings() {
    const state = await this.stateRepository.findOneBy({ key: STATE_KEY });
    return {
      meterReadingReminderDays:
        state?.meterReadingReminderDays ?? DEFAULT_METER_READING_REMINDER_DAYS,
      skipWorkOrderAcceptance:
        state?.skipWorkOrderAcceptance ?? DEFAULT_SKIP_WORK_ORDER_ACCEPTANCE,
    };
  }

  /** 保存全局业务配置并返回最新值。 */
  async updateSystemSettings(dto: UpdateSystemSettingsDto) {
    await this.stateRepository.update(
      { key: STATE_KEY },
      {
        meterReadingReminderDays: dto.meterReadingReminderDays,
        skipWorkOrderAcceptance: dto.skipWorkOrderAcceptance,
      },
    );
    return this.getSystemSettings();
  }
}

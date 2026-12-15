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
import { businessTables } from '../../database/business-scope';
import { AuditService } from '../audit';
import { Role } from '../identity/entities/role.entity';
import { User } from '../identity/entities/user.entity';
import { InitializeResultDto } from './dto/initialize-result.dto';
import { InitializeSystemDto } from './dto/initialize-system.dto';
import { SetupStatusDto } from './dto/setup-status.dto';
import { STATE_KEY, SystemState } from './entities/system-state.entity';

/** 按部署模式初始化首位平台管理员或单组织所有者 */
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

  /** 防止已启用公寓授权的库回落至旧版全局权限。 */
  async onModuleInit() {
    const state = await this.stateRepository.findOneBy({ key: STATE_KEY });
    if (process.env.APARTMENT_MODE === 'true') {
      const [ok] = await this.dataSource.query<unknown[]>(
        `SELECT 1 FROM pg_roles r WHERE rolname=current_user AND NOT rolsuper AND NOT rolbypassrls
        AND NOT rolcreatedb AND NOT rolcreaterole AND NOT EXISTS(SELECT FROM pg_auth_members WHERE member=r.oid)
        AND NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relowner=r.oid)
        AND NOT EXISTS(SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND has_table_privilege(oid,'TRUNCATE'))
        AND EXISTS(SELECT FROM system_state WHERE "scopeVersion"=1)
        AND NOT EXISTS(SELECT FROM unnest($1::text[]) t(name) WHERE NOT row_security_active(t.name::regclass))
        AND (SELECT count(*) FROM pg_class WHERE oid IN ('apartment_overview'::regclass,'lease_import_details'::regclass,'primary_payment_bills'::regclass)
          AND 'security_invoker=true'=ANY(reloptions))=3`,
        [
          [
            ...businessTables,
            'apartment_settings',
            'apartment_request_records',
            'apartment_dispatch_claims',
          ],
        ],
      );
      if (!ok)
        throw new Error(
          '请使用已执行 apartment:prepare 的公寓库和受限运行账号',
        );
    }
    if (state?.apartmentMode !== (process.env.APARTMENT_MODE === 'true'))
      throw new Error('数据库授权模式不匹配，请先完成独立库初始化或存量迁移');
  }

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
      apartmentMode: process.env.APARTMENT_MODE === 'true' || undefined,
      setupRequired: !initialized,
      setupTokenRequired:
        this.configService.get<string | null>('app.setupToken') !== null,
      organizationName:
        initialized && !state?.apartmentMode
          ? (state?.organizationName ?? '')
          : '',
    };
  }

  async isInitialized(): Promise<boolean> {
    const state = await this.stateRepository.findOneBy({ key: STATE_KEY });
    return (
      !!state?.initialized &&
      state.apartmentMode === (process.env.APARTMENT_MODE === 'true')
    );
  }

  /**
   * 一次性初始化（SystemReadyGuard 放行条件）：校验 SETUP_TOKEN 与密码确认 →
   * 事务内悲观锁复查未初始化 → 创建首位管理员 → 落初始化状态。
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

      const apartmentMode = process.env.APARTMENT_MODE === 'true';
      if (!apartmentMode && !dto.organizationName?.trim())
        throw new BadRequestException('请填写组织名称');
      if (
        apartmentMode &&
        ((await manager.exists(User)) ||
          (
            await manager.query<unknown[]>(
              'SELECT 1 FROM apartment_directory LIMIT 1',
            )
          ).length)
      )
        throw new ConflictException('请使用独立空库初始化');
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
          roleId: apartmentMode ? null : ownerRole.id,
        }),
      );

      if (apartmentMode)
        await manager.query(
          'INSERT INTO platform_grants ("userId",permission,"grantedBy") VALUES ($1, $2, $1)',
          [user.id, 'admin'],
        );
      await manager.update(
        SystemState,
        { key: STATE_KEY },
        {
          initialized: true,
          apartmentMode,
          organizationName: apartmentMode ? null : dto.organizationName,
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
      this.logger.log('系统初始化完成');
      return { userId: user.id };
    });
  }
}

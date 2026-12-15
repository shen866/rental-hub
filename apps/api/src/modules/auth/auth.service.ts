import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { hashPassword, verifyPassword } from '../../common/utils/password.util';
import { AuditService } from '../audit';
import { OperationAuditOutcome } from '../audit/entities/operation-audit.entity';
import { User } from '../identity/entities/user.entity';
import { toUserResponse, UserResponseDto, UsersService } from '../identity';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';

export interface AuthResult {
  accessToken: string;
  user: UserResponseDto;
}

/** 登录与密码管理（私有部署模式，无公开注册） */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly auditService: AuditService,
  ) {}

  /** 校验账号与密码并签发令牌 */
  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.usersService.findByAccountForAuth(dto.account);
    const matched =
      user && !user.disabledAt
        ? await verifyPassword(dto.password, user.passwordHash)
        : false;
    if (!user || !matched) {
      await this.auditService.record({
        action: 'auth.login',
        actorId: user?.id,
        outcome: OperationAuditOutcome.FAILURE,
        targetType: 'user',
        targetId: user?.id,
        details: { account: dto.account },
      });
      throw new UnauthorizedException('账号或密码错误');
    }

    const result = await this.buildAuthResult(user);
    await this.auditService.record({
      action: 'auth.login',
      actorId: user.id,
      targetType: 'user',
      targetId: user.id,
    });
    return result;
  }

  updateProfile(userId: string, username: string, phone?: string | null) {
    return this.usersService.updateProfile(userId, username, phone);
  }

  /** 查询当前登录用户信息 */
  async getProfile(userId: string): Promise<UserResponseDto> {
    const user = await this.usersService.findById(userId);
    if (!user || user.disabledAt) throw new UnauthorizedException('账号不可用');
    return this.profile(user);
  }

  /** 校验旧密码后更新密码，旧令牌随之失效 */
  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.usersService.findByIdForAuth(userId);
    if (!user || user.disabledAt) throw new UnauthorizedException('账号不可用');

    const matched = await verifyPassword(dto.oldPassword, user.passwordHash);
    if (!matched) throw new UnauthorizedException('原密码错误');

    const passwordHash = await hashPassword(
      dto.newPassword,
      this.configService,
    );
    await this.usersService.updatePassword(
      userId,
      passwordHash,
      user.sessionVersion,
    );
    await this.auditService.record({
      action: 'auth.password.change',
      actorId: userId,
      targetType: 'user',
      targetId: userId,
    });
  }

  private profile(user: User) {
    if (process.env.APARTMENT_MODE !== 'true') return toUserResponse(user);
    return toUserResponse({
      ...user,
      role: null,
      roleId: null,
      additionalRoles: [],
    });
  }

  /** 组装令牌与脱敏后的用户信息 */
  private async buildAuthResult(user: User): Promise<AuthResult> {
    const accessToken = await this.jwtService.signAsync({
      ...(process.env.APARTMENT_MODE === 'true' && { scope: 'account' }),
      sub: user.id,
      sessionVersion: user.sessionVersion,
    });
    return { accessToken, user: this.profile(user) };
  }
}

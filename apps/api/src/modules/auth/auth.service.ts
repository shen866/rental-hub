import {
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

export interface AuthResult {
  accessToken: string;
  user: Omit<User, 'passwordHash'>;
}

/** 注册、登录与密码管理（独立部署模式） */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * 注册账号并直接签发令牌。
   * 注册流程会调用 UsersService.promoteIfFirstUser：
   * 若系统中尚无管理员（owner），则将当前注册用户自动提升为管理员。
   */
  async register(dto: RegisterDto): Promise<AuthResult> {
    const existing = await this.usersService.findByPhone(dto.phone);
    if (existing) throw new ConflictException('该手机号已注册');

    this.logger.log(`新用户注册请求：phone=${dto.phone}, username=${dto.username}`);
    const passwordHash = await this.hashPassword(dto.password);
    const user = await this.usersService.createUser({
      phone: dto.phone,
      username: dto.username,
      passwordHash,
    });
    await this.usersService.promoteIfFirstUser(user.id);
    const reloaded = await this.usersService.findById(user.id);
    if (reloaded?.role?.code === 'owner') {
      this.logger.log(`首位注册用户 ${user.id} 已被授予管理员权限`);
    }
    return this.buildAuthResult(reloaded ?? user);
  }

  /** 校验手机号与密码并签发令牌 */
  async login(dto: LoginDto): Promise<AuthResult> {
    const user = await this.usersService.findByPhone(dto.phone);
    if (!user) throw new UnauthorizedException('手机号或密码错误');

    const matched = await bcrypt
      .compare(dto.password, user.passwordHash)
      .catch(() => false);
    if (!matched) throw new UnauthorizedException('手机号或密码错误');

    return this.buildAuthResult(user);
  }

  /** 查询当前登录用户信息 */
  async getProfile(
    userId: string,
  ): Promise<Pick<User, 'id' | 'phone' | 'username' | 'roleId' | 'role'>> {
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('账号不存在');
    return {
      id: user.id,
      phone: user.phone,
      username: user.username,
      roleId: user.roleId,
      role: user.role,
    };
  }

  /** 校验旧密码后更新密码，旧令牌随之失效 */
  async changePassword(userId: string, dto: ChangePasswordDto): Promise<void> {
    const user = await this.usersService.findById(userId);
    if (!user) throw new UnauthorizedException('账号不存在');

    const matched = await bcrypt
      .compare(dto.oldPassword, user.passwordHash)
      .catch(() => false);
    if (!matched) throw new UnauthorizedException('原密码错误');

    const passwordHash = await this.hashPassword(dto.newPassword);
    await this.usersService.updatePassword(userId, passwordHash);
  }

  /** 生成 bcrypt 密码散列 */
  private hashPassword(password: string): Promise<string> {
    const rounds = this.configService.get<number>('app.bcryptSaltRounds') ?? 10;
    return bcrypt.hash(password, rounds);
  }

  /** 组装令牌与脱敏后的用户信息 */
  private async buildAuthResult(user: User): Promise<AuthResult> {
    const accessToken = await this.jwtService.signAsync({ sub: user.id });
    const { passwordHash: _, ...safeUser } = user;
    return { accessToken, user: safeUser };
  }
}

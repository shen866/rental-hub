import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';

/** bcrypt 盐轮数缺省值（与 app.config 的 zod 校验保持一致） */
export const DEFAULT_BCRYPT_SALT_ROUNDS = 10;

/** 读取 bcrypt 盐轮数配置 */
const bcryptSaltRounds = (configService: ConfigService): number =>
  configService.get<number>('app.bcryptSaltRounds') ??
  DEFAULT_BCRYPT_SALT_ROUNDS;

/** 生成 bcrypt 密码散列（盐轮数取 app.bcryptSaltRounds 配置） */
export const hashPassword = (
  password: string,
  configService: ConfigService,
): Promise<string> => bcrypt.hash(password, bcryptSaltRounds(configService));

/**
 * 校验密码与散列是否匹配。
 * 散列损坏/比对异常一律按不匹配处理（与登录失败同口径，不泄漏内部错误）。
 */
export const verifyPassword = async (
  password: string,
  passwordHash: string | null | undefined,
): Promise<boolean> =>
  bcrypt.compare(password, passwordHash ?? '').catch(() => false);

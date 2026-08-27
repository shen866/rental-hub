import { registerAs } from '@nestjs/config';

/** 应用级配置（独立部署模式） */
export default registerAs('app', () => ({
  /** 服务监听端口 */
  port: parseInt(process.env.PORT ?? '3006', 10),
  /** JWT 签名密钥，部署时必须修改为强随机字符串 */
  jwtSecret: process.env.JWT_SECRET ?? (() => { throw new Error("JWT_SECRET is required"); })(),
  /** JWT 过期时间，格式同 jsonwebtoken expiresIn */
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '30d',
  /** bcrypt 密码散列强度 */
  bcryptSaltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS ?? '10', 10),
}));

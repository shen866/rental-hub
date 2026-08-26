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
  /** 系统配置加密密钥：用于加密 LLM 提供商 apiKey 等敏感字段。
   * 生产环境必须配置为独立的 32 字节随机串（例如：openssl rand -hex 32）。
   * 未配置时将回退使用 JWT_SECRET 派生密钥并打印告警日志。
   * 注意：更换此密钥后，已加密的 apiKey 将无法解密，需要重新配置。 */
  encryptionKey: process.env.ENCRYPTION_KEY,
}));

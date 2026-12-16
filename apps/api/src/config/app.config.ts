import { registerAs } from '@nestjs/config';

import { DEV_JWT_SECRET, DEFAULT_API_PORT } from './config.constants';

function parseCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS;
  if (raw) {
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return process.env.NODE_ENV === 'production' ? [] : ['http://localhost:5173'];
}

/** 应用级配置 */
export default registerAs('app', () => {
  const jwtSecret = process.env.JWT_SECRET ?? DEV_JWT_SECRET;
  if (process.env.NODE_ENV === 'production' && jwtSecret === DEV_JWT_SECRET) {
    throw new Error(
      'JWT_SECRET 未配置或仍为开发默认值，生产环境必须设置强随机密钥（如：openssl rand -hex 32）',
    );
  }
  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    /** 服务监听端口 */
    port: parseInt(process.env.API_PORT ?? String(DEFAULT_API_PORT), 10),
    /** JWT 签名密钥 */
    jwtSecret,
    smsTemplateCode: process.env.SPUG_SMS_TEMPLATE_CODE?.trim(),
    /** JWT 过期时间，格式同 jsonwebtoken expiresIn */
    jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '30d',
    /** bcrypt 密码散列强度 */
    bcryptSaltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS ?? '10', 10),
    /** CORS 允许的来源列表 */
    corsOrigins: parseCorsOrigins(),
    /** 受信反向代理跳数；0 表示不信任转发头 */
    trustProxy: parseInt(process.env.TRUST_PROXY ?? '0', 10),
    /** 首次初始化令牌：配置后 /setup 必须提交该令牌；未配置或为空则不启用校验 */
    setupToken: process.env.SETUP_TOKEN?.trim()
      ? process.env.SETUP_TOKEN
      : null,
  };
});

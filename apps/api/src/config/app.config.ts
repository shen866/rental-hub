import { registerAs } from '@nestjs/config';

/** 应用级配置：端口、JWT、密码散列强度、CORS */
export default registerAs('app', () => ({
  port: parseInt(process.env.PORT ?? '3006', 10),
  jwtSecret: process.env.JWT_SECRET ?? 'dev-secret',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  bcryptSaltRounds: parseInt(process.env.BCRYPT_SALT_ROUNDS ?? '10', 10),
  adminPhone: process.env.ADMIN_PHONE ?? '13800000000',
  adminPassword: process.env.ADMIN_PASSWORD ?? 'admin123',
  corsOrigins: (process.env.CORS_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
}));

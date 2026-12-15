import { z } from 'zod';

import { DEV_JWT_SECRET } from './config.constants';
import { hasSecretComplexity } from '../common/utils/secret.util';

/**
 * 运行时环境变量校验（生产部署时强制拦截不合规配置）。
 *
 * 校验规则：
 * - 基础类型/格式必须合法（端口、数字、布尔字符串等）
 * - 生产环境额外强制：JWT_SECRET / SETUP_TOKEN / 数据库密码至少 32 字符，DATABASE_URL 使用 postgresql，禁止 synchronize
 *
 * 该函数由 ConfigModule.forRoot({ validate }) 在 NestJS 启动时调用；
 * 只校验不转换，具体类型转换仍由 app.config.ts / database.config.ts 负责。
 */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const schema = z
    .object({
      NODE_ENV: z
        .enum(['development', 'production', 'test'])
        .default('development'),
      API_PORT: z.string().regex(/^\d+$/, '必须是数字').default('3006'),
      JWT_SECRET: z.string().min(1, '不能为空'),
      JWT_EXPIRES_IN: z.string().min(1, '不能为空').default('30d'),
      BCRYPT_SALT_ROUNDS: z.string().regex(/^\d+$/, '必须是数字').default('10'),
      CORS_ORIGINS: z.string().optional(),
      DATABASE_URL: z.string().min(1, '不能为空'),
      DB_PASSWORD: z.string().optional(),
      COMPOSE_DATABASE_NAME: z.string().min(1).optional(),
      APARTMENT_MODE: z.enum(['true', 'false']).optional(),
      DB_SYNCHRONIZE: z.enum(['true', 'false']).optional(),
      SETUP_TOKEN: z.string().optional(),
      TRUST_PROXY: z.string().regex(/^\d+$/).default('0'),
      TEST_DATABASE_URL: z.string().optional(),
      VITE_API_TARGET: z.string().optional(),
    })
    .superRefine((data, context) => {
      if (data.NODE_ENV !== 'production') return;
      const strongSecret = (value: string | undefined) =>
        hasSecretComplexity(value) && value !== DEV_JWT_SECRET;
      for (const [key, value] of [
        ['JWT_SECRET', data.JWT_SECRET],
        ['SETUP_TOKEN', data.SETUP_TOKEN],
      ] as const) {
        if (!strongSecret(value)) {
          context.addIssue({
            code: 'custom',
            path: [key],
            message: `生产环境 ${key} 必填且至少 32 个字符且至少 8 种不同字符，不能使用开发默认值`,
          });
        }
      }
      if (Number(data.TRUST_PROXY) > 10) {
        context.addIssue({
          code: 'custom',
          path: ['TRUST_PROXY'],
          message: 'TRUST_PROXY 必须是 0~10 的受信代理跳数',
        });
      }
      if (data.DB_PASSWORD && !strongSecret(data.DB_PASSWORD)) {
        context.addIssue({
          code: 'custom',
          path: ['DB_PASSWORD'],
          message: '生产环境 DB_PASSWORD 至少 32 个字符且至少 8 种不同字符',
        });
      }
      try {
        const url = new URL(data.DATABASE_URL);
        if (url.protocol !== 'postgresql:') {
          context.addIssue({
            code: 'custom',
            path: ['DATABASE_URL'],
            message: '生产环境 DATABASE_URL 必须使用 postgresql:// 协议',
          });
        }
        // Compose 只允许替换登录角色，备份、迁移和版本检查始终访问同一库。
        if (
          data.COMPOSE_DATABASE_NAME &&
          (url.hostname !== 'postgres' ||
            (url.port && url.port !== '5432') ||
            decodeURIComponent(url.pathname.slice(1)) !==
              data.COMPOSE_DATABASE_NAME ||
            ['host', 'port', 'database', 'dbname'].some((key) =>
              url.searchParams.has(key),
            ))
        )
          context.addIssue({
            code: 'custom',
            path: ['DATABASE_URL'],
            message: '应用连接必须与 Compose 备份和迁移的数据库一致',
          });
        if (!strongSecret(decodeURIComponent(url.password))) {
          context.addIssue({
            code: 'custom',
            path: ['DATABASE_URL'],
            message: '生产环境数据库密码至少 32 个字符且至少 8 种不同字符',
          });
        }
      } catch {
        context.addIssue({
          code: 'custom',
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL 格式无效',
        });
      }
      if (data.DB_SYNCHRONIZE === 'true') {
        context.addIssue({
          code: 'custom',
          path: ['DB_SYNCHRONIZE'],
          message: '生产环境禁止开启 DB_SYNCHRONIZE',
        });
      }
    });

  const result = schema.safeParse(config);
  if (!result.success) {
    const issues = result.error.issues.map(
      (issue) => `[${issue.path.join('.')}] ${issue.message}`,
    );
    throw new Error(`环境变量校验失败:\n${issues.join('\n')}`);
  }

  return config;
}
